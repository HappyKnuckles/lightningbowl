import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/lazy';
import { FilterConfig, FilterSource } from 'src/app/core/models/filter.model';
import { vi } from 'vitest';
import { GenericFilterComponent } from './generic-filter.component';

interface TestFilter {
  onlyClean: boolean;
  leagues: string[];
  minScore: number;
  maxScore: number;
}

@Component({ selector: 'app-test-field', template: '<p class="custom-field">custom</p>' })
class TestFieldComponent {}

const defaults: TestFilter = { onlyClean: false, leagues: ['all'], minScore: 0, maxScore: 300 };

const CONFIGS: FilterConfig<TestFilter>[] = [
  { key: 'onlyClean', label: 'Only Clean', inputLabel: 'Only clean games', type: 'boolean', input: { kind: 'toggle' } },
  {
    key: 'leagues',
    label: 'Leagues',
    type: 'array',
    input: {
      kind: 'select',
      multiple: true,
      emptyValue: ['all'],
      options: [
        { label: 'All', value: 'all' },
        { label: 'A', value: 'A' },
      ],
    },
  },
  { label: 'Score', type: 'range', rangeKeys: { min: 'minScore', max: 'maxScore' }, input: { kind: 'range', inputmode: 'numeric' } },
  { key: 'leagues', label: 'Custom', type: 'array', chip: false, input: { kind: 'component', component: TestFieldComponent } },
];

describe('GenericFilterComponent', () => {
  let fixture: ComponentFixture<GenericFilterComponent<TestFilter>>;
  let component: GenericFilterComponent<TestFilter>;
  let source: FilterSource<TestFilter>;
  const modalCtrl = { dismiss: vi.fn().mockResolvedValue(true) };

  beforeEach(() => {
    vi.useFakeTimers();
    source = {
      filters: signal({ ...defaults }),
      defaultFilters: defaults,
      activeFilterCount: signal(1),
      itemLabel: 'Games',
      countMatches: vi.fn(() => Promise.resolve(7)),
      saveFilters: vi.fn(),
      trackApplied: vi.fn(),
    };
    TestBed.overrideComponent(GenericFilterComponent, { set: { providers: [{ provide: ModalController, useValue: modalCtrl }] } });
    fixture = TestBed.createComponent(GenericFilterComponent<TestFilter>);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('configs', CONFIGS);
    fixture.componentRef.setInput('source', source);
    fixture.detectChanges();
  });

  afterEach(() => vi.useRealTimers());

  it('renders a row per config input, in order', () => {
    expect(component.fields().map((field) => field.kind)).toEqual(['toggle', 'select', 'range', 'component']);
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Only clean games');
    expect(element.querySelectorAll('ion-input')).toHaveLength(2);
    expect(element.querySelector('.custom-field')).not.toBeNull();
  });

  it('sums up a typeahead row: "All" for no restriction, "None" for the none value', () => {
    const leagueRow = (leagues: string[]) => {
      source.filters.set({ ...defaults, leagues });
      const field = component.fields()[0];
      return field.kind === 'typeahead' ? field.summary : undefined;
    };
    const items = signal([{ name: 'A', value: 'A' }]);
    const config = { title: 'Leagues', identifierKey: 'value', valueKey: 'value', displayFields: [], searchKeys: [], searchMode: 'local' } as never;
    fixture.componentRef.setInput('configs', [
      {
        key: 'leagues',
        label: 'Leagues',
        type: 'array',
        input: { kind: 'typeahead', items: () => items, config: () => config, emptyValue: ['all'] },
      },
    ] satisfies FilterConfig<TestFilter>[]);

    expect(leagueRow(['all'])).toBe('All');
    expect(leagueRow(['', 'A'])).toBe('None, A');

    component.updateFilter('leagues', []);
    expect(component.draft().leagues).toEqual(['all']);
  });

  it('writes edits to the draft, replacing an empty selection, and leaves the source alone', () => {
    component.updateFilter('onlyClean', true);
    component.updateFilter('leagues', []);
    expect(component.draft()).toEqual({ ...defaults, onlyClean: true });
    expect(source.filters()).toEqual(defaults);
  });

  it('reads numbers with a comma, and a cleared one as its default', () => {
    component.updateNumericFilter('minScore', '150,5');
    expect(component.draft().minScore).toBe(150.5);
    component.updateNumericFilter('minScore', '');
    expect(component.draft().minScore).toBe(0);
    component.updateNumericFilter('minScore', 'abc');
    expect(component.draft().minScore).toBe(0);
  });

  it('resets the draft to the defaults', () => {
    component.updateFilter('onlyClean', true);
    component.reset();
    expect(component.draft()).toEqual(defaults);
  });

  it('shows the match count on the confirm button', async () => {
    expect(component.confirmLabel()).toBe('Confirm');
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(component.confirmLabel()).toBe('Confirm (7 Games)');
  });

  it('counts the draft, also with a count that is known right away', async () => {
    vi.mocked(source.countMatches).mockImplementation((filters) => (filters.onlyClean ? 1 : 3));
    component.updateFilter('onlyClean', true);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(300);
    expect(component.confirmLabel()).toBe('Confirm (1 Games)');
  });

  it('drops the draft on cancel', async () => {
    component.updateFilter('onlyClean', true);
    await component.cancel();
    expect(source.filters()).toEqual(defaults);
    expect(source.saveFilters).not.toHaveBeenCalled();
    expect(modalCtrl.dismiss).toHaveBeenCalledWith(null, 'cancel');
  });

  it('applies, saves and tracks the draft on confirm', async () => {
    component.updateFilter('onlyClean', true);
    await component.confirm();
    expect(source.filters()).toEqual({ ...defaults, onlyClean: true });
    expect(source.saveFilters).toHaveBeenCalled();
    expect(source.trackApplied).toHaveBeenCalledWith(source.filters(), 1);
    expect(modalCtrl.dismiss).toHaveBeenCalledWith('confirm');
  });

  it('keeps unchanged filters as they are on confirm, so pages do not reload', async () => {
    const applied = source.filters();
    await component.confirm();
    expect(source.filters()).toBe(applied);
  });
});
