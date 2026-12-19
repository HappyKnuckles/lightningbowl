import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GameFilterService } from 'src/app/core/services/game-filter/game-filter.service';
import { GamesStore } from 'src/app/core/stores/games.store';
import { makeGame } from 'src/testing/fixtures';
import { GameFilterComponent } from './game-filter.component';

describe('GameFilterComponent', () => {
  let fixture: ComponentFixture<GameFilterComponent>;

  beforeEach(async () => {
    localStorage.removeItem('game-filter');
    const games = signal([
      makeGame({ gameId: 'game-1', date: Date.UTC(2026, 0, 2), league: 'Monday', patterns: ['Kegel'] }),
      makeGame({ gameId: 'game-2', date: Date.UTC(2026, 0, 1) }),
    ]);
    await TestBed.configureTestingModule({
      imports: [GameFilterComponent],
      providers: [{ provide: GamesStore, useValue: { games } }],
    }).compileComponents();

    fixture = TestBed.createComponent(GameFilterComponent);
    fixture.detectChanges();
  });

  const generic = () => fixture.debugElement.children[0].componentInstance;
  /** Visible text plus the select labels, which ion-select keeps in a property. */
  const text = () => {
    const element = fixture.nativeElement as HTMLElement;
    const selectLabels = [...element.querySelectorAll('ion-select')].map((select) => (select as HTMLIonSelectElement).label);
    return `${element.textContent} ${selectLabels.join(' ')}`;
  };

  it('renders the game filter rows from its configs', () => {
    for (const label of [
      'Score range',
      'Time Range',
      'Exclude practice games',
      'Only perfect games',
      'Only clean games',
      'League',
      'Balls',
      'Patterns',
    ]) {
      expect(text()).toContain(label);
    }
  });

  it('offers the leagues of the games, after All and None', () => {
    const leagues = generic()
      .fields()
      .find((field: { id: string }) => field.id === 'leagues');
    expect(leagues.options.map((option: { label: string }) => option.label)).toEqual(['All', 'None', 'Monday']);
  });

  it('edits the game filter service', () => {
    const service = TestBed.inject(GameFilterService);
    generic().updateFilter('isClean', true);
    generic().updateFilter('leagues', []);
    expect(service.filters().isClean).toBe(true);
    expect(service.filters().leagues).toEqual(['all']);
  });
});
