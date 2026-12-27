import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BallService } from 'src/app/core/services/ball/ball.service';
import { BALL_FILTER_CONFIGS } from './ball-filter.config';

describe('BALL_FILTER_CONFIGS', () => {
  it('offers the coverstock types the API knows, also once they arrive later', () => {
    const coverstockTypes = signal<string[]>([]);
    TestBed.configureTestingModule({ providers: [{ provide: BallService, useValue: { coverstockTypes } }] });
    const input = BALL_FILTER_CONFIGS.find((config) => config.type !== 'range' && config.key === 'coverstockTypes')?.input;
    if (input?.kind !== 'select' || typeof input.options !== 'function') throw new Error('expected a select with loaded options');
    const loadOptions = input.options;
    const options = TestBed.runInInjectionContext(() => loadOptions());
    expect(options()).toEqual([]);

    coverstockTypes.set(['Brand New Type']);

    expect(options()).toEqual([{ label: 'Brand New Type', value: 'Brand New Type' }]);
  });
});
