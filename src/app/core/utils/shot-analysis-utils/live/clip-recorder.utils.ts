/**
 * Keeps the camera recording during a live session, so that a shot can be cut out after it was noticed.
 * The device's encoder does the recording: every frame is kept however busy the page is.
 */

/** Without a shot, the recording is started anew this often (s), so it stays small. */
const MAX_CLIP_S = 25;
/** The old recording goes on until the new one holds this much (s): a shot's start is always recorded. */
const OVERLAP_S = 4;
const BITS_PER_SECOND = 12_000_000;
const MIME_TYPES = ['video/mp4;codecs=avc1.640033', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=h264', 'video/webm'];

export interface Clip {
  blob: Blob;
  /** When the recording began (s, `performance.now()` time). */
  startedS: number;
}

interface Recording {
  chunks: Blob[];
  recorder: MediaRecorder;
  startedS: number;
}

const nowS = () => performance.now() / 1000;

export class ClipRecorder {
  readonly #stream: MediaStream;
  /** Running recordings, oldest first. */
  #recordings: Recording[] = [];

  constructor(stream: MediaStream) {
    this.#stream = stream;
    this.#record();
  }

  static isSupported(): boolean {
    return typeof MediaRecorder !== 'undefined';
  }

  /** Call regularly while no ball is rolling: starts the recording anew when it gets long. */
  trim(): void {
    const newest = this.#recordings[this.#recordings.length - 1];
    const age = newest ? nowS() - newest.startedS : Infinity;
    if (age >= MAX_CLIP_S) {
      this.#record();
    } else if (age >= OVERLAP_S) {
      while (this.#recordings.length > 1) this.#discard(this.#recordings.shift()!);
    }
  }

  /** The recording up to now; the next one is already running when it ends. */
  take(): Promise<Clip> {
    if (this.#recordings.length < 2) this.#record();
    const { chunks, recorder, startedS } = this.#recordings.shift()!;
    return new Promise((resolve, reject) => {
      const finish = () => {
        const blob = new Blob(chunks, { type: recorder.mimeType });
        if (blob.size > 0) resolve({ blob, startedS });
        else reject(new Error('nothing was recorded'));
      };
      if (recorder.state === 'inactive') {
        finish();
        return;
      }
      recorder.onstop = finish;
      recorder.stop();
    });
  }

  /** Drops what was recorded and begins again, e.g. after the camera was interrupted. */
  restart(): void {
    this.stop();
    this.#record();
  }

  stop(): void {
    this.#recordings.forEach((recording) => this.#discard(recording));
    this.#recordings = [];
  }

  #record(): void {
    const mimeType = MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(this.#stream, { mimeType, videoBitsPerSecond: BITS_PER_SECOND });
    const recording: Recording = { chunks: [], recorder, startedS: nowS() };
    recorder.onstart = () => (recording.startedS = nowS());
    recorder.ondataavailable = ({ data }) => recording.chunks.push(data);
    recorder.start();
    this.#recordings.push(recording);
  }

  #discard({ recorder }: Recording): void {
    recorder.ondataavailable = null;
    if (recorder.state !== 'inactive') recorder.stop();
  }
}
