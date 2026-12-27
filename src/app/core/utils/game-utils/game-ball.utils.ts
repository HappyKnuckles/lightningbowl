import { Ball, BallDrilling } from 'src/app/core/models/ball.model';
import { BallTracking, Frame, Game, ThrowBall } from 'src/app/core/models/game.model';
import { isFirstBallThrow } from './frame.utils';

// Keys & formatting

/**
 * Which ball model in which weight a ThrowBall is, whichever physical ball it was.
 * Format: "BallName{weight}" e.g. "Storm IQ Tour15"
 */
export function getBallModelKey(ball: ThrowBall): string {
  return ball.weight ? `${ball.name}${ball.weight}` : ball.name;
}

/**
 * Get a compact key string for a ThrowBall used for comparison/deduplication: the model key, plus
 * the arsenal ball when it is known, so two of the same ball count as two.
 * Format: "BallName{weight}" or "BallName{weight}#{arsenalId}". Treat it as opaque; never parse it.
 */
export function getThrowBallKey(ball: ThrowBall): string {
  const model = getBallModelKey(ball);
  return ball.arsenalId ? `${model}#${ball.arsenalId}` : model;
}

/**
 * Format a ThrowBall for human-readable display.
 * Format: "BallName Weightlbs" e.g. "Storm IQ Tour 15lbs"
 */
export function formatThrowBall(ball: ThrowBall | undefined): string {
  if (!ball?.name) return '';
  return ball.weight ? `${ball.name} ${ball.weight}lbs` : ball.name;
}

/** A catalog or arsenal ball, as far as games need it. */
type CatalogBall = Pick<Ball, 'ball_name' | 'core_weight'> & Pick<Partial<Ball>, 'arsenalId'>;

/** A ball as games store it: name and weight, and which arsenal ball it is for one from the arsenal. */
export function toThrowBall(ball: CatalogBall): ThrowBall {
  return ball.arsenalId
    ? { name: ball.ball_name, weight: ball.core_weight, arsenalId: ball.arsenalId }
    : { name: ball.ball_name, weight: ball.core_weight };
}

/** A game's ball without its layout snapshot, as throws store it. */
function toBallRef(ball: ThrowBall): ThrowBall {
  return ball.arsenalId ? { name: ball.name, weight: ball.weight, arsenalId: ball.arsenalId } : { name: ball.name, weight: ball.weight };
}

/**
 * Whether two balls are the same ball: the same arsenal ball where that is known, else the same
 * model in the same weight. Games are migrated to canonical `{ name, weight }` and linked to the
 * arsenal when they load (see `migrateGameBalls`), so this is an exact comparison.
 */
export function sameGameBall(a: ThrowBall, b: ThrowBall): boolean {
  return getThrowBallKey(a) === getThrowBallKey(b);
}

/**
 * The ball in `balls` that `ball` is: the arsenal ball it points at, else the first one of that name
 * and weight (also for a ball whose arsenal ball is gone, so it still gets an image).
 */
export function findBall<T extends CatalogBall>(ball: ThrowBall | undefined, balls: T[]): T | undefined {
  if (!ball?.name) return undefined;
  if (ball.arsenalId) {
    const linked = balls.find((b) => b.arsenalId === ball.arsenalId);
    if (linked) return linked;
  }
  const model = getBallModelKey(ball);
  return balls.find((b) => getBallModelKey({ name: b.ball_name, weight: b.core_weight }) === model);
}

// Game-level accessors

/**
 * How a game records its balls. Games saved before per-throw tracking carry no flag,
 * so fall back to whether any throw actually has a ball on it.
 */
export function getBallTracking(game: Pick<Game, 'ballTracking' | 'frames'>): BallTracking {
  if (game.ballTracking) return game.ballTracking;
  return hasThrowLevelBalls(game.frames ?? []) ? 'throw' : 'game';
}

