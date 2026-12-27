/** How far a camera on a tripod was nudged between two pictures. */
import { applyHomography, IDENTITY, Mat3 } from '../geometry/math.utils';
import { Cv, release } from '../video/opencv.utils';

const CORNERS = 300;
const MIN_CORNERS = 12;
/** Corners off by more than this (px) from what the others say have moved themselves: bowlers, pins. */
const TOLERANCES_PX = [4, 2, 1.5];
/** Below this (px) the camera hasn't moved: the measured shift is noise. */
const STILL_PX = 0.5;

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** The shift, turn and scale that take the points `from` to `to` (x, y after each other), least squares. */
export function fitSimilarity(from: readonly number[], to: readonly number[]): Mat3 {
  const n = from.length / 2;
  const mean = (v: readonly number[], axis: number) => v.reduce((sum, x, i) => (i % 2 === axis ? sum + x : sum), 0) / n;
  const [fx, fy, tx, ty] = [mean(from, 0), mean(from, 1), mean(to, 0), mean(to, 1)];
  let dot = 0;
  let cross = 0;
  let size = 0;
  for (let i = 0; i < 2 * n; i += 2) {
    const [x, y, u, v] = [from[i] - fx, from[i + 1] - fy, to[i] - tx, to[i + 1] - ty];
    dot += x * u + y * v;
    cross += x * v - y * u;
    size += x * x + y * y;
  }
  const a = size > 0 ? dot / size : 1;
  const b = size > 0 ? cross / size : 0;
  return [a, -b, tx - a * fx + b * fy, b, a, ty - b * fx - a * fy, 0, 0, 1];
}

/**
 * Maps the pixels of `from` to those of `to`, two grey pictures of the same size from a camera on a tripod;
 * null when they have too little in common.
 *
 * A nudge only shifts and turns the picture a little. A full homography would follow the noise of the
 * corners instead: they are mostly around the pins, and it was off by dozens of pixels at the foul line.
 */
export function tripodShift(cv: Cv, from: Cv, to: Cv): Mat3 | null {
  const corners = new cv.Mat();
  const found = new cv.Mat();
  const status = new cv.Mat();
  const err = new cv.Mat();
  try {
    cv.goodFeaturesToTrack(from, corners, CORNERS, 0.01, 6);
    if (corners.rows < MIN_CORNERS) return null;
    const criteria = new cv.TermCriteria(cv.TermCriteria_COUNT + cv.TermCriteria_EPS, 20, 0.03);
    cv.calcOpticalFlowPyrLK(from, to, corners, found, status, err, new cv.Size(21, 21), 3, criteria);
    const pairs: number[][] = [];
    for (let i = 0; i < corners.rows; i++) {
      if (status.data[i] === 1) {
        pairs.push([corners.data32F[2 * i], corners.data32F[2 * i + 1], found.data32F[2 * i], found.data32F[2 * i + 1]]);
      }
    }
    if (pairs.length < MIN_CORNERS) return null;
    const dx = median(pairs.map(([x, , u]) => u - x));
    const dy = median(pairs.map(([, y, , v]) => v - y));
    if (Math.hypot(dx, dy) < STILL_PX && median(pairs.map(([x, y, u, v]) => Math.hypot(u - x, v - y))) < STILL_PX) return IDENTITY;
    let h: Mat3 = [1, 0, dx, 0, 1, dy, 0, 0, 1];
    for (const tolerance of TOLERANCES_PX) {
      const agreeing = pairs.filter(([x, y, u, v]) => {
        const [px, py] = applyHomography(h, x, y);
        return Math.hypot(px - u, py - v) < tolerance;
      });
      if (agreeing.length < MIN_CORNERS) return null;
      h = fitSimilarity(
        agreeing.flatMap(([x, y]) => [x, y]),
        agreeing.flatMap(([, , u, v]) => [u, v]),
      );
    }
    return h;
  } finally {
    release(corners, found, status, err);
  }
}
