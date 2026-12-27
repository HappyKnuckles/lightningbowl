import { Ball } from 'src/app/core/models/ball.model';
import { Game } from 'src/app/core/models/game.model';
import { getThrowBallKey } from './game-ball.utils';

export interface UsageStats {
  count: number;
  lastUsed: number;
}

/**
 * Count how often each ball was thrown across all games, keyed like ThrowBall keys ("Name{weight}").
 */
export function countBallUsage(games: readonly Game[]): Map<string, UsageStats> {
  const usage = new Map<string, UsageStats>();
  for (const game of games) {
    for (const ball of game.balls ?? []) {
      bump(usage, getThrowBallKey(ball), game.date);
    }
  }
  return usage;
}

/**
 * Count how often each pattern was played across all games, keyed by pattern title.
 */
export function countPatternUsage(games: readonly Game[]): Map<string, UsageStats> {
  const usage = new Map<string, UsageStats>();
  for (const game of games) {
    for (const title of game.patterns ?? []) {
      bump(usage, title, game.date);
    }
  }
  return usage;
}

/**
 * Sort items by usage: most used first, ties broken by most recently used.
 * Unused items keep their relative order (stable sort).
 */
export function rankByUsage<T>(items: readonly T[], usage: Map<string, UsageStats>, keyFn: (item: T) => string): T[] {
  return [...items].sort((a, b) => {
    const usageA = usage.get(keyFn(a));
    const usageB = usage.get(keyFn(b));
    const countDiff = (usageB?.count ?? 0) - (usageA?.count ?? 0);
    if (countDiff !== 0) {
      return countDiff;
    }
    return (usageB?.lastUsed ?? 0) - (usageA?.lastUsed ?? 0);
  });
}

/** The arsenal sorted by how often each ball was thrown, most used first. */
export function rankArsenalByUsage(arsenal: readonly Ball[], games: readonly Game[]): Ball[] {
  return rankByUsage(arsenal, countBallUsage(games), (ball) => getThrowBallKey({ name: ball.ball_name, weight: ball.core_weight }));
}

function bump(usage: Map<string, UsageStats>, key: string, date: number): void {
  const entry = usage.get(key);
  if (entry) {
    entry.count += 1;
    entry.lastUsed = Math.max(entry.lastUsed, date);
  } else {
    usage.set(key, { count: 1, lastUsed: date });
  }
}
