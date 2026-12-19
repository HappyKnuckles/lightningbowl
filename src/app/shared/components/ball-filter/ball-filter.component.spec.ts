import { TestBed } from '@angular/core/testing';
import { BallFilterComponent } from './ball-filter.component';

describe('BallFilterComponent', () => {
  it('renders the ball filter rows from its configs', () => {
    localStorage.removeItem('ball-filter');
    const fixture = TestBed.createComponent(BallFilterComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const selectLabels = [...element.querySelectorAll('ion-select')].map((select) => (select as HTMLIonSelectElement).label);
    const text = `${element.textContent} ${selectLabels.join(' ')}`;
    for (const label of [
      'Brands',
      'Coverstocks',
      'Coverstock types',
      'Cores',
      'Core type',
      'Market',
      'Weight',
      'RG range',
      'Diff range',
      'Only arsenal',
      'Exclude discontinued',
    ]) {
      expect(text).toContain(label);
    }
    expect(element.querySelector('#select-brands')).not.toBeNull();
  });
});
