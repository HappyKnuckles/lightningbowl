import { TestBed } from '@angular/core/testing';

import { GameDraft } from 'src/app/core/models/game.model';
import { makeFrame, makeGame, makeThrow } from 'src/testing/fixtures';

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

  it('moves the games of a draft along when their league is renamed', () => {
    const game = makeGame({ league: 'Monday', frames: [makeFrame(1, [makeThrow(1, [7])])] });
    service.save({ games: [game, { ...game, league: 'Friday' }] } as Omit<GameDraft, 'timestamp'>);

    service.renameLeague('Monday', 'Tuesday');

    expect(service.load()?.games.map((saved) => saved.league)).toEqual(['Tuesday', 'Friday']);

    service.renameLeague('Tuesday', '');

    expect(service.load()?.games.map((saved) => [saved.league, saved.isPractice])).toEqual([
      ['', true],
      ['Friday', game.isPractice],
    ]);
    service.clear();
  });
});
