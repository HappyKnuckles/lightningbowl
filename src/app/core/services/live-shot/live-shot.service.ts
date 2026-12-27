import { computed, inject, Injectable, NgZone, signal } from '@angular/core';

import { Handedness, LiveShot, ShotCalibration } from 'src/app/core/models/shot-analysis.model';
import { ShotAnalysisService } from 'src/app/core/services/shot-analysis/shot-analysis.service';
import { Clip, ClipRecorder } from 'src/app/core/utils/shot-analysis-utils/live/clip-recorder.utils';
import { RollingBall, ShotScanner } from 'src/app/core/utils/shot-analysis-utils/live/shot-scanner.utils';
import { loadOpenCv } from 'src/app/core/utils/shot-analysis-utils/video/opencv.utils';

const SCAN_EVERY_MS = 1000 / 15;
/** Video analyzed before the ball was first noticed (s): the release, and an empty lane before it. */
const BEFORE_BALL_S = 1.5;
/** Recorded after the ball should have reached the pins (s). */
const AFTER_PINS_S = 0.8;
/** Clips are large: only this many shots can be replayed. */
const MAX_REPLAYS = 5;

export interface LiveSessionOptions {
  /** The corners marked on `markedFrame`. */
  calibration: ShotCalibration;
  handedness: Handedness;
  markedFrame: ImageBitmap;
}

interface Watch {
  clock: ReturnType<typeof setTimeout> | null;
  ctx: OffscreenCanvasRenderingContext2D;
  options: LiveSessionOptions;
  recorder: ClipRecorder;
  rolling: RollingBall | null;
  scanner: ShotScanner;
  video: HTMLVideoElement;
}

/**
 * Live shot analysis: the camera keeps recording while small pictures of the lane are watched for a ball.
 * When one has rolled to the pins, its clip is analyzed like a picked video, and the camera carries on.
 */
@Injectable({ providedIn: 'root' })
export class LiveShotService {
  readonly #analysis = inject(ShotAnalysisService);
  readonly #zone = inject(NgZone);
  readonly #stream = signal<MediaStream | null>(null);
  /** Frames per second the camera was set to. */
  readonly frameRate = computed(() => Math.round(this.#stream()?.getVideoTracks()[0]?.getSettings().frameRate ?? 0));
  readonly #ballRolling = signal(false);

  readonly #shots = signal<LiveShot[]>([]);
  readonly ballRolling = this.#ballRolling.asReadonly();
  /** The session's shots, latest first. */
  readonly shots = this.#shots.asReadonly();
  /** The camera's picture; null while it is off. */
  readonly stream = this.#stream.asReadonly();

  #abort = new AbortController();
  #nextId = 1;
  /** Counts openings and closings, to notice when the camera was closed while it was still opening. */
  #openings = 0;
  #queue: Promise<void> = Promise.resolve();
  #wakeLock: WakeLockSentinel | null = null;
  #watch: Watch | null = null;

  /** The camera pauses while the app is in the background: what was recorded around that is no use. */
  readonly #onVisibilityChange = () => {
    const watch = this.#watch;
    if (document.visibilityState !== 'visible' || !watch) return;
    watch.rolling = null;
    this.#ballRolling.set(false);
    watch.scanner.reset();
    watch.recorder.restart();
    void watch.video.play().catch(() => undefined);
    void this.#keepScreenOn();
  };

  isSupported(): boolean {
    return !!navigator.mediaDevices?.getUserMedia && ClipRecorder.isSupported();
  }

  /** Opens the back camera. Rejects when it isn't available or allowed. */
  async openCamera(): Promise<void> {
    this.close();
    const opening = this.#openings;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'environment', frameRate: { ideal: 60 }, height: { ideal: 1080 }, width: { ideal: 1920 } },
    });
    if (opening !== this.#openings) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    // taken away, e.g. by a phone call or another app
    stream.getVideoTracks()[0].onended = () => this.close();
    this.#stream.set(stream);
  }

