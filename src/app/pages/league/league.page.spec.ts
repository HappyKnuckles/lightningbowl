import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Game } from 'src/app/core/models/game.model';
import { League } from 'src/app/core/models/league.model';
import { PIN_STAT_DEFINITIONS } from 'src/app/core/configs/stat-definitions/stat-definitions';
import { GameStatsService } from 'src/app/core/services/game-stats/game-stats.service';
import { AppFacade } from 'src/app/core/stores/app.facade';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { GamesStore } from 'src/app/core/stores/games.store';
import { LeaguesStore } from 'src/app/core/stores/leagues.store';
import { LeaguePage } from './league.page';
import { makeGame } from 'src/testing/fixtures';
import { vi } from 'vitest';

// `games` must be a real signal: the page derives per-league stats with `computed`,
// which only recomputes when a signal it read actually changes.
const gamesSignal = signal<Game[]>([]);

const mockGamesStore = {
  games: gamesSignal,
  loadGameHistory: vi.fn().mockReturnValue(Promise.resolve([])),
};

const mockBallsStore = {
  allBalls: vi.fn().mockReturnValue([]),
};

const leagueList = signal<League[]>([]);
const mockLeaguesStore = {
  leagueList,
  leagues: computed(() => leagueList().map((league) => league.name)),
  getLeague: (name?: string) => leagueList().find((league) => league.name === name),
  leaguesNeedingReview: computed(() => leagueList().filter((league) => league.needsReview)),
  markLeaguesReviewed: vi.fn().mockReturnValue(Promise.resolve()),
  addLeague: vi.fn().mockReturnValue(Promise.resolve()),
  deleteLeague: vi.fn().mockReturnValue(Promise.resolve()),
};

const mockAppFacade = {
  editLeague: vi.fn().mockReturnValue(Promise.resolve()),
};

const day = (iso: string) => new Date(`${iso}T20:00:00`).getTime();
const thursday: League = {
  name: 'Thursday',
  type: 'league',
  createdAt: 0,
  seasons: [
    { id: 'old', name: '2025/26', start: new Date('2025-09-04T00:00:00').getTime() },
    { id: 'new', name: '2026/27', start: new Date('2026-09-03T00:00:00').getTime() },
  ],
};

