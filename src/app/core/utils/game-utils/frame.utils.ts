import { Throw, Frame, Game } from 'src/app/core/models/game.model';

// Constructors

export function createThrow(value: number, throwIndex: number): Throw {
  return { value, throwIndex };
}

export function createEmptyFrame(frameIndex: number): Frame {
  return { frameIndex, throws: [] };
}

export function createEmptyFrames(): Frame[] {
  return Array.from({ length: 10 }, (_, i) => createEmptyFrame(i + 1));
}

export function createEmptyGame(): Game {
  return {
    gameId: '',
    date: 0,
    frames: createEmptyFrames(),
    totalScore: 0,
    frameScores: [],
    isClean: false,
    isPerfect: false,
    isPinMode: false,
    isPractice: true,
    note: '',
    league: '',
    patterns: [],
    balls: [],
  };
}

// Accessors

/** Throw value at an index, or undefined if it doesn't exist. */
export function getThrowValue(frame: Frame | undefined, throwIndex: number): number | undefined {
  if (!frame || !frame.throws || throwIndex < 0 || throwIndex >= frame.throws.length) {
    return undefined;
  }
  return frame.throws[throwIndex]?.value;
}

export function getThrowValues(frame: Frame | undefined): number[] {
  if (!frame || !frame.throws) return [];
  return frame.throws.map((t: Throw) => t.value);
}

// Predicates

/** Strike = first throw is 10. */
export function isStrike(frame: Frame | undefined): boolean {
  return getThrowValue(frame, 0) === 10;
}

/** Spare = first two throws sum to 10, but not a strike. */
export function isSpare(frame: Frame | undefined): boolean {
  const first = getThrowValue(frame, 0);
  const second = getThrowValue(frame, 1);
  if (first === undefined || second === undefined) return false;
  return first !== 10 && first + second === 10;
}

/** Whether a frame has all required throws. */
export function isFrameComplete(frame: Frame | undefined, frameIndex: number): boolean {
  if (!frame || !frame.throws) return false;

  if (frameIndex < 9) {
    if (isStrike(frame)) return true;
    return frame.throws.length >= 2;
  }

  const first = getThrowValue(frame, 0);
  const second = getThrowValue(frame, 1);

  if (first === undefined) return false;
  if (second === undefined) return false;

  if (first === 10 || first + second === 10) {
    return frame.throws.length >= 3;
  }

  return true;
}

export function isAllFramesComplete(game: Game): boolean {
  if (!game.frames || game.frames.length < 10) return false;
  return isFrameComplete(game.frames[9], 9);
}

export function calculateIsClean(frames: Frame[]): boolean {
  for (let i = 0; i < Math.min(frames.length, 10); i++) {
    const frame = frames[i];
    if (!frame || !frame.throws || frame.throws.length === 0) continue;

    const first = getThrowValue(frame, 0);
    const second = getThrowValue(frame, 1);

    if (first === undefined) continue;

    if (i < 9) {
      if (first !== 10 && (second === undefined || first + second < 10)) {
        return false;
      }
    } else {
      if (second === undefined) continue;
      if (first !== 10 && first + second < 10) {
        return false;
      }
    }
  }
  return true;
}

// Mutators (operate on Frame[] / Frame in place)

/**
 * Set a throw value in a frame (mutates). Handles throwIndex assignment, and keeps the ball the
 * throw was bowled with — but nothing else: a typed value carries no pin data, so the previous
 * throw's `pinsLeftStanding`/`pinsKnockedDown`/`isSplit` are dropped rather than carried forward.
 * Keeping them turns a re-typed strike into a strike that still leaves the 10 pin standing, which
 * then feeds the leave and spare stats and the pin deck.
 */
export function setThrowInFrame(frame: Frame, throwIndex: number, value: number): void {
  if (!frame.throws) frame.throws = [];

  while (frame.throws.length <= throwIndex) {
    frame.throws.push(createThrow(0, frame.throws.length + 1));
  }

  const ball = frame.throws[throwIndex]?.ball;
  frame.throws[throwIndex] = { ...createThrow(value, throwIndex + 1), ...(ball ? { ball } : {}) };
}

