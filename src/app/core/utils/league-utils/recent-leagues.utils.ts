const RECENT_LEAGUES_KEY = 'leagueRecency';

/** Names of the leagues picked last, latest first. */
export function readRecentLeagues(): string[] {
  const savedJson = localStorage.getItem(RECENT_LEAGUES_KEY);
  return savedJson ? JSON.parse(savedJson) : [];
}

export function saveRecentLeagues(leagues: string[]): void {
  localStorage.setItem(RECENT_LEAGUES_KEY, JSON.stringify(leagues));
}

/** Lets the recent leagues follow a league that was renamed or merged into `to`; '' removes it. */
export function renameRecentLeague(from: string, to: string): void {
  const recent = readRecentLeagues();
  if (recent.includes(from)) saveRecentLeagues([...new Set(recent.map((league) => (league === from ? to : league)))].filter(Boolean));
}
