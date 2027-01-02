/**
 * Builder for the `bowling_game_draft` localStorage entry the Add Game page
 * restores on load.
 *
 * The timestamp is set far in the future so the draft never expires regardless
 * of the real wall-clock when the screenshots are generated.
 */
import type { Game, ThrowBall } from '../../../src/app/core/models/game.model';
import { buildPinGame, scoreFrames, stampThrowBalls, type PinFrame } from '../lib/scoring';
import { REFERENCE_NOW } from '../lib/constants';

const NEVER_EXPIRES = Date.UTC(3000, 0, 1);

/** One game of a draft: the finished frames, and the throws of the frame still being bowled. */
export interface DraftGame {
  played: PinFrame[];
  current?: PinFrame;
}

export interface DraftOptions {
  /** Balls stamped on every throw: `strike` on first balls, `spare` on the rest. */
  balls?: { strike: ThrowBall; spare: ThrowBall };
  patterns?: string[];
  note?: string;
}

function buildDraftGame({ played, current = [] }: DraftGame, index: number, { balls, patterns = [], note }: DraftOptions): Game {
  const frames: PinFrame[] = [...played];
  if (current.length) frames.push(current);
  while (frames.length < 10) frames.push([]);

  const game = buildPinGame(frames, { gameId: `draft-${index}`, date: REFERENCE_NOW, patterns, note });
  return balls ? stampThrowBalls(game, balls) : game;
}

/** The most a draft game can still reach: a spare on the open frame, strikes from there on. */
function reachableScore(game: Game): number {
  const frames = game.frames.map(({ throws }, i) => {
    const values = throws.map((t) => t.value);
    if (!values.length) return i === 9 ? [10, 10, 10] : [10];
    return i < 9 && values.length === 1 && values[0] < 10 ? [values[0], 10 - values[0]] : values;
  });
  return scoreFrames(frames).total;
}

function makeDraft(draftGames: DraftGame[], activeGame: number, options: DraftOptions): string {
  const games = draftGames.map((draftGame, i) => buildDraftGame(draftGame, i, options));

  return JSON.stringify({
    timestamp: NEVER_EXPIRES,
    games,
    pinModeState: games.map((game, i) => ({
      currentFrameIndex: Math.min(draftGames[i].played.length, 9),
      currentThrowIndex: draftGames[i].played.length > 9 ? game.frames[9].throws.length : (draftGames[i].current?.length ?? 0),
      throwsData: game.frames.map((f) => f.throws),
    })),
    totalScores: games.map((game) => game.totalScore),
    maxScores: games.map(reachableScore),
    isPinInputMode: true,
    gameCount: games.length,
    gameIndex: activeGame,
  });
}

/**
 * An in-progress *pin-mode* game: the `played` frames are entered pin-by-pin
 * (so each renders a mini pin-deck in the grid). `current` is the frame still
 * being entered — pass a single first ball (e.g. `firstBall([10])`) so the last
 * frame on the card shows one throw of input with the deck on the next ball.
 * Omit `current` to park the deck on a fresh rack. Played + current must be
 * fewer than 10 frames.
 */
export function makePinDraft(played: PinFrame[], current: PinFrame = [], options: DraftOptions = {}): string {
  return makeDraft([{ played, current }], 0, options);
}

/** An in-progress 3-game series with `activeGame` (0-based) on screen; a game with no played frames is "Not started". */
export function makeSeriesDraft(games: [DraftGame, DraftGame, DraftGame], activeGame: number, options: DraftOptions = {}): string {
  return makeDraft(games, activeGame, options);
}