/**
 * Ball mode of a game being entered. A game keeps its own mode once it carries ball data;
 * one without any follows `fallback` (the user's default), even if it was flagged before:
 * closing the game's ball picker with nothing picked flags it 'game' without adding data,
 * and that must not stop a later switch of the default from applying to it.
 */
export function resolveBallTracking(game: Pick<Game, 'ballTracking' | 'balls' | 'frames'>, fallback: BallTracking): BallTracking {
  const throwBalls = hasThrowLevelBalls(game.frames ?? []);
  const gameBalls = (game.balls ?? []).length > 0;
  if (game.ballTracking && (throwBalls || gameBalls)) return game.ballTracking;
  if (throwBalls) return 'throw';
  if (gameBalls) return 'game';
  return fallback;
}

/** Whether any throw carries a ball, i.e. whether per-throw data exists at all. */
export function hasThrowLevelBalls(frames: Frame[]): boolean {
  return frames.some((frame) => (frame.throws ?? []).some((t) => t.ball?.name));
}

/** Unique balls taken strictly from the throws, in first-use order. */
export function getThrowBalls(frames: Frame[]): ThrowBall[] {
  const seen = new Set<string>();
  const balls: ThrowBall[] = [];
  for (const frame of frames) {
    for (const t of frame.throws ?? []) {
      if (!t.ball?.name) continue;
      const key = getThrowBallKey(t.ball);
      if (!seen.has(key)) {
        seen.add(key);
        balls.push(toBallRef(t.ball));
      }
    }
  }
  return balls;
}

/** Unique ball keys taken strictly from the throws, in first-use order. */
export function getThrowBallKeys(frames: Frame[]): string[] {
  return getThrowBalls(frames).map(getThrowBallKey);
}

/**
 * Number of recorded throws that carry a ball. A pending pick for an unbowled throw is not
 * counted: nothing has been recorded with it yet.
 */
export function countThrowBalls(frames: Frame[]): number {
  return frames.reduce((count, frame) => count + (frame.throws ?? []).filter((t) => t.ball?.name).length, 0);
}

