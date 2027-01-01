import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FilterDraft, GameFilter } from 'src/app/core/models/filter.model';
import { League } from 'src/app/core/models/league.model';
import { GameFilterService } from 'src/app/core/services/game-filter/game-filter.service';
import { LeaguesStore } from 'src/app/core/stores/leagues.store';
import { GameFilterSeasonComponent } from './game-filter-season.component';

describe('GameFilterSeasonComponent', () => {
  const day = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
  const thursday: League = {
    name: 'Thursday',
    type: 'league',
    createdAt: 0,
    seasons: [
      { id: 'a', name: '2025/26', start: day('2025-09-04') },
      { id: 'b', name: '2026/27', start: day('2026-09-03') },
    ],
  };

  function create(leagues: League[]) {
    const draft = signal({} as GameFilter);
    TestBed.configureTestingModule({
      imports: [GameFilterSeasonComponent],
      providers: [
        { provide: FilterDraft, useValue: { draft } },
        { provide: LeaguesStore, useValue: { leagueList: signal(leagues) } },
      ],
    });
    const service = TestBed.inject(GameFilterService);
    draft.set({ ...service.defaultFilters, minScore: 150 });
    const fixture = TestBed.createComponent(GameFilterSeasonComponent);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, draft, service };
  }

  it('sets the league and dates of the picked season in the draft, and shows it as selected', () => {
    const { component, draft, service } = create([thursday]);
    expect(component.options().map((option) => option.label)).toEqual(['Thursday · 2026/27', 'Thursday · 2025/26']);
    expect(component.selected()).toBe('');

    const { key } = component.options()[1];
    component.select(key);

    expect(draft()).toMatchObject({ ...service.leagueFilter('Thursday', undefined, day('2026-09-03')), minScore: 150 });
    expect(component.selected()).toBe(key);
    // only the draft: the modal applies it on Confirm
    expect(service.filters().leagues).toEqual(service.defaultFilters.leagues);
  });

  it('filters a season with an end through its last day', () => {
    const end = day('2026-04-30');
    const { component, draft, service } = create([{ ...thursday, seasons: [{ ...thursday.seasons[0], end }, thursday.seasons[1]] }]);

    component.select(component.options()[1].key);

    expect(draft()).toMatchObject(service.leagueFilter('Thursday', undefined, day('2026-05-01')));
  });

  it('goes back to every league and date with "Any"', () => {
    const { component, draft, service } = create([thursday]);
    component.select(component.options()[0].key);

    component.select('');

    expect(draft()).toEqual({ ...service.defaultFilters, minScore: 150 });
    expect(component.selected()).toBe('');
  });

  it('shows nothing while no league has seasons', () => {
    const { fixture } = create([{ ...thursday, seasons: [] }]);
    expect((fixture.nativeElement as HTMLElement).querySelector('ion-select')).toBeNull();
  });
});
