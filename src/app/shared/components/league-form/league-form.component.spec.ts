import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AlertController, ModalController } from '@ionic/angular';
import { vi } from 'vitest';

import { Game } from 'src/app/core/models/game.model';
import { League } from 'src/app/core/models/league.model';
import { LeagueDialogService } from 'src/app/core/services/league-dialog/league-dialog.service';
import { ToastService } from 'src/app/core/services/toast/toast.service';
import { AppFacade } from 'src/app/core/stores/app.facade';
import { GamesStore } from 'src/app/core/stores/games.store';
import { LeaguesStore } from 'src/app/core/stores/leagues.store';
import { startOfDay, toDateInput } from 'src/app/core/utils/league-utils/league.utils';
import { makeGame } from 'src/testing/fixtures';

import { LeagueFormComponent } from './league-form.component';

describe('LeagueFormComponent', () => {
  const day = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
  const games = signal<Game[]>([]);
  const leagueList = signal<League[]>([]);
  const leaguesStore = {
    leagueList,
    leagues: computed(() => leagueList().map((league) => league.name)),
    addLeague: vi.fn(),
  };
  const appFacade = { updateLeague: vi.fn() };
  const modalCtrl = { dismiss: vi.fn() };
  const toast = { showToast: vi.fn() };
  const alert = { present: vi.fn(), onDidDismiss: vi.fn() };
  const alertCtrl = { create: vi.fn() };
  const leagueDialog = { deleteLeague: vi.fn(), mergeLeague: vi.fn(), mergeTargets: vi.fn() };

  let fixture: ComponentFixture<LeagueFormComponent>;
  let component: LeagueFormComponent;

  const create = (league?: League, newSeason = false) => {
    fixture = TestBed.createComponent(LeagueFormComponent);
    component = fixture.componentInstance;
    component.league = league;
    component.newSeason = newSeason;
    fixture.detectChanges();
  };

  const input = (value: string) => new CustomEvent('ionInput', { detail: { value } });

  beforeEach(() => {
    vi.clearAllMocks();
    games.set([]);
    leagueList.set([{ name: 'Sunday', type: 'league', seasons: [], createdAt: 0 }]);
    leaguesStore.addLeague.mockResolvedValue(undefined);
    appFacade.updateLeague.mockResolvedValue(undefined);
    modalCtrl.dismiss.mockResolvedValue(true);
    alertCtrl.create.mockResolvedValue(alert);
    alert.onDidDismiss.mockResolvedValue({ role: 'destructive' });
    leagueDialog.mergeTargets.mockReturnValue(['Sunday']);
    TestBed.configureTestingModule({
      imports: [LeagueFormComponent],
      providers: [
        { provide: LeaguesStore, useValue: leaguesStore },
        { provide: GamesStore, useValue: { games } },
        { provide: AppFacade, useValue: appFacade },
        { provide: ModalController, useValue: modalCtrl },
        { provide: AlertController, useValue: alertCtrl },
        { provide: ToastService, useValue: toast },
        { provide: LeagueDialogService, useValue: leagueDialog },
      ],
    });
  });

  it('creates a league with a first season starting today', async () => {
    create();
    component.setName(input('  Thursday Night  '));

    await component.save();

    const saved: League = leaguesStore.addLeague.mock.calls[0][0];
    expect(saved).toMatchObject({ name: 'Thursday Night', type: 'league' });
    expect(saved.seasons).toHaveLength(1);
    expect(saved.seasons[0].start).toBe(startOfDay(Date.now()));
    expect(modalCtrl.dismiss).toHaveBeenCalledWith(saved, 'confirm');
  });

  it('starts with the name typed in the league picker', () => {
    fixture = TestBed.createComponent(LeagueFormComponent);
    component = fixture.componentInstance;
    component.suggestedName = ' Friday Doubles ';
    fixture.detectChanges();

    expect(component.name()).toBe('Friday Doubles');
  });

  it('needs a name that no other league has', async () => {
    create();
    expect(component.error()).toBe('Enter a name.');
    // a missing name only disables Save, the footer stays empty
    expect(component.footerError()).toBeNull();

    component.setName(input('sunday'));
    expect(component.error()).toBe('An event with this name already exists.');
    expect(component.footerError()).toBe('An event with this name already exists.');

    await component.save();
    expect(leaguesStore.addLeague).not.toHaveBeenCalled();
  });

  it("doesn't take a name that means something else in the app", () => {
    create();
    component.setName(input('practice'));
    expect(component.error()).toBe('An event can\'t be named "practice".');

    component.setName(input('New'));
    expect(component.error()).toBeNull();
  });

  it("doesn't take two seasons starting on the same day", () => {
    create();
    component.setName(input('Thursday'));
    component.startNewSeason();

    expect(component.error()).toBe("Two seasons can't start on the same day.");
  });

  it('saves a renamed tournament without seasons, moving its games through the facade', async () => {
    const league: League = { name: 'Cup', type: 'league', seasons: [{ id: 's', name: '2026', start: day('2026-05-01') }], createdAt: 7 };
    leagueList.set([league]);
    create(league);
    component.setName(input('City Cup'));
    component.setType(new CustomEvent('ionChange', { detail: { value: 'tournament' } }));

    await component.save();

    expect(appFacade.updateLeague).toHaveBeenCalledWith({ name: 'City Cup', type: 'tournament', seasons: [], createdAt: 7 }, 'Cup');
  });

  it('keeps the seasons when changing to a tournament is not confirmed', async () => {
    const league: League = { name: 'Cup', type: 'league', seasons: [{ id: 's', name: '2026', start: day('2026-05-01') }], createdAt: 7 };
    leagueList.set([league]);
    alert.onDidDismiss.mockResolvedValue({ role: 'cancel' });
    create(league);
    component.setType(new CustomEvent('ionChange', { detail: { value: 'tournament' } }));

    await component.save();

    expect(alertCtrl.create).toHaveBeenCalled();
    expect(appFacade.updateLeague).not.toHaveBeenCalled();
    expect(modalCtrl.dismiss).not.toHaveBeenCalled();
  });

  describe('handicap of a league with seasons', () => {
    const rule = { basis: 220, percentage: 90 };
    const thursday: League = {
      name: 'Thursday',
      type: 'league',
      createdAt: 1,
      seasons: [
        { id: 'a', name: '2024/25', start: day('2024-09-05') },
        { id: 'b', name: '2025/26', start: day('2025-09-04'), handicap: rule },
      ],
    };
    const saved = (): League => appFacade.updateLeague.mock.calls[0][0];

    beforeEach(() => leagueList.set([thursday]));

    it('starts a new season with the last rule and leaves the past ones alone', async () => {
      create(thursday, true);
      component.setHandicap('basis', input('200'));

      await component.save();

      expect(saved().handicap).toBeUndefined();
      expect(saved().seasons.map((season) => season.handicap)).toEqual([undefined, rule, { basis: 200, percentage: 90 }]);
    });

    it('edits the season picked and names it in errors', async () => {
      create(thursday);
      expect(component.handicap().enabled).toBe(true);
      component.setHandicapSeason(new CustomEvent('ionChange', { detail: { value: 'a' } }));
      expect(component.handicap().enabled).toBe(false);

      component.toggleHandicap(new CustomEvent('ionChange', { detail: { checked: true } }));
      component.setHandicap('percentage', input('120'));
      expect(component.error()).toBe('2024/25: Enter the handicap percentage, 1 to 100.');

      component.setHandicap('percentage', input('70'));
      await component.save();
      expect(saved().seasons.map((season) => season.handicap)).toEqual([{ basis: 220, percentage: 70 }, rule]);
    });

    it('goes on with the last rule without seasons, as a league or a tournament', async () => {
      create(thursday);
      component.removeSeason('a');
      component.removeSeason('b');
      await component.save();
      expect(saved()).toEqual({ name: 'Thursday', type: 'league', createdAt: 1, seasons: [], handicap: rule });

      appFacade.updateLeague.mockClear();
      create(thursday);
      component.setType(new CustomEvent('ionChange', { detail: { value: 'tournament' } }));
      await component.save();
      expect(saved()).toEqual({ name: 'Thursday', type: 'tournament', createdAt: 1, seasons: [], handicap: rule });
    });
  });

  describe('merging and deleting', () => {
    const thursday: League = { name: 'Thursday', type: 'league', seasons: [], createdAt: 1 };
    const mergeButton = () => (fixture.nativeElement as HTMLElement).querySelector('.merge');

    it('closes with the merged league, and waits for changes to be saved first', async () => {
      const merged: League = { name: 'Sunday', type: 'league', seasons: [], createdAt: 0 };
      leagueDialog.mergeLeague.mockResolvedValue(merged);
      create(thursday);
      expect(mergeButton()).not.toBeNull();

      component.setNote(input('Lanes 1-8'));
      await component.merge();
      expect(leagueDialog.mergeLeague).not.toHaveBeenCalled();

      component.setNote(input(''));
      await component.merge();
      expect(leagueDialog.mergeLeague).toHaveBeenCalledWith(thursday);
      expect(modalCtrl.dismiss).toHaveBeenCalledWith(merged, 'confirm');
    });

    it("doesn't offer merging for tournaments, new events or without another league", () => {
      create({ ...thursday, type: 'tournament' });
      expect(mergeButton()).toBeNull();
      create();
      expect(mergeButton()).toBeNull();
      leagueDialog.mergeTargets.mockReturnValue([]);
      create(thursday);
      expect(mergeButton()).toBeNull();
    });

    it('closes once the league is deleted, with the one its games are in now', async () => {
      create(thursday);
      leagueDialog.deleteLeague.mockResolvedValueOnce(null);
      await component.delete();
      expect(modalCtrl.dismiss).not.toHaveBeenCalled();

      leagueDialog.deleteLeague.mockResolvedValueOnce({ name: 'Sunday' });
      await component.delete();
      expect(modalCtrl.dismiss).toHaveBeenCalledWith({ name: 'Sunday' }, 'delete');
    });
  });

  it('marks a league carried over from the old design as set up once it is saved', async () => {
    const league: League = { name: 'Monday', type: 'league', seasons: [], createdAt: 7, needsReview: true };
    leagueList.set([league]);
    create(league);

    await component.save();

    expect(appFacade.updateLeague).toHaveBeenCalledWith({ name: 'Monday', type: 'league', seasons: [], createdAt: 7 }, 'Monday');
  });

  it('starts the first season of a league with games and keeps those games in a season of their own', () => {
    const league: League = { name: 'Thursday', type: 'league', seasons: [], createdAt: 0 };
    games.set([
      makeGame({ gameId: 'a', league: 'Thursday', date: day('2025-09-04') + 72000000 }),
      makeGame({ gameId: 'b', league: 'Thursday', date: day('2025-10-02') + 72000000 }),
      makeGame({ gameId: 'c', league: 'Sunday', date: day('2025-10-05') }),
    ]);
    create(league, true);

    const [current, previous] = component.seasons();
    expect(previous).toMatchObject({ name: '2025/26', start: '2025-09-04' });
    expect(current.start).toBe(toDateInput(Date.now()));
    expect(component.seasonGameCounts()[previous.id]).toBe(2);
    expect(component.seasonGameCounts()[current.id]).toBe(0);
  });

  it('edits season names and dates', async () => {
    const league: League = { name: 'Thursday', type: 'league', seasons: [{ id: 's', name: '2026/27', start: day('2026-09-03') }], createdAt: 0 };
    leagueList.set([league]);
    create(league);

    component.setSeason('s', 'name', input('Fall'));
    component.setSeason('s', 'start', input('2026-09-10'));
    await component.save();

    expect(appFacade.updateLeague.mock.calls[0][0].seasons).toEqual([{ id: 's', name: 'Fall', start: day('2026-09-10') }]);
  });

  it('saves the end of a season once it fits, and counts the games after it', async () => {
    const league: League = {
      name: 'Thursday',
      type: 'league',
      seasons: [
        { id: 'a', name: '2024/25', start: day('2024-09-05') },
        { id: 'b', name: '2025/26', start: day('2025-09-04') },
      ],
      createdAt: 1,
    };
    leagueList.set([league]);
    games.set([
      makeGame({ gameId: 'last', league: 'Thursday', date: day('2025-04-30') + 72000000 }),
      makeGame({ gameId: 'summer', league: 'Thursday', date: day('2025-07-01') }),
    ]);
    create(league);
    expect(component.gamesWithoutSeason()).toBe(0);

    component.setSeason('a', 'end', input('2025-09-04'));
    expect(component.error()).toBe('"2024/25" must end before "2025/26" starts.');
    component.setSeason('a', 'end', input('2024-09-04'));
    expect(component.error()).toBe('"2024/25" can\'t end before it starts.');
    component.setSeason('a', 'end', input('2025-04-30'));
    expect(component.error()).toBeNull();
    expect(component.seasonGameCounts()['a']).toBe(1);
    expect(component.gamesWithoutSeason()).toBe(1);

    await component.save();
    const saved: League = appFacade.updateLeague.mock.calls[0][0];
    expect(saved.seasons.map((season) => season.end)).toEqual([day('2025-04-30'), undefined]);
  });

  it('saves handicap, sanctioned, finished and note', async () => {
    const league: League = { name: 'Thursday', type: 'league', seasons: [], createdAt: 5 };
    leagueList.set([league]);
    create(league);
    const toggle = (checked: boolean) => new CustomEvent('ionChange', { detail: { checked } });

    component.toggleHandicap(toggle(true));
    component.setHandicap('basis', input('210'));
    component.setHandicap('percentage', input('80'));
    component.setHandicap('startingAverage', input('175,5'));
    component.setToggle('sanctioned', toggle(true));
    component.setToggle('finished', toggle(true));
    component.setNote(input(' Lanes 1-8 '));
    await component.save();

    expect(appFacade.updateLeague.mock.calls[0][0]).toEqual({
      name: 'Thursday',
      type: 'league',
      seasons: [],
      createdAt: 5,
      finished: true,
      sanctioned: true,
      note: 'Lanes 1-8',
      handicap: { basis: 210, percentage: 80, startingAverage: 175.5 },
    });
  });

  it('needs a basis and a percentage up to 100 for a handicap', () => {
    create();
    component.setName(input('Thursday'));
    component.toggleHandicap(new CustomEvent('ionChange', { detail: { checked: true } }));

    component.setHandicap('percentage', input('120'));
    expect(component.error()).toBe('Enter the handicap percentage, 1 to 100.');

    component.setHandicap('percentage', input('90'));
    component.setHandicap('basis', input(''));
    expect(component.error()).toBe('Enter the handicap basis, e.g. 220.');
  });
});