/** How many recorded throws each ball (by `getThrowBallKey`) was thrown on. */
export function countThrowsByBall(frames: Frame[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const frame of frames) {
    for (const t of frame.throws ?? []) {
      if (!t.ball?.name) continue;
      const key = getThrowBallKey(t.ball);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

/** "IQ Tour 15lbs · 34 throws" per ball, most used first. Balls that `labelOf` names the same count as one. */
export function throwBallSummary(frames: Frame[], labelOf: (ball: ThrowBall) => string = formatThrowBall): string {
  const counts = countThrowsByBall(frames);
  const throwsByLabel = new Map<string, number>();
  for (const ball of getThrowBalls(frames)) {
    const label = labelOf(ball);
    throwsByLabel.set(label, (throwsByLabel.get(label) ?? 0) + (counts.get(getThrowBallKey(ball)) ?? 0));
  }
  return [...throwsByLabel.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([label, throws]) => `${label} · ${throws} throws`)
    .join('\n');
}

/**
 * All unique ball keys of a game, read from wherever its tracking mode keeps them: the throws in
 * `throw` tracking, `game.balls` in `game` tracking. Throws can still carry balls on a game that
 * switched to `game` tracking without clearing them, and those must not outvote the selection.
 */
export function getGameBalls(game: Game): string[] {
  return getBallTracking(game) === 'throw' ? getThrowBallKeys(game.frames ?? []) : (game.balls ?? []).map(getThrowBallKey);
}

/** Every ball of a game, from the same source as `getGameBalls`. */
function gameBallList(game: Game): ThrowBall[] {
  const balls =
    getBallTracking(game) === 'throw' ? (game.frames ?? []).flatMap((frame) => (frame.throws ?? []).map((t) => t.ball)) : (game.balls ?? []);
  return balls.filter((ball): ball is ThrowBall => !!ball?.name);
}

/** A game's unique balls, from the same source as `getGameBalls`, in first-use order. */
export function getUniqueGameBalls(game: Game): ThrowBall[] {
  const unique = new Map<string, ThrowBall>();
  for (const ball of gameBallList(game)) {
    if (!unique.has(getThrowBallKey(ball))) unique.set(getThrowBallKey(ball), ball);
  }
  return [...unique.values()];
}

/** Unique values of `format` over a game's balls, in first-use order. */
function uniqueGameBalls(game: Game, format: (ball: ThrowBall) => string): string[] {
  return [...new Set(gameBallList(game).map(format))];
}

/**
 * Unique ball names of a game without their weights (one "Phaze" for Phaze 14 and Phaze 15), for
 * looking the balls up by name.
 */
export function getGameBallNames(game: Game): string[] {
  return uniqueGameBalls(game, (ball) => ball.name);
}

/** Unique balls of a game as shown to the user, with their weight: "Phaze 15lbs". */
export function getGameBallLabels(game: Game): string[] {
  return uniqueGameBalls(game, formatThrowBall);
}

// Carry-over logic

/**
 * Ball carried over from earlier throws, matched by what the throw is for: the last ball
 * used on a first ball at a full rack defaults the next first ball, and the last ball used
 * on a spare shot defaults the next spare shot. Falls back to the last ball used at all
 * when that kind of throw has not happened yet.
 *
 * The tenth frame racks again after a strike or a spare, so its second and third throws can
 * be first balls too: a 10/10/10 tenth carries the first ball throughout, while a 9/-/X
 * tenth carries first ball, spare ball, first ball.
 *
 * Only throws before the given position, in play order, are considered.
 *
 * `previousGames` (oldest first) carries the selection across games: a game's first frames
 * default to the first ball and spare ball the earlier games ended on. A ball of the right
 * kind from an earlier game beats a ball of the other kind from this game, so the first spare
 * shot of game two takes the spare ball, not the strike ball just thrown.
 */
export function getCarryOverThrowBall(frames: Frame[], frameIndex: number, throwIndex: number, previousGames: Frame[][] = []): ThrowBall | undefined {
  const targetFrame = frames[frameIndex];
  const wantFirstBall = targetFrame ? isFirstBallThrow(targetFrame, frameIndex, throwIndex) : throwIndex === 0;

  let previous: CarriedBalls = {};
  for (const gameFrames of previousGames) {
    const carried = collectCarriedBalls(gameFrames, wantFirstBall, gameFrames.length, 0);
    previous = { sameKind: carried.sameKind ?? previous.sameKind, latest: carried.latest ?? previous.latest };
  }
  const current = collectCarriedBalls(frames, wantFirstBall, frameIndex, throwIndex);

  return current.sameKind ?? previous.sameKind ?? current.latest ?? previous.latest;
}

interface CarriedBalls {
  sameKind?: ThrowBall;
  latest?: ThrowBall;
}

/** Last ball of the wanted kind and last ball at all, among throws before (`frameIndex`, `throwIndex`). */
function collectCarriedBalls(frames: Frame[], wantFirstBall: boolean, frameIndex: number, throwIndex: number): CarriedBalls {
  const carried: CarriedBalls = {};
  for (let f = 0; f <= Math.min(frameIndex, frames.length - 1); f++) {
    const frame = frames[f];
    const throws = frame?.throws ?? [];
    for (let t = 0; t < throws.length; t++) {
      if (f === frameIndex && t >= throwIndex) break;
      const ball = throws[t]?.ball;
      if (!ball?.name) continue;
      carried.latest = ball;
      if (isFirstBallThrow(frame, f, t) === wantFirstBall) {
        carried.sameKind = ball;
      }
    }
  }
  return carried;
}

/**
 * Frames whose throw balls are limited to the arsenal (copies; the input is left alone), so a
 * ball carried over from an older game is never one the user has since removed. A ball that
 * names its arsenal ball must be that very ball: the other one of two of the same doesn't count.
 */
export function keepArsenalThrowBalls(frames: Frame[], arsenal: CatalogBall[]): Frame[] {
  const owned = (ball: ThrowBall) => (ball.arsenalId ? arsenal.some((entry) => entry.arsenalId === ball.arsenalId) : !!findBall(ball, arsenal));
  return frames.map((frame) => ({
    ...frame,
    throws: (frame.throws ?? []).map((t) => (t.ball && !owned(t.ball) ? { ...t, ball: undefined } : t)),
  }));
}

// Mutators

/**
 * Assign a ball to a throw within a frames array (mutates).
 * If that throw hasn't been recorded yet, the ball is stashed on the frame as `pendingBall`
 * instead of fabricating a placeholder throw. It is applied once the throw is actually recorded.
 * Picking "no ball" for an unrecorded throw stores `null`, not `undefined`, so the carry-over
 * default in `processPinThrow` knows this was a deliberate clear rather than an untouched pick.
 */
export function setThrowBall(frames: Frame[], frameIndex: number, throwIndex: number, ball: ThrowBall | undefined): void {
  const frame = frames[frameIndex];
  if (!frame) return;

  if (throwIndex < frame.throws.length) {
    frame.throws[throwIndex] = { ...frame.throws[throwIndex], throwIndex: throwIndex + 1, ball };
    return;
  }

  frame.pendingBall = ball ?? null;
  frame.pendingBallThrowIndex = throwIndex;
}

/**
 * Remove every per-throw ball and pending pick (mutates). Used when a game switches to one
 * selection for the whole game, so the throws no longer hold balls that selection replaced.
 */
export function clearThrowBalls(frames: Frame[]): void {
  for (const frame of frames) {
    for (const t of frame.throws ?? []) {
      delete t.ball;
    }
    delete frame.pendingBall;
    delete frame.pendingBallThrowIndex;
  }
}

/**
 * The pending pick belonging to one throw: the ball, `null` for a deliberate clear, or
 * `undefined` when nothing was picked for it — including when the frame's single pick was
 * made for a different throw.
 */
export function getPendingBall(frame: Frame | undefined, throwIndex: number): ThrowBall | null | undefined {
  if (!frame || frame.pendingBall === undefined) return undefined;
  if (frame.pendingBallThrowIndex !== undefined && frame.pendingBallThrowIndex !== throwIndex) return undefined;
  return frame.pendingBall;
}

/** Drop a frame's pending pick once the throw it was made for has been recorded. */
export function clearPendingBall(frame: Frame, throwIndex: number): void {
  if (frame.pendingBallThrowIndex !== undefined && frame.pendingBallThrowIndex !== throwIndex) return;
  frame.pendingBall = undefined;
  frame.pendingBallThrowIndex = undefined;
}

/**
 * Ball to show for a throw: what it was recorded with, else the pick waiting for it, else the
 * ball carried over from earlier throws (and earlier games, see `getCarryOverThrowBall`). A recorded throw answers for itself, absence included —
 * carrying a ball onto it would undo the user clearing the pick.
 */
export function getThrowBallForPosition(
  frames: Frame[],
  frameIndex: number,
  throwIndex: number,
  previousGames: Frame[][] = [],
): ThrowBall | undefined {
  const frame = frames[frameIndex];
  const recordedThrow = frame?.throws?.[throwIndex];
  if (recordedThrow) return recordedThrow.ball;

  const pending = getPendingBall(frame, throwIndex);
  if (pending !== undefined) return pending ?? undefined;

  return getCarryOverThrowBall(frames, frameIndex, throwIndex, previousGames);
}

// Weights

/** A ball as a game stores it: the name, plus the weight when one was recorded. */
export interface StoredBallValue {
  name: string;
  weight?: string;
}

/** Trailing weight in "Name15", "Name 15", "Name 15lbs", "Name 15lb" or "Name 15#". */
const WEIGHT_SUFFIX = /^(.*?\S)\s*(\d{1,2})\s*(?:lbs?|#)?$/i;
const MIN_WEIGHT = 6;
const MAX_WEIGHT = 16;

/**
 * Splits a ball value stored in a game into name and weight. Games store the
 * plain name, or (ball per throw) the name with the weight appended, with or
 * without a space and "lbs". A trailing number only counts as a weight when
 * it's a ball weight (6–16), so names like "Black Widow 3.0" stay intact;
 * callers should still try the value as a plain name first.
 */
export function parseStoredBall(value: string): StoredBallValue {
  const trimmed = value.trim();
  const match = WEIGHT_SUFFIX.exec(trimmed);
  if (match) {
    const weight = Number(match[2]);
    if (weight >= MIN_WEIGHT && weight <= MAX_WEIGHT) return { name: match[1].trim(), weight: String(weight) };
  }
  return { name: trimmed };
}

/** Weight of a ball stored without one that the arsenal doesn't have either. */
export const DEFAULT_BALL_WEIGHT = '15';

/** Ball names compared loosely, only while migrating: case and spacing don't matter. */
function looseName(name: string): string {
  return name.toLowerCase().replace(/\s+/g, '');
}

const nameIndexes = new WeakMap<CatalogBall[], Map<string, string>>();

/** Loose name → the name as the catalog spells it, first entry winning. Cached per list. */
function nameIndex(known: CatalogBall[]): Map<string, string> {
  let index = nameIndexes.get(known);
  if (!index) {
    index = new Map();
    for (const ball of known) {
      const loose = looseName(ball.ball_name);
      if (!index.has(loose)) index.set(loose, ball.ball_name);
    }
    nameIndexes.set(known, index);
  }
  return index;
}

/** The catalog's spelling of a ball name ("phaze ii" → "Phaze II"), or the name itself for an unknown ball. */
function canonicalName(name: string, known: CatalogBall[]): string {
  return nameIndex(known).get(looseName(name)) ?? name;
}

/** "15.0" → "15", as the catalog writes weights. */
function canonicalWeight(weight: string | number): string {
  const numeric = Number(weight);
  return Number.isFinite(numeric) ? String(numeric) : String(weight);
}

/**
 * The weight a ball stored without one gets: the arsenal's weight for that name (the heaviest
 * when it holds several), else `DEFAULT_BALL_WEIGHT`.
 */
export function weightFromArsenal(name: string, arsenal: CatalogBall[]): string {
  const wanted = looseName(name);
  const weights = arsenal
    .filter((ball) => looseName(ball.ball_name) === wanted)
    .map((ball) => Number(ball.core_weight))
    .filter((weight) => Number.isFinite(weight));
  return weights.length > 0 ? String(Math.max(...weights)) : DEFAULT_BALL_WEIGHT;
}

const onlyEntries = new WeakMap<CatalogBall[], Map<string, string | null>>();

/**
 * The arsenal ball a ball stored by name and weight alone must be: the id of the arsenal's only
 * ball of that model and weight. Undefined when the arsenal has none, or several (then nothing
 * says which one was thrown). Cached per list.
 */
function onlyArsenalBall(ball: ThrowBall, arsenal: CatalogBall[]): string | undefined {
  let index = onlyEntries.get(arsenal);
  if (!index) {
    index = new Map();
    for (const entry of arsenal) {
      if (!entry.arsenalId) continue;
      const model = getBallModelKey({ name: entry.ball_name, weight: canonicalWeight(entry.core_weight) });
      index.set(model, index.has(model) ? null : entry.arsenalId);
    }
    onlyEntries.set(arsenal, index);
  }
  return index.get(getBallModelKey(ball)) ?? undefined;
}

/**
 * A ball as games store it, canonical `{ name, weight }`, from any format it was written in: a
 * plain name ("Phaze"), the "Name{weight}" key ("Phaze15"), the display string ("Phaze 15lbs") or
 * a ball object that may lack its weight. The name takes the spelling of the matching `known`
 * ball; a missing weight comes from `weightFromArsenal`. A ball that doesn't say which arsenal
 * ball it is gets linked to the arsenal's only ball of that model and weight, if there is one.
 */
export function toGameBall(value: string | ThrowBall, arsenal: CatalogBall[], known: CatalogBall[] = arsenal): ThrowBall {
  const raw = typeof value === 'string' ? { name: value.trim() } : { name: value.name.trim(), weight: value.weight };
  // a name the catalog knows as it is ("Black Widow 3.0") isn't split into name and weight
  const parsed = raw.weight || nameIndex(known).has(looseName(raw.name)) ? raw : parseStoredBall(raw.name);
  const name = canonicalName(parsed.name, known);
  const ball: ThrowBall = { name, weight: parsed.weight ? canonicalWeight(parsed.weight) : weightFromArsenal(name, arsenal) };
  const stored = typeof value === 'string' ? undefined : value;
  const arsenalId = stored?.arsenalId ?? onlyArsenalBall(ball, arsenal);
  if (arsenalId) ball.arsenalId = arsenalId;
  if (stored?.drilling) ball.drilling = stored.drilling;
  return ball;
}

/**
 * Whether a stored ball still needs `toGameBall`: a string, no weight, not in canonical spelling, or
 * not linked to the arsenal ball it must be.
 */
function needsMigration(value: unknown, arsenal: CatalogBall[], known: CatalogBall[]): boolean {
  if (typeof value === 'string') return true;
  if (typeof value !== 'object' || value === null) return false;
  const ball = value as ThrowBall;
  if (!ball.weight || canonicalWeight(ball.weight) !== ball.weight || canonicalName(ball.name, known) !== ball.name) return true;
  return !ball.arsenalId && onlyArsenalBall(ball, arsenal) !== undefined;
}

/**
 * Brings a game's balls to canonical `{ name, weight }` and links them to the arsenal (see
 * `toGameBall`), dropping the duplicates that leaves ("Phaze 15lbs" and "Phaze" both become
 * Phaze 15). Throw balls get the same treatment. Returns the game itself when nothing changed.
 * Everything after this compares balls exactly.
 */
export function migrateGameBalls<T extends Pick<Game, 'balls' | 'frames'>>(game: T, arsenal: CatalogBall[], known: CatalogBall[] = arsenal): T {
  const stored = (game.balls ?? []) as unknown[];
  const ballsChanged = stored.some((value) => needsMigration(value, arsenal, known));
  const framesChanged = (game.frames ?? []).some((frame) => frame.throws?.some((t) => t.ball && needsMigration(t.ball, arsenal, known)));
  if (!ballsChanged && !framesChanged) return game;

  const migrated = { ...game };
  if (ballsChanged) {
    const unique = new Map<string, ThrowBall>();
    for (const value of stored as (string | ThrowBall)[]) {
      if (!value || (typeof value === 'string' ? !value.trim() : !value.name?.trim())) continue;
      const ball = toGameBall(value, arsenal, known);
      unique.set(getThrowBallKey(ball), ball);
    }
    migrated.balls = [...unique.values()];
  }
  if (framesChanged) {
    migrated.frames = game.frames.map((frame) => ({
      ...frame,
      throws: (frame.throws ?? []).map((t) =>
        t.ball && needsMigration(t.ball, arsenal, known) ? { ...t, ball: toGameBall(t.ball, arsenal, known) } : t,
      ),
    }));
  }
  return migrated;
}

/** A filter value naming one arsenal ball: the model key, "#", the arsenal id. */
const FILTER_VALUE_WITH_ID = /^(.+)#([A-Za-z0-9-]{8,})$/;

/**
 * The ball a saved ball filter value means. Values are `getThrowBallKey`s; older filters hold
 * whatever games stored at the time ("Phaze", "Phaze 15lbs"), which is brought to today's ball.
 */
export function fromBallFilterValue(value: string, arsenal: CatalogBall[], known: CatalogBall[] = arsenal): ThrowBall {
  const withId = FILTER_VALUE_WITH_ID.exec(value);
  if (!withId) return toGameBall(value, arsenal, known);
  return { ...toGameBall(withId[1], arsenal, known), arsenalId: withId[2] };
}

/** A game's balls in a stable order (by "Name{weight}" key), as games are saved. */
export function sortGameBalls(balls: ThrowBall[]): ThrowBall[] {
  return [...balls].sort((a, b) => getThrowBallKey(a).localeCompare(getThrowBallKey(b)));
}

// Arsenal links & layout snapshots

/** Whether any ball of the game, on the game or on a throw, is this arsenal ball. */
export function usesArsenalBall(game: Pick<Game, 'balls' | 'frames'>, arsenalId: string): boolean {
  return (
    (game.balls ?? []).some((ball) => ball.arsenalId === arsenalId) ||
    (game.frames ?? []).some((frame) => (frame.throws ?? []).some((t) => t.ball?.arsenalId === arsenalId))
  );
}

/**
 * Takes the link to an arsenal ball off a game's balls, for when that ball has left the arsenal
 * and no other ball of its model and weight is left: the games then simply name the ball again
 * (and link to it if it comes back). The layout the games were saved with stays. Returns the game
 * itself when it never used the ball.
 */
export function unlinkArsenalBall<T extends Pick<Game, 'balls' | 'frames'>>(game: T, arsenalId: string): T {
  if (!usesArsenalBall(game, arsenalId)) return game;
  const unlink = (ball: ThrowBall): ThrowBall => {
    if (ball.arsenalId !== arsenalId) return ball;
    const rest = { ...ball };
    delete rest.arsenalId;
    return rest;
  };
  return {
    ...game,
    balls: game.balls?.map(unlink),
    frames: (game.frames ?? []).map((frame) => ({
      ...frame,
      throws: (frame.throws ?? []).map((t) => (t.ball ? { ...t, ball: unlink(t.ball) } : t)),
    })),
  };
}

const hasDrilling = (drilling: BallDrilling | undefined): drilling is BallDrilling => !!drilling && Object.keys(drilling).length > 0;

/**
 * A game as it is saved, with the layout of each of its balls recorded on `balls`:
 * - a ball the game was already saved with keeps what was recorded then (also nothing, for games
 *   saved before layouts were recorded: their layout stays unknown, not today's);
 * - a ball new to the game gets a copy of its arsenal ball's drilling as it is now.
 *
 * In per-throw tracking `balls` is rebuilt from the throws first, so it always lists the balls
 * actually thrown. `saved` is the game as last stored; without it every ball counts as new.
 * Returns the game itself when nothing changed.
 */
export function withBallLayouts<T extends Pick<Game, 'balls' | 'ballTracking' | 'frames'>>(
  game: T,
  saved: Pick<Game, 'balls'> | undefined | null,
  arsenal: Pick<Ball, 'arsenalId' | 'drilling'>[],
): T {
  const current = getBallTracking(game) === 'throw' ? getThrowBalls(game.frames ?? []) : game.balls;
  if (!current) return game;

  const savedByKey = new Map((saved?.balls ?? []).map((ball) => [getThrowBallKey(ball), ball]));
  const balls = current.map((ball): ThrowBall => {
    const before = savedByKey.get(getThrowBallKey(ball));
    const drilling = before ? before.drilling : arsenal.find((entry) => entry.arsenalId && entry.arsenalId === ball.arsenalId)?.drilling;
    return hasDrilling(drilling) ? { ...toBallRef(ball), drilling: structuredClone(drilling) } : toBallRef(ball);
  });
  return JSON.stringify(balls) === JSON.stringify(game.balls) ? game : { ...game, balls };
}
