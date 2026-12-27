import { BufferTarget, CanvasSource, Mp4OutputFormat, Output } from 'mediabunny';

import { drawShotScene, SCENE, SCENE_CALIBRATION } from 'src/testing/shot-scene';

import { xToBoard } from '../geometry/lane.utils';
import { cameraFps, trackOnDevice } from './pipeline.utils';

const FPS = 30;
const STILL = 8;

/** A handheld-looking clip of a ball rolling straight down a lane. `keep` tells which frames the camera caught. */
async function makeShot(keep: (frame: number) => boolean = () => true): Promise<Blob> {
  const canvas = new OffscreenCanvas(SCENE.width, SCENE.height);
  const ctx = canvas.getContext('2d')!;
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const source = new CanvasSource(canvas, { codec: 'vp9', bitrate: 2_000_000 });
  output.addVideoTrack(source);
  await output.start();
  const frames = STILL + Math.ceil(((60 * 12) / SCENE.speedInS) * FPS) + 4;
  for (let i = 0; i < frames; i++) {
    if (!keep(i)) continue;
    drawShotScene(ctx, (i - STILL) / FPS, [Math.sin(i * 0.7) * 2, Math.cos(i * 0.5) * 1.5]);
    await source.add(i / FPS, 1 / FPS);
  }
  await output.finalize();
  return new Blob([target.buffer!], { type: 'video/mp4' });
}

describe('trackOnDevice', () => {
  it('follows the ball down the lane and measures the shot', async () => {
    const progress: number[] = [];

    const { result, timings } = await trackOnDevice(await makeShot(), SCENE_CALIBRATION, {
      handedness: 'right',
      measureRevs: false,
      onProgress: (done) => progress.push(done),
    });

    expect(result.fps).toBeCloseTo(FPS, 0);
    expect(result.trackedFromFt).toBeLessThan(10);
    expect(result.trackedToFt).toBeGreaterThan(50);
    expect(result.metrics.speedMph).toBeCloseTo((SCENE.speedInS * 3600) / 63360, 0);
    expect(Math.abs(result.metrics.arrowsBoard! - xToBoard(SCENE.ballXIn, 'right'))).toBeLessThan(1);
    expect(progress.at(-1)).toBe(1);
    expect(timings.totalS).toBeGreaterThan(0);
  }, 120_000);

  it('measures the speed of a clip with skipped frames, aligned to the picture the lane was marked on', async () => {
    const picture = new OffscreenCanvas(SCENE.width, SCENE.height);
    // the tripod was nudged after marking
    drawShotScene(picture.getContext('2d')!, -1, [6, 4]);
    const [dx, dy] = [6 / SCENE.width, 4 / SCENE.height];
    const moved = (p: [number, number]): [number, number] => [p[0] + dx, p[1] + dy];
    const { farLeft, farRight, foulLeft, foulRight } = SCENE_CALIBRATION;
    const calibration = {
      ...SCENE_CALIBRATION,
      farLeft: moved(farLeft),
      farRight: moved(farRight),
      foulLeft: moved(foulLeft),
      foulRight: moved(foulRight),
    };

    const { result } = await trackOnDevice(await makeShot((i) => i % 5 !== 3), calibration, {
      handedness: 'right',
      markedFrame: await createImageBitmap(picture),
      measureRevs: false,
    });

    expect(result.fps).toBe(FPS);
    expect(result.metrics.speedMph).toBeCloseTo((SCENE.speedInS * 3600) / 63360, 0);
    expect(Math.abs(result.metrics.arrowsBoard! - xToBoard(SCENE.ballXIn, 'right'))).toBeLessThan(1);
  }, 120_000);
});

describe('cameraFps', () => {
  it('is the usual rate when frames were skipped and timestamps rounded', () => {
    const times = Array.from({ length: 60 }, (_, i) => Math.round((i * 1000) / 60) / 1000).filter((_, i) => i % 7 !== 2);
    expect(cameraFps(times)).toBe(60);
  });

  it('assumes 30 without frames to tell from', () => {
    expect(cameraFps([])).toBe(30);
  });
});
