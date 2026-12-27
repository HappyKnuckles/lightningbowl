import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { xToBoard } from 'src/app/core/utils/shot-analysis-utils/geometry/lane.utils';
import { drawShotScene, SCENE, SCENE_CALIBRATION } from 'src/testing/shot-scene';

import { LiveShotService } from './live-shot.service';

const ROLL_S = (60 * 12) / SCENE.speedInS;

describe('LiveShotService', () => {
  let service: LiveShotService;
  let ctx: CanvasRenderingContext2D;
  let video: HTMLVideoElement;
  let drawing: ReturnType<typeof setInterval>;
  /** When the balls cross the foul line (ms, `performance.now()` time). */
  let releases: number[];

  beforeEach(() => {
    service = TestBed.inject(LiveShotService);
    const canvas = document.createElement('canvas');
    canvas.width = SCENE.width;
    canvas.height = SCENE.height;
    ctx = canvas.getContext('2d')!;
    releases = [];
    drawing = setInterval(() => {
      const since = releases.map((at) => (performance.now() - at) / 1000).filter((s) => s >= 0 && s <= ROLL_S);
      drawShotScene(ctx, since[0] ?? -1);
    }, 1000 / 30);
    drawShotScene(ctx, -1);
    vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockImplementation(async () => canvas.captureStream(30));
    video = document.createElement('video');
    video.muted = true;
    document.body.append(video);
  });

  afterEach(() => {
    clearInterval(drawing);
    service.close();
    service.clear();
    video.remove();
    vi.restoreAllMocks();
  });

  const start = async () => {
    await service.openCamera();
    video.srcObject = service.stream();
    await video.play();
    const markedFrame = await createImageBitmap(ctx.canvas);
    await service.start(video, { calibration: SCENE_CALIBRATION, handedness: 'right', markedFrame });
  };

  it('notices every shot by itself and measures it', async () => {
    await start();
    const now = performance.now();
    releases = [now + 2000, now + 8000];

    await vi.waitFor(() => expect(service.ballRolling()).toBe(true), { timeout: 10_000 });
    await vi.waitFor(() => expect(service.shots().map((shot) => shot.status)).toEqual(['done', 'done']), { timeout: 60_000, interval: 200 });

    for (const { replay, result } of service.shots()) {
      expect(replay!.clip.size).toBeGreaterThan(0);
      // the clip was filmed in real time, by a browser busy with the tests
      expect(Math.abs(result!.metrics.speedMph! - (SCENE.speedInS * 3600) / 63360)).toBeLessThan(1.5);
      expect(Math.abs(result!.metrics.arrowsBoard! - xToBoard(SCENE.ballXIn, 'right'))).toBeLessThan(1.5);
    }
  }, 90_000);

  it('turns the camera off', async () => {
    await start();
    const [track] = service.stream()!.getVideoTracks();

    service.close();

    expect(track.readyState).toBe('ended');
    expect(service.stream()).toBeNull();
  }, 60_000);

  it('does not keep a camera that opened after it was closed', async () => {
    const opening = service.openCamera();
    service.close();
    await opening;

    expect(service.stream()).toBeNull();
  });
});
