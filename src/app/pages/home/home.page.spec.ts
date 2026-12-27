import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NavController } from '@ionic/angular';
import { vi } from 'vitest';

import { GameDraft } from 'src/app/core/models/game.model';
import { LeaveStats } from 'src/app/core/models/stats.model';
import { CloudSyncService } from 'src/app/core/services/cloud-sync/cloud-sync.service';
import { GameDraftService } from 'src/app/core/services/game-draft/game-draft.service';
import { HiddenLeagueSelectionService } from 'src/app/core/services/hidden-league/hidden-league.service';
import { GameStatsService } from 'src/app/core/services/game-stats/game-stats.service';
import { ScoreSheetService } from 'src/app/core/services/score-sheet/score-sheet.service';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { GamesStore } from 'src/app/core/stores/games.store';
import { LeaguesStore } from 'src/app/core/stores/leagues.store';
import { SettingsStore } from 'src/app/core/stores/settings.store';
import { makeGame, makeStats } from 'src/testing/fixtures';

import { HomePage } from './home.page';

describe('HomePage', () => {
  let component: HomePage;
  let fixture: ComponentFixture<HomePage>;
  const baseGames = [makeGame({ gameId: 'a', date: Date.now(), totalScore: 180, league: 'Monday', patterns: ['Chameleon'], isPinMode: true })];
  const games = signal(baseGames);
  const draft = signal<GameDraft | null>(null);
  const navCtrl = { navigateRoot: vi.fn(), navigateForward: vi.fn() };
  const scoreSheet = { open: vi.fn() };
  const leaves = signal<LeaveStats[]>([]);
  const averageGoal = signal<number | undefined>(undefined);
  const leagues = signal<string[]>([]);
  const syncSettings = signal<{ lastSyncDate?: number }>({});
  const syncConfigured = signal(false);

  beforeEach(async () => {
    scoreSheet.open.mockClear();
    navCtrl.navigateRoot.mockClear();
    games.set(baseGames);
    draft.set(null);
    leaves.set([]);
    averageGoal.set(undefined);
    leagues.set([]);
    syncConfigured.set(false);

    await TestBed.configureTestingModule({
      imports: [HomePage],
      providers: [
        { provide: GamesStore, useValue: { games } },
        { provide: GameDraftService, useValue: { draft } },
        {
          provide: GameStatsService,
          useValue: {
            overallStats: signal(makeStats({ averageScore: 170, strikePercentage: 41, highGame: 236 })),
            calculateAllLeaves: (pinGames: unknown[]) => (pinGames.length > 0 ? leaves() : []),
            // Strikes go up with the number of games, so a session and its baseline differ.
            calculateBowlingStats: (some: unknown[]) => makeStats({ strikePercentage: 40 + some.length, sparePercentage: 60 }),
          },
        },
        { provide: SettingsStore, useValue: { averageGoal, saveAverageGoal: vi.fn() } },
        { provide: LeaguesStore, useValue: { leagues } },
        { provide: BallsStore, useValue: { arsenal: signal([]) } },
        {
          provide: CloudSyncService,
          useValue: { isConfigured: syncConfigured, syncStatus: signal({ syncInProgress: false }), settings: syncSettings },
        },
        { provide: NavController, useValue: navCtrl },
        { provide: ScoreSheetService, useValue: scoreSheet },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(HomePage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('shows no Continue card without a draft', () => {
    expect(component.draft()).toBeUndefined();
    expect(fixture.nativeElement.querySelector('.draft-card')).toBeNull();
  });

  it('offers to continue an unfinished game', () => {
    draft.set({
      timestamp: 0,
      games: [makeGame()],
      pinModeState: [],
      totalScores: [0],
      maxScores: [300],
      isPinInputMode: true,
      selectedMode: 'Single',
      gameIndex: 'Game 1',
      segments: ['Game 1'],
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.draft-card')?.textContent).toContain('Single game');

    component.continueDraft();
    expect(scoreSheet.open).toHaveBeenCalledWith({ resume: true });
  });

  it('opens New Game in the mode picked', () => {
    component.start('4-Series');

    expect(scoreSheet.open).toHaveBeenCalledWith({ mode: '4-Series' });
  });

  it('starts a league night like the last one in that league', () => {
    component.startLeague('Monday');

    expect(scoreSheet.open).toHaveBeenCalledWith({ mode: 'Single', league: 'Monday', patterns: ['Chameleon'] });
    expect(component.leagues()[0].detail).toBe('avg 180.0 · last 180 · Chameleon');
    expect(component.leagues()[0].startLabel).toBe('1 game');
  });

  it('measures the form against the goal, once one is set', () => {
    expect(component.goal()).toBeUndefined();

    averageGoal.set(200);

    expect(component.goal()).toEqual({ goal: 200, toGo: 20, reached: false, progress: 90 });
  });

  it('picks the spare to work on from the newest pin games and links to the pin stats', () => {
    expect(component.spare()).toBeUndefined();

    leaves.set([
      { pins: [7], occurrences: 6, pickups: 6, pickupPercentage: 100 },
      { pins: [10], occurrences: 10, pickups: 4, pickupPercentage: 40 },
    ]);
    fixture.detectChanges();

    expect(component.spare()).toEqual(
      expect.objectContaining({ pins: [10], name: '10 pin', percentage: 40, pickups: 4, occurrences: 10, games: 1, before: undefined }),
    );
    expect(fixture.nativeElement.querySelector('.spare')?.textContent).toContain('10 pin');

    component.openStats('Pins');
    expect(navCtrl.navigateRoot).toHaveBeenCalledWith('/tabs/stats', { queryParams: { segment: 'Pins' } });
  });

  it("recaps the last session against the league's other games", () => {
    games.set([
      makeGame({ gameId: 'old', date: Date.now() - 7 * 86_400_000, totalScore: 170, league: 'Monday', isPractice: false }),
      makeGame({ gameId: 'g1', date: Date.now() - 2, totalScore: 200, league: 'Monday', isPractice: false, patterns: ['Shark'] }),
      makeGame({ gameId: 'g2', date: Date.now() - 1, totalScore: 220, league: 'Monday', isPractice: false, balls: [{ name: 'Phaze' }] }),
    ]);

    const recap = component.recap();

    expect(recap?.title).toBe('Monday');
    expect(recap?.total).toBe(420);
    expect(recap?.games.map((game) => game.best)).toEqual([false, true]);
    expect(recap?.usual).toBe('Compared with your league average of 170.0');
    expect(recap?.numbers).toEqual([
      { label: 'Average', value: '210.0', diffText: '40.0', up: true },
      { label: 'Strikes', value: '42%', diffText: '1', up: true },
      { label: 'Spares', value: '60%', diffText: undefined, up: false },
    ]);
    expect(recap?.balls).toEqual(['Phaze']);
    expect(recap?.patterns).toEqual(['Shark']);
    expect(component.earlierSessions().map((session) => session.average)).toEqual([170]);
  });

  it('compares the form games with everything', () => {
    expect(component.formNumbers()).toEqual([
      { label: 'Strikes', value: '41%', diffText: undefined, up: false },
      { label: 'Spares', value: '60%', diffText: '60', up: true },
      { label: 'Best', value: '180', diffText: undefined, up: false },
    ]);
  });

  it('leaves out leagues switched off on the Leagues page', () => {
    TestBed.inject(HiddenLeagueSelectionService).selectionStateValue = { Monday: false };

    expect(component.leagues()).toEqual([]);
  });

  it('offers setup steps to a new bowler until they are done', () => {
    expect(component.setup()?.done).toBe(1);

    leagues.set(['Monday']);

    expect(component.setup()?.steps.find((step) => step.id === 'league')?.done).toBe(true);
  });

  it('shows the last backup only with cloud sync set up', () => {
    syncSettings.set({ lastSyncDate: Date.now() - 5 * 60_000 });
    expect(component.syncLine()).toBeUndefined();

    syncConfigured.set(true);

    expect(component.syncLine()?.text).toBe('Backed up 5 min ago');
  });

  it('compares recent form with the overall average', () => {
    expect(component.form()?.average).toBe(180);
    expect(component.form()?.difference).toBe(10);
  });
});
