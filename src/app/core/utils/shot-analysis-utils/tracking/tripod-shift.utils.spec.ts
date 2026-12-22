import { drawShotScene, SCENE } from 'src/testing/shot-scene';

import { applyHomography } from '../geometry/math.utils';
import { Cv, loadOpenCv } from '../video/opencv.utils';
import { fitSimilarity, tripodShift } from './tripod-shift.utils';

/** The drawn lane in grey, moved by `shake`, with the ball rolling for `sinceReleaseS` or something in front of it. */
function picture(cv: Cv, shake: [number, number], sinceReleaseS = -1, bowler = false): Cv {
  const ctx = new OffscreenCanvas(SCENE.width, SCENE.height).getContext('2d')!;
  drawShotScene(ctx, sinceReleaseS, shake);
  if (bowler) {
    ctx.fillStyle = '#aa3322';
    ctx.fillRect(120, 260, 70, 300);
  }
  const rgba = cv.matFromImageData(ctx.getImageData(0, 0, SCENE.width, SCENE.height));
  const gray = new cv.Mat();
  cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
  rgba.delete();
  return gray;
}

describe('fitSimilarity', () => {
  it('finds a shift and a turn', () => {
    const [cos, sin] = [Math.cos(0.1), Math.sin(0.1)];
    const from = [0, 0, 10, 0, 10, 20, -5, 7];
    const to = Array.from({ length: 4 }, (_, i) => [from[2 * i], from[2 * i + 1]]).flatMap(([x, y]) => [
      cos * x - sin * y + 3,
      sin * x + cos * y - 2,
    ]);

    const h = fitSimilarity(from, to);

    [cos, -sin, 3, sin, cos, -2, 0, 0, 1].forEach((v, i) => expect(h[i]).toBeCloseTo(v, 6));
  });
});

describe('tripodShift', () => {
  it('finds no shift when the camera stood still, whoever is on the lane', async () => {
    const cv = await loadOpenCv();
    expect(tripodShift(cv, picture(cv, [0, 0]), picture(cv, [0, 0], 1, true))).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  }, 60_000);

  it('finds a nudge as well at the foul line as at the pins', async () => {
    const cv = await loadOpenCv();
    const h = tripodShift(cv, picture(cv, [0, 0]), picture(cv, [7, -5], 1, true))!;

    for (const [x, y] of [
      [110, 600],
      [250, 600],
      [165, 150],
    ]) {
      const [u, v] = applyHomography(h, x, y);
      expect(Math.abs(u - x - 7)).toBeLessThan(0.5);
      expect(Math.abs(v - y + 5)).toBeLessThan(0.5);
    }
  }, 60_000);

  it('gives up on pictures with nothing in common', async () => {
    const cv = await loadOpenCv();
    const blank = cv.Mat.zeros(SCENE.height, SCENE.width, cv.CV_8UC1);
    expect(tripodShift(cv, blank, picture(cv, [0, 0]))).toBeNull();
  }, 60_000);
});