/** Remove a throw at an index (mutates). */
export function removeThrowFromFrame(frame: Frame, throwIndex: number): void {
  if (frame.throws && throwIndex >= 0 && throwIndex < frame.throws.length) {
    frame.throws.splice(throwIndex, 1);
    frame.throws.forEach((t, idx) => {
      t.throwIndex = idx + 1;
    });
  }
}

/** Record a throw within a frames array (mutates). Preserves other throw data (e.g. ball). */
export function recordThrow(frames: Frame[], frameIndex: number, throwIndex: number, value: number): void {
  const frame = frames[frameIndex];
  if (!frame) return;
  setThrowInFrame(frame, throwIndex, value);
}

/** Remove a throw within a frames array (mutates). */
export function removeThrow(frames: Frame[], frameIndex: number, throwIndex: number): void {
  const frame = frames[frameIndex];
  if (!frame?.throws) return;
  if (throwIndex >= 0 && throwIndex < frame.throws.length) {
    frame.throws.splice(throwIndex, 1);
    frame.throws.forEach((t, idx) => {
      t.throwIndex = idx + 1;
    });
  }
}

// Transforms & cloning

/**
 * Copy of a game containing only completed frames, for partial live-stats.
 * totalScore is set to the last available frameScore so rate denominators stay correct.
 */
export function toCompletedFramesGame(game: Game): Game {
  const completedFrames = game.frames.filter((f, i) => isFrameComplete(f, i));
  const lastScore = completedFrames.length > 0 ? (game.frameScores[completedFrames.length - 1] ?? 0) : 0;
  return { ...game, frames: completedFrames, totalScore: lastScore };
}

export function cloneFrames(frames: Frame[]): Frame[] {
  return frames.map((frame) => ({
    ...frame,
    throws: frame.throws.map((t: Throw) => ({ ...t })),
  }));
}

export function cloneGame(game: Game): Game {
  return {
    ...game,
    frames: cloneFrames(game.frames),
    frameScores: [...game.frameScores],
    patterns: [...game.patterns],
    balls: game.balls ? [...game.balls] : undefined,
  };
}

/** Convert number[][] to Frame[]. Used for legacy migration and OCR results. */
export function numberArraysToFrames(numberArrays: number[][]): Frame[] {
  return numberArrays.map((frameArray, frameIndex) => ({
    frameIndex: frameIndex + 1,
    throws: frameArray.map((value, throwIndex) => createThrow(value, throwIndex + 1)),
  }));
}

/**
 * Whether a throw is a first ball at a full rack, the only kind of throw that can strike.
 * In frames 1-9 that is throw 1. The tenth frame racks again after a strike or a spare,
 * so its second and third throws can be first balls too.
 */
export function isFirstBallThrow(frame: Frame, frameIndex: number, throwIndex: number): boolean {
  if (throwIndex === 0) return true;
  if (frameIndex !== 9) return false;

  const first = frame.throws?.[0]?.value;
  const second = frame.throws?.[1]?.value;

  if (throwIndex === 1) return first === 10;
  if (throwIndex === 2) {
    if (first === undefined || second === undefined) return false;
    const afterDouble = first === 10 && second === 10;
    const afterSpare = first !== 10 && first + second === 10;
    return afterDouble || afterSpare;
  }
  return false;
}

/**
 * A game as the marks a scoresheet would show, one group per bowled frame: "X 8/ 9– X 9/ 6".
 * Strikes are X, spares /, misses –; the tenth frame lists all its balls ("X9/").
 */
export function frameMarks(frames: Frame[]): string {
  const mark = (value: number) => (value === 10 ? 'X' : value === 0 ? '–' : String(value));
  return frames
    .map((frame, frameIndex) => {
      const values = getThrowValues(frame);
      if (values.length === 0) return '';
      if (frameIndex < 9) {
        if (values[0] === 10) return 'X';
        if (values.length > 1 && values[0] + values[1] === 10) return `${mark(values[0])}/`;
        return values.map(mark).join('');
      }
      // Tenth frame: a ball after a strike or a spare faces a fresh rack.
      let rackLeft = 10;
      return values
        .map((value) => {
          const fresh = rackLeft === 10;
          const text = !fresh && value === rackLeft ? '/' : mark(value);
          rackLeft = rackLeft - value === 0 ? 10 : rackLeft - value;
          return text;
        })
        .join('');
    })
    .filter(Boolean)
    .join(' ');
}