  /** Watches the lane from now on; `video` plays the camera's {@link stream}. */
  async start(video: HTMLVideoElement, options: LiveSessionOptions): Promise<void> {
    const stream = this.#stream();
    const cv = await loadOpenCv();
    if (!stream || stream !== this.#stream()) return;
    this.#stopWatching();
    const recorder = new ClipRecorder(stream);
    const scanner = new ShotScanner(cv, options.calibration, video.videoWidth, video.videoHeight);
    const ctx = new OffscreenCanvas(scanner.width, scanner.height).getContext('2d', { willReadFrequently: true })!;
    this.#watch = { clock: null, ctx, options, recorder, rolling: null, scanner, video };
    document.addEventListener('visibilitychange', this.#onVisibilityChange);
    void this.#keepScreenOn();
    // many times a second: only what the signals say changes the page
    this.#zone.runOutsideAngular(() => this.#look(this.#watch!));
  }

  /** Turns the camera off. Shots already thrown are still analyzed. */
  close(): void {
    this.#openings++;
    this.#stopWatching();
    this.#stream()
      ?.getTracks()
      .forEach((track) => track.stop());
    this.#stream.set(null);
  }

  /** Forgets the session's shots and stops analyzing them. */
  clear(): void {
    this.#abort.abort();
    this.#abort = new AbortController();
    this.#shots.set([]);
  }

  #look(watch: Watch): void {
    if (watch !== this.#watch) return;
    const started = performance.now();
    try {
      this.#scan(watch, started / 1000);
    } catch (error) {
      console.error('Watching the lane failed:', error);
      this.close();
      return;
    }
    watch.clock = setTimeout(() => this.#look(watch), Math.max(0, SCAN_EVERY_MS - (performance.now() - started)));
  }

  #scan(watch: Watch, now: number): void {
    const { ctx, recorder, scanner, video } = watch;
    if (watch.rolling) {
      if (now < watch.rolling.reachesPinsS + AFTER_PINS_S) return;
      this.#addShot(recorder.take(), watch.rolling, now, watch.options);
      watch.rolling = null;
      this.#ballRolling.set(false);
      scanner.reset();
    }
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    const { left, top, width, height } = scanner.area;
    ctx.drawImage(video, left, top, width, height, 0, 0, scanner.width, scanner.height);
    watch.rolling = scanner.scan(ctx.getImageData(0, 0, scanner.width, scanner.height), now);
    if (watch.rolling) this.#ballRolling.set(true);
    else recorder.trim();
  }

  #addShot(recording: Promise<Clip>, ball: RollingBall, endedS: number, options: LiveSessionOptions): void {
    const id = this.#nextId++;
    const { signal: aborted } = this.#abort;
    this.#shots.update((shots) => [{ at: new Date(), id, replay: null, result: null, status: 'analyzing' }, ...shots]);
    // one at a time, in the order they were thrown
    this.#queue = this.#queue.then(async () => {
      try {
        const { blob, startedS } = await recording;
        if (aborted.aborted) return;
        const window = { startS: Math.max(0, ball.firstSeenS - BEFORE_BALL_S - startedS), endS: endedS - startedS };
        this.#update(id, { replay: { clip: blob, ...window } });
        const result = await this.#analysis.analyzeOnDevice(
          blob,
          { ...options.calibration, frameTimeS: window.startS },
          { handedness: options.handedness, markedFrame: options.markedFrame, signal: aborted, window },
        );
        this.#update(id, { result, status: 'done' });
      } catch {
        // logged by the analysis; after `clear` there is no shot left to update
        this.#update(id, { status: 'failed' });
      }
    });
    // handled in the queue, but it may fail before its turn comes
    recording.catch(() => undefined);
  }

  #update(id: number, change: Partial<LiveShot>): void {
    this.#shots.update((shots) =>
      shots.map((shot) => (shot.id === id ? { ...shot, ...change } : shot)).map((shot, i) => (i < MAX_REPLAYS ? shot : { ...shot, replay: null })),
    );
  }

  #stopWatching(): void {
    const watch = this.#watch;
    this.#watch = null;
    this.#ballRolling.set(false);
    document.removeEventListener('visibilitychange', this.#onVisibilityChange);
    void this.#wakeLock?.release().catch(() => undefined);
    this.#wakeLock = null;
    if (!watch) return;
    if (watch.clock !== null) clearTimeout(watch.clock);
    watch.recorder.stop();
    watch.scanner.dispose();
  }

  async #keepScreenOn(): Promise<void> {
    try {
      const lock = await navigator.wakeLock?.request('screen');
      if (this.#watch) this.#wakeLock = lock ?? null;
      else await lock?.release();
    } catch {
      // not supported or not allowed now (e.g. battery saver)
    }
  }
}