describe('LeaguePage', () => {
  let component: LeaguePage;
  let fixture: ComponentFixture<LeaguePage>;

  beforeEach(async () => {
    gamesSignal.set([]);
    leagueList.set([]);
    await TestBed.configureTestingModule({
      imports: [LeaguePage],
      providers: [
        { provide: GamesStore, useValue: mockGamesStore },
        { provide: BallsStore, useValue: mockBallsStore },
        { provide: LeaguesStore, useValue: mockLeaguesStore },
        { provide: AppFacade, useValue: mockAppFacade },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(LeaguePage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('leagues carried over from the old design', () => {
    const card = () => (fixture.nativeElement as HTMLElement).querySelector('.review-card');

    it('tells the user to set them up and tags each one', () => {
      leagueList.set([{ name: 'Monday', type: 'league', seasons: [], createdAt: 0, needsReview: true }, thursday]);
      fixture.detectChanges();

      expect(component.leaguesNeedingReview()).toEqual(['Monday']);
      expect(card()?.textContent).toContain('Your leagues were updated');
      expect(card()?.textContent).toContain('Set up Monday');
      expect(component.leagueSummaries()['Monday'].needsReview).toBe(true);
      expect(component.leagueSummaries()['Thursday'].needsReview).toBe(false);
    });

    it('shows nothing when every league is set up', () => {
      leagueList.set([thursday]);
      fixture.detectChanges();

      expect(card()).toBeNull();
    });

    it('keeps them as they are on request', async () => {
      await component.keepLeaguesAsTheyAre();

      expect(mockLeaguesStore.markLeaguesReviewed).toHaveBeenCalled();
    });
  });

  it('should expose pin stat definitions used by stats page', () => {
    expect(component.PIN_STAT_DEFINITIONS).toBe(PIN_STAT_DEFINITIONS);
  });

  it('lists leagues with games first, then saved leagues that have none yet', () => {
    leagueList.set([thursday, { name: 'Cup', type: 'tournament', seasons: [], createdAt: 0 }]);
    gamesSignal.set([makeGame({ gameId: 'a', league: 'Thursday' }), makeGame({ gameId: 'b' })]);

    expect(component.leagueKeys()).toEqual(['Thursday', 'Practice', 'Cup']);
    expect(component.leagueSummaries()['Cup'].isTournament).toBe(true);
  });

  it('lists finished events last and narrows the list to leagues or tournaments', () => {
    leagueList.set([
      { name: 'Old', type: 'league', seasons: [], createdAt: 0, finished: true },
      { name: 'Cup', type: 'tournament', seasons: [], createdAt: 0 },
      { name: 'Thursday', type: 'league', seasons: [], createdAt: 0 },
    ]);
    gamesSignal.set([makeGame({ gameId: 'a', league: 'Old' }), makeGame({ gameId: 'b' })]);

    expect(component.leagueKeys()).toEqual(['Practice', 'Cup', 'Thursday', 'Old']);
    component.view.set('league');
    expect(component.shownLeagueKeys()).toEqual(['Thursday', 'Old']);
    component.view.set('tournament');
    expect(component.shownLeagueKeys()).toEqual(['Cup']);
    expect(component.viewTitle()).toBe('Tournaments');
  });

  it('says so when the picked view has no events', () => {
    leagueList.set([thursday]);
    component.view.set('tournament');
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.no-game-text')?.textContent).toContain('No tournaments yet!');
  });

  it('summarises the running season of a league in the list', () => {
    leagueList.set([thursday]);
    gamesSignal.set([
      makeGame({ gameId: 'a', league: 'Thursday', date: day('2025-10-02'), totalScore: 150 }),
      makeGame({ gameId: 'b', league: 'Thursday', date: day('2026-09-03'), totalScore: 200 }),
      makeGame({ gameId: 'c', league: 'Thursday', date: day('2026-09-10'), totalScore: 210 }),
    ]);

    expect(component.leagueSummaries()['Thursday']).toMatchObject({ season: '2026/27', games: 2, average: 205, high: 210 });
    expect(component.leagueSummaries()['Thursday'].handicap).toBeUndefined();
  });

  it('shows the last season once it has ended, and games after it only under "All"', () => {
    const handicap = { basis: 220, percentage: 90 };
    const end = new Date('2026-04-30T00:00:00').getTime();
    leagueList.set([{ ...thursday, seasons: [{ ...thursday.seasons[0], end, handicap }] }]);
    gamesSignal.set([
      makeGame({ gameId: 'last', league: 'Thursday', date: day('2026-04-30'), totalScore: 150 }),
      makeGame({ gameId: 'summer', league: 'Thursday', date: day('2026-06-01'), totalScore: 200 }),
    ]);
    fixture.detectChanges();

    expect(component.leagueSummaries()['Thursday']).toMatchObject({ season: '2025/26', seasonEnded: true, games: 1, average: 150 });
    expect(component.leagueSummaries()['Thursday'].handicap).toBeUndefined();
    expect((fixture.nativeElement as HTMLElement).querySelector('.season-line')?.textContent).toContain('Season 2025/26 · Ended');

    component.openLeague('Thursday');
    expect(component.detailGames().map((game) => game.gameId)).toEqual(['last']);
    component.selectSeason('all');
    expect(component.detailGames()).toHaveLength(2);
  });

  it("shows an event's current handicap in the list and next to the running season", () => {
    const handicap = { basis: 220, percentage: 90 };
    leagueList.set([
      { ...thursday, seasons: thursday.seasons.map((season) => ({ ...season, handicap })) },
      { name: 'Over', type: 'league', seasons: [], createdAt: 0, finished: true, handicap },
    ]);
    gamesSignal.set([
      makeGame({ gameId: 'a', league: 'Thursday', date: day('2025-10-02'), totalScore: 150 }),
      makeGame({ gameId: 'b', league: 'Thursday', date: day('2026-09-03'), totalScore: 200 }),
      makeGame({ gameId: 'c', league: 'Over', date: day('2026-09-03'), totalScore: 200 }),
    ]);
    fixture.detectChanges();

    expect(component.leagueSummaries()['Thursday'].handicap?.handicap).toBe(18);
    expect(component.leagueSummaries()['Over'].handicap).toBeUndefined();
    expect((fixture.nativeElement as HTMLElement).querySelector('.numbers')?.textContent).toContain('+18');

    component.openLeague('Thursday');
    expect(component.detailHandicap()).toEqual({ value: 18, formula: '90% of (220 − 200)' });
    component.selectedSeason.set('old');
    expect(component.detailHandicap()).toBeUndefined();
  });

  it('calculates pattern and leave stats for the opened league only', () => {
    const games = [makeGame({ gameId: 'a', league: 'League A' }), makeGame({ gameId: 'b', league: 'League B' })];
    gamesSignal.set(games);
    const allLeaves = [{ pins: [7, 10], occurrences: 3, pickups: 1, pickupPercentage: 33.3 }];
    const statService = TestBed.inject(GameStatsService);
    const mostPlayed = vi.spyOn(statService, 'calculateMostPlayedPatternStats');
    vi.spyOn(statService, 'calculateAllLeaves').mockReturnValue(allLeaves);
    vi.spyOn(statService, 'calculateMostCommonLeaves').mockReturnValue(allLeaves);
    vi.spyOn(statService, 'calculateBestSpares').mockReturnValue([]);
    vi.spyOn(statService, 'calculateWorstSpares').mockReturnValue([]);

    component.openLeague('League A');
    component.detailHighlights();

    expect(mostPlayed).toHaveBeenCalledWith([games[0]]);
    expect(component.detailLeaves()).toEqual({ all: allLeaves, common: allLeaves, best: [], worst: [] });
  });

  describe('seasons', () => {
    const games = () => [
      makeGame({ gameId: 'old', league: 'Thursday', date: day('2025-10-02') }),
      makeGame({ gameId: 'new', league: 'Thursday', date: day('2026-09-10') }),
    ];

    it('opens a league on its running season and compares it with the season before', () => {
      leagueList.set([thursday]);
      gamesSignal.set(games());

      component.openLeague('Thursday');

      expect(component.selectedSeason()).toBe('new');
      expect(component.seasonOptions().map((option) => option.range.season.id)).toEqual(['new', 'old']);
      expect(component.detailGames().map((game) => game.gameId)).toEqual(['new']);
      expect(component.detailTitle()).toBe('Season 2026/27 vs 2025/26');
      expect(component.compareStats().totalGames).toBe(1);
    });

    it('shows all games compared with all games when "All" is picked', () => {
      leagueList.set([thursday]);
      gamesSignal.set(games());
      component.openLeague('Thursday');

      component.selectSeason('all');

      expect(component.detailGames()).toHaveLength(2);
      expect(component.detailTitle()).toBe('Overall Stats');
      expect(component.compareStats().totalGames).toBe(2);
    });

    it('shows the new season once saved, but stays where it was when cancelled', async () => {
      leagueList.set([thursday]);
      gamesSignal.set(games());
      component.openLeague('Thursday');
      component.selectSeason('old');
      const edit = vi.spyOn(component, 'editLeague').mockResolvedValue('cancel');

      await component.startNewSeason();
      expect(component.selectedSeason()).toBe('old');

      edit.mockResolvedValue('confirm');
      await component.startNewSeason();
      expect(component.selectedSeason()).toBe('new');
    });

    it('opens on all games while the running season has none yet', () => {
      leagueList.set([thursday]);
      gamesSignal.set([games()[0]]);

      component.openLeague('Thursday');

      expect(component.selectedSeason()).toBe('all');
    });
  });
});
