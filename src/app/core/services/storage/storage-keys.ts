export const STORAGE_PREFIX = {
  game: 'game',
  league: 'league',
  arsenal: 'arsenal',
  searchHistory: 'search_history',
} as const;

export const StorageKeys = {
  game: (gameId: string): string => `${STORAGE_PREFIX.game}${gameId}`,
  league: (leagueName: string): string => `${STORAGE_PREFIX.league}_${leagueName}`,
  arsenal: (ballId: string | number, coreWeight: string | number): string => `${STORAGE_PREFIX.arsenal}_${ballId}_${coreWeight}`,
  searchHistory: (context: string): string => `${STORAGE_PREFIX.searchHistory}_${context}`,
  ballCache: 'ball_cache',
  patternCache: 'pattern_cache',
  /** Set once leagues only games refer to were created; must not start with a STORAGE_PREFIX. */
  leaguesMigrated: 'migrated_leagues',
} as const;

// Single-record keys.
export const SETTINGS_KEYS = {
  bowlerFit: 'bowler_fit',
  layoutPresets: 'layout_presets',
} as const;
