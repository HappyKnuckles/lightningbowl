import { ComponentFixture, TestBed } from '@angular/core/testing';

import { LeagueSelectorComponent } from './league-selector.component';
import { LeaguesStore } from 'src/app/core/stores/leagues.store';
import { AppFacade } from 'src/app/core/stores/app.facade';
import { vi } from 'vitest';

const mockLeaguesStore = {
  leagues: vi.fn().mockReturnValue([]),
  addLeague: vi.fn().mockReturnValue(Promise.resolve()),
};

const mockAppFacade = {
  editLeague: vi.fn().mockReturnValue(Promise.resolve()),
};

describe('LeagueSelectorComponent', () => {
  let component: LeagueSelectorComponent;
  let fixture: ComponentFixture<LeagueSelectorComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LeagueSelectorComponent],
      providers: [
        { provide: LeaguesStore, useValue: mockLeaguesStore },
        { provide: AppFacade, useValue: mockAppFacade },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LeagueSelectorComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('isAddPage', false);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('without a league', () => {
    beforeEach(() => {
      fixture.componentRef.setInput('isAddPage', true);
      fixture.componentRef.setInput('isPractice', true);
      component.selectedLeague.set('Monday Night');
    });

    it('clears the league before it reports a regular game', () => {
      const order: string[] = [];
      component.leagueChanged.subscribe((league) => order.push(`league:${league}`));
      component.practiceChanged.subscribe((practice) => order.push(`practice:${practice}`));

      component.onNoLeagueTap(false);

      expect(order).toEqual(['league:', 'practice:false']);
      expect(component.isPickerOpen()).toBe(false);
    });
  });
});
