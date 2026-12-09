import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NavController } from '@ionic/angular';
import { vi } from 'vitest';

import { GameDraft } from 'src/app/core/models/game.model';
import { GameDraftService } from 'src/app/core/services/game-draft/game-draft.service';
import { GameStatsService } from 'src/app/core/services/game-stats/game-stats.service';
import { ScoreSheetService } from 'src/app/core/services/score-sheet/score-sheet.service';
import { GamesStore } from 'src/app/core/stores/games.store';
import { makeGame, makeStats } from 'src/testing/fixtures';

import { HomePage } from './home.page';

describe('HomePage', () => {
  let component: HomePage;
  let fixture: ComponentFixture<HomePage>;
  const games = signal([makeGame({ gameId: 'a', totalScore: 180, league: 'Monday', patterns: ['Chameleon'] })]);
  const draft = signal<GameDraft | null>(null);
  const navCtrl = { navigateRoot: vi.fn() };
  const scoreSheet = { open: vi.fn() };

  beforeEach(async () => {
    scoreSheet.open.mockClear();
    draft.set(null);

    await TestBed.configureTestingModule({
      imports: [HomePage],
      providers: [
        { provide: GamesStore, useValue: { games } },
        { provide: GameDraftService, useValue: { draft } },
        { provide: GameStatsService, useValue: { overallStats: signal(makeStats({ averageScore: 170, strikePercentage: 41, highGame: 236 })) } },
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

  it('starts league night with the last league and pattern', () => {
    component.startLeagueNight();

    expect(scoreSheet.open).toHaveBeenCalledWith({ mode: 'Single', league: 'Monday', patterns: ['Chameleon'] });
    expect(component.leagueNightDetail()).toBe('Monday · Chameleon · 1 game');
  });

  it('compares recent form with the overall average', () => {
    expect(component.form()?.average).toBe(180);
    expect(component.form()?.difference).toBe(10);
  });
});
