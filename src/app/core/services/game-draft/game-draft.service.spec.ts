import { TestBed } from '@angular/core/testing';

import { makeFrame, makeFrames, makeGame, makeThrow } from 'src/testing/fixtures';

import { GameDraftService } from './game-draft.service';

describe('GameDraftService', () => {
  let service: GameDraftService;

  beforeEach(() => {
    localStorage.removeItem('bowling_game_draft');
    TestBed.configureTestingModule({});
    service = TestBed.inject(GameDraftService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('keeps the draft signal in step with saves and clears', () => {
    expect(service.draft()).toBeNull();

    service.save({
      games: [makeGame({ frames: [makeFrame(0, [makeThrow(0, [])]), ...makeFrames().slice(1)] })],
      pinModeState: [],
      totalScores: [10],
      maxScores: [300],
      isPinInputMode: true,
      selectedMode: 'Single',
      gameIndex: 'Game 1',
      segments: ['Game 1'],
    });
    expect(service.draft()?.totalScores).toEqual([10]);

    service.clear();
    expect(service.draft()).toBeNull();
  });
});
