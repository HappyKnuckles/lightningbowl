import { TestBed } from '@angular/core/testing';
import { HiddenLeagueSelectionService } from './hidden-league.service';

describe('HiddenLeagueService', () => {
  let service: HiddenLeagueSelectionService;

  beforeEach(() => {
    localStorage.removeItem('leagueSelection');
    TestBed.configureTestingModule({});
    service = TestBed.inject(HiddenLeagueSelectionService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('keeps a renamed league hidden, and a shown one shown under a name hidden before', () => {
    service.setAvailableLeagues(['Monday', 'Friday']);
    service.updateSelection('Monday', false);
    service.updateSelection('Old', false);

    service.renameLeague('Monday', 'Tuesday');
    service.renameLeague('Friday', 'Old');

    expect(service.selectionState()).toEqual({ Tuesday: false, Old: true });
    expect(JSON.parse(localStorage.getItem('leagueSelection')!)).toEqual({ Tuesday: false, Old: true });
    localStorage.removeItem('leagueSelection');
  });

  it('forgets a removed league and leaves the others as they were', () => {
    service.setAvailableLeagues(['Monday', 'Friday']);
    service.updateSelection('Monday', false);

    service.removeLeague('Monday');

    expect(service.selectionState()).toEqual({ Friday: true });
    expect(JSON.parse(localStorage.getItem('leagueSelection')!)).toEqual({ Friday: true });
    localStorage.removeItem('leagueSelection');
  });
});
