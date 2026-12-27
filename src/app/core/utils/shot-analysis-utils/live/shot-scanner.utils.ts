/** Watches the lane during a live session and tells when a ball is rolling down it. */
import { ShotCalibration } from 'src/app/core/models/shot-analysis.model';

import { LANE_LENGTH_IN, LANE_WIDTH_IN, LaneCalibration, Point } from '../geometry/lane.utils';
import { IDENTITY } from '../geometry/math.utils';
import { BallDetector } from '../tracking/ball-detector.utils';
import { BallTracker } from '../tracking/ball-tracker.utils';
import { CropRect } from '../video/frame.utils';
import { Cv, release } from '../video/opencv.utils';

/** The lane is looked at this small: enough to notice a ball, a fraction of the work of measuring it. */
const SCAN_MAX_PX = 640;
/** Where a ball is looked for (ft): past the bowler's feet, before the pinsetter. */
const SCAN_FT: [number, number] = [4, 45];
/** A few looks a second, and some are late while a shot is being analyzed. */
const MAX_GAP_S = 0.5;
/** This many looks at something the size of a ball, moving this far (in) at a ball's speed, are a shot. */
const MIN_LOOKS = 4;
const MIN_PROGRESS_IN = 96;

/** A ball on its way to the pins, in the seconds the scans were given. */
export interface RollingBall {
  firstSeenS: number;
  reachesPinsS: number;
}

export class ShotScanner {
  /** The part of the frame to scan, and the size to scan it at. */
  readonly area: CropRect;
  readonly height: number;
  readonly width: number;

  readonly #cv: Cv;
  readonly #detector: BallDetector;
  #looks = 0;
  #tracker = new BallTracker(MAX_GAP_S);

  constructor(cv: Cv, calibration: ShotCalibration, frameW: number, frameH: number) {
    this.#cv = cv;
    const px = ([x, y]: [number, number]): Point => [x * frameW, y * frameH];
    const lane = LaneCalibration.fromPoints(
      px(calibration.foulRight),
      px(calibration.foulLeft),
      px(calibration.farRight),
      px(calibration.farLeft),
      calibration.farDistanceFt,
    );
    const outline = [
      [0, 0],
      [LANE_WIDTH_IN, 0],
      [LANE_WIDTH_IN, LANE_LENGTH_IN],
      [0, LANE_LENGTH_IN],
    ].map((p) => lane.toImage(p as Point));
    const xs = outline.map(([x]) => x);
    const ys = outline.map(([, y]) => y);
    const left = Math.max(0, Math.floor(Math.min(...xs)) - 8);
    const top = Math.max(0, Math.floor(Math.min(...ys)) - 8);
    this.area = {
      left,
      top,
      width: Math.min(frameW, Math.ceil(Math.max(...xs)) + 8) - left,
      height: Math.min(frameH, Math.ceil(Math.max(...ys)) + 8) - top,
    };
    const scale = Math.min(1, SCAN_MAX_PX / Math.max(this.area.width, this.area.height));
    this.width = Math.max(1, Math.round(this.area.width * scale));
    this.height = Math.max(1, Math.round(this.area.height * scale));
    const small = lane.through([scale, 0, -left * scale, 0, scale, -top * scale, 0, 0, 1]);
    this.#detector = new BallDetector(cv, small, this.width, this.height, SCAN_FT[0] * 12, SCAN_FT[1] * 12);
  }

  /** Looks at the scan area ({@link width} x {@link height} pixels) at time `t` (s). */
  scan(pixels: ImageData, t: number): RollingBall | null {
    const cv = this.#cv;
    const rgba = cv.matFromImageData(pixels);
    const rgb = new cv.Mat();
    try {
      cv.cvtColor(rgba, rgb, cv.COLOR_RGBA2RGB);
      this.#tracker.update(t, this.#detector.detect(rgb, IDENTITY, this.#looks++, t));
    } finally {
      release(rgba, rgb);
    }
    // a session is long: only what is moving now matters
    this.#tracker.finished = [];
    const ball = this.#tracker.active.find((track) => track.isPlausible(MIN_LOOKS) && track.progressIn >= MIN_PROGRESS_IN);
    if (!ball) return null;
    const first = ball.points[0];
    const speed = ball.progressIn / (ball.last.t - first.t);
    return { firstSeenS: first.t, reachesPinsS: ball.last.t + Math.max(0, LANE_LENGTH_IN - ball.last.yIn) / speed };
  }

  /** Forgets what was moving, e.g. once a shot is over. */
  reset(): void {
    this.#tracker = new BallTracker(MAX_GAP_S);
  }

  dispose(): void {
    this.#detector.dispose();
  }
}
