import { ShotCalibration } from 'src/app/core/models/shot-analysis.model';
import { LaneCalibration } from 'src/app/core/utils/shot-analysis-utils/geometry/lane.utils';
import { seededRandom } from 'src/app/core/utils/shot-analysis-utils/geometry/math.utils';

/** A drawn bowling lane in a textured scene, with a ball rolling straight down it. */
export const SCENE = { ballXIn: 12, height: 640, speedInS: 300, width: 360 } as const;

const CORNERS = { foulRight: [250, 600], foulLeft: [110, 600], farRight: [195, 150], farLeft: [165, 150] } as const;

const normalized = ([x, y]: readonly [number, number]): [number, number] => [x / SCENE.width, y / SCENE.height];

export const SCENE_CALIBRATION: ShotCalibration = {
  foulRight: normalized(CORNERS.foulRight),
  foulLeft: normalized(CORNERS.foulLeft),
  farRight: normalized(CORNERS.farRight),
  farLeft: normalized(CORNERS.farLeft),
  farDistanceFt: 60,
  frameTimeS: 0,
};

const lane = LaneCalibration.fromPoints([...CORNERS.foulRight], [...CORNERS.foulLeft], [...CORNERS.farRight], [...CORNERS.farLeft], 60);
const random = seededRandom(1);
const blocks = Array.from({ length: 160 }, () => [random() * SCENE.width, random() * SCENE.height, 6 + random() * 18, 4 + random() * 14, random()]);

/** Draws the scene `sinceReleaseS` after the ball crossed the foul line (negative: before), moved by `shake` px. */
export function drawShotScene(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  sinceReleaseS: number,
  shake: readonly [number, number] = [0, 0],
): void {
  ctx.setTransform(1, 0, 0, 1, shake[0], shake[1]);
  ctx.fillStyle = '#23232b';
  ctx.fillRect(-10, -10, SCENE.width + 20, SCENE.height + 20);
  for (const [x, y, w, h, shade] of blocks) {
    ctx.fillStyle = `hsl(${Math.round(shade * 360)}, 45%, ${30 + Math.round(shade * 40)}%)`;
    ctx.fillRect(x, y, w, h);
  }
  ctx.fillStyle = '#c9a46e';
  ctx.beginPath();
  for (const [x, y] of [CORNERS.foulRight, CORNERS.foulLeft, CORNERS.farLeft, CORNERS.farRight]) ctx.lineTo(x, y);
  ctx.fill();
  const yIn = sinceReleaseS * SCENE.speedInS;
  if (yIn < 0 || yIn > 60 * 12) return;
  const [x, y] = lane.toImage([SCENE.ballXIn, yIn]);
  const d = lane.ballSizePx(yIn);
  ctx.fillStyle = '#1b3fd0';
  ctx.beginPath();
  ctx.arc(x, y - d / 2, d / 2, 0, 2 * Math.PI);
  ctx.fill();
}
