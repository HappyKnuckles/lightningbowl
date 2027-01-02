import { TestBed } from '@angular/core/testing';

import { GameDraftService } from './game-draft.service';

describe('GameDraftService', () => {
  let service: GameDraftService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(GameDraftService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('drafts saved before gameCount existed', () => {
    afterEach(() => service.clear());

    const storeOldDraft = (selectedMode: string, gameIndex: string) =>
      localStorage.setItem('bowling_game_draft', JSON.stringify({ timestamp: Date.now(), games: [], selectedMode, gameIndex, segments: [] }));

    it('keep their series length and open game', () => {
      storeOldDraft('3-Series', 'Game 2');

      expect(service.load()).toMatchObject({ gameCount: 3, gameIndex: 1 });
    });

    it('are a single game in single mode', () => {
      storeOldDraft('Single', 'Game 1');

      expect(service.load()).toMatchObject({ gameCount: 1, gameIndex: 0 });
    });
  });
});
