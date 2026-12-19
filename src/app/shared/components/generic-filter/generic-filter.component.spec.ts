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
      resetFilters: vi.fn(),
      restoreSavedFilters: vi.fn(),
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

  it('writes edits to the source, replacing an empty selection', () => {
    component.updateFilter('onlyClean', true);
    component.updateFilter('leagues', []);
    expect(source.filters()).toEqual({ ...defaults, onlyClean: true });
  });

  it('reads numbers with a comma, and a cleared one as its default', () => {
    component.updateNumericFilter('minScore', '150,5');
    expect(source.filters().minScore).toBe(150.5);
    component.updateNumericFilter('minScore', '');
    expect(source.filters().minScore).toBe(0);
    component.updateNumericFilter('minScore', 'abc');
    expect(source.filters().minScore).toBe(0);
  });

  it('shows the match count on the confirm button', async () => {
    expect(component.confirmLabel()).toBe('Confirm');
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(300);
    expect(component.confirmLabel()).toBe('Confirm (7 Games)');
  });

  it('follows a live count right away', () => {
    fixture.componentRef.setInput('source', { ...source, liveMatchCount: signal(3) });
    expect(component.confirmLabel()).toBe('Confirm (3 Games)');
  });

  it('restores on cancel, saves and tracks on confirm', async () => {
    await component.cancel();
    expect(source.restoreSavedFilters).toHaveBeenCalled();
    await component.confirm();
    expect(source.saveFilters).toHaveBeenCalled();
    expect(source.trackApplied).toHaveBeenCalledWith(source.filters(), 1);
    expect(modalCtrl.dismiss).toHaveBeenCalledWith('confirm');
  });
});
