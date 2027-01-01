import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AlertController, AlertOptions } from '@ionic/angular';
import { vi } from 'vitest';

import { TOAST_MESSAGES } from 'src/app/core/constants/toast-messages.constants';
import { Game } from 'src/app/core/models/game.model';
import { League } from 'src/app/core/models/league.model';
import { ToastService } from 'src/app/core/services/toast/toast.service';
import { AppFacade } from 'src/app/core/stores/app.facade';
import { GamesStore } from 'src/app/core/stores/games.store';
import { LeaguesStore } from 'src/app/core/stores/leagues.store';
import { makeGame } from 'src/testing/fixtures';

import { LeagueDialogService } from './league-dialog.service';

describe('LeagueDialogService', () => {
  const day = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
  const league = (name: string, type: League['type'] = 'league'): League => ({ name, type, seasons: [], createdAt: 1 });
  const games = signal<Game[]>([]);
  const leagueList = signal<League[]>([]);
  const leaguesStore = {
    leagueList,
    leagues: () => leagueList().map((entry) => entry.name),
    getLeague: (name?: string) => leagueList().find((entry) => entry.name === name),
  };
  const appFacade = { deleteLeague: vi.fn(), mergeLeague: vi.fn() };
  const toast = { showToast: vi.fn() };
  const create = vi.fn();
  let service: LeagueDialogService;

  /** Answers the dialogs that follow, one result each. */
  const answer = (...results: { role: string; data?: { values: string } }[]) => {
    for (const result of results) create.mockResolvedValueOnce({ present: vi.fn(), onDidDismiss: () => Promise.resolve(result) });
  };
  const dialog = (index: number): AlertOptions => create.mock.calls[index][0];
  const roles = (index: number) => dialog(index).buttons!.map((button) => (typeof button === 'string' ? button : button.role));

  beforeEach(() => {
    vi.resetAllMocks();
    games.set([]);
    leagueList.set([league('Monday 24/25'), league('Monday 25/26'), league('Cup', 'tournament')]);
    TestBed.configureTestingModule({
      providers: [
        { provide: AlertController, useValue: { create } },
        { provide: AppFacade, useValue: appFacade },
        { provide: GamesStore, useValue: { games } },
        { provide: LeaguesStore, useValue: leaguesStore },
        { provide: ToastService, useValue: toast },
      ],
    });
    service = TestBed.inject(LeagueDialogService);
  });

  describe('deleteLeague', () => {
    it('only asks for confirmation when there are no games', async () => {
      answer({ role: 'destructive' });

      expect(await service.deleteLeague('Cup')).toEqual({ name: '' });

      expect(roles(0)).toEqual(['cancel', 'destructive']);
      expect(appFacade.deleteLeague).toHaveBeenCalledWith('Cup', '');
      expect(toast.showToast).toHaveBeenCalledWith(TOAST_MESSAGES.leagueDeleteSuccess, 'remove-outline');
    });

    it.each([
      ['practice', ''],
      ['keep', undefined],
    ])('deletes with the choice "%s" for the games', async (role, moveTo) => {
      games.set([makeGame({ league: 'Cup' })]);
      answer({ role });

      expect(await service.deleteLeague('Cup')).toEqual({ name: '' });

      expect(dialog(0).message).toContain('"Cup" has 1 game.');
      expect(appFacade.deleteLeague).toHaveBeenCalledWith('Cup', moveTo);
    });

    it('moves the games to the event picked', async () => {
      games.set([makeGame({ league: 'Cup' })]);
      answer({ role: 'move' }, { role: 'confirm', data: { values: 'Monday 25/26' } });

      expect(await service.deleteLeague('Cup')).toEqual({ name: 'Monday 25/26' });

      expect(dialog(1).inputs!.map((input) => input.value)).toEqual(['Monday 24/25', 'Monday 25/26']);
      expect(appFacade.deleteLeague).toHaveBeenCalledWith('Cup', 'Monday 25/26');
    });

    it('deletes nothing when one of the dialogs is cancelled', async () => {
      games.set([makeGame({ league: 'Cup' })]);
      answer({ role: 'backdrop' }, { role: 'move' }, { role: 'cancel', data: { values: 'Monday 25/26' } });

      expect(await service.deleteLeague('Cup')).toBeNull();
      expect(await service.deleteLeague('Cup')).toBeNull();
      expect(appFacade.deleteLeague).not.toHaveBeenCalled();
    });

    it('offers only what is possible', async () => {
      leagueList.set([league('Cup')]);
      games.set([makeGame({ league: 'Cup' }), makeGame({ league: 'Gone' })]);
      answer({ role: 'cancel' }, { role: 'cancel' });

      await service.deleteLeague('Cup');
      await service.deleteLeague('Gone');

      expect(roles(0)).toEqual(['practice', 'keep', 'cancel']);
      // deleted before with its games kept: keeping them again would do nothing
      expect(roles(1)).toEqual(['practice', 'move', 'cancel']);
    });

    it('says so when deleting fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      appFacade.deleteLeague.mockRejectedValue(new Error('quota'));
      answer({ role: 'destructive' });

      expect(await service.deleteLeague('Cup')).toBeNull();
      expect(toast.showToast).toHaveBeenCalledWith(TOAST_MESSAGES.leagueDeleteError, 'bug', true);
    });
  });

  describe('mergeLeague', () => {
    const source = league('Monday 24/25');
    const pick = { role: 'confirm', data: { values: 'Monday 25/26' } };

    it('merges into the league picked once the result is confirmed', async () => {
      games.set([
        makeGame({ gameId: 'a', league: 'Monday 24/25', date: day('2024-09-09') }),
        makeGame({ gameId: 'b', league: 'Monday 25/26', date: day('2025-09-08') }),
      ]);
      const merged = league('Monday 25/26');
      appFacade.mergeLeague.mockResolvedValue(merged);
      answer(pick, { role: 'destructive' });

      expect(await service.mergeLeague(source)).toBe(merged);

      // no tournaments, and not the league itself
      expect(dialog(0).inputs!.map((input) => input.value)).toEqual(['Monday 25/26']);
      expect(dialog(1).message).toContain('1 game of "Monday 24/25" will move to "Monday 25/26".');
      expect(dialog(1).message).toContain('Seasons afterwards: 2024/25, 2025/26.');
      expect(dialog(1).message).not.toContain('overlap');
      expect(appFacade.mergeLeague).toHaveBeenCalledWith('Monday 24/25', 'Monday 25/26');
    });

    it('warns when games change season because the dates overlap', async () => {
      games.set([
        makeGame({ gameId: 'a', league: 'Monday 24/25', date: day('2024-09-09') }),
        makeGame({ gameId: 'b', league: 'Monday 25/26', date: day('2024-10-07') }),
        makeGame({ gameId: 'c', league: 'Monday 24/25', date: day('2024-11-11') }),
      ]);
      answer(pick, { role: 'cancel' });

      expect(await service.mergeLeague(source)).toBeNull();

      expect(dialog(1).message).toContain('The dates overlap: 1 game will change season');
      expect(dialog(1).buttons).toContainEqual({ text: 'Merge anyway', role: 'destructive' });
      expect(appFacade.mergeLeague).not.toHaveBeenCalled();
    });
  });
});
