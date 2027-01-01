import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AlertController, IonModal } from '@ionic/angular';
import { BallsStore } from 'src/app/core/stores/balls.store';
import { PatternsStore } from 'src/app/core/stores/patterns.store';
import { SettingsStore } from 'src/app/core/stores/settings.store';
import { GameComponent } from './game.component';
import { makeBall, makeFrame, makeFrames, makeGame, makeThrow } from 'src/testing/fixtures';
import { vi } from 'vitest';

const mockSettingsStore = {
  pinInputMode: vi.fn().mockReturnValue(true),
  ballTracking: vi.fn().mockReturnValue('game'),
};

const mockPatternsStore = {
  myPatterns: vi.fn().mockReturnValue([]),
  rememberPatterns: vi.fn().mockResolvedValue(undefined),
};

const mockBallsStore = {
  allBalls: vi.fn().mockReturnValue([]),
  arsenal: vi.fn().mockReturnValue([]),
  activeArsenal: vi.fn().mockReturnValue([]),
  knownBalls: vi.fn().mockReturnValue([]),
};

describe('GameComponent', () => {
  let component: GameComponent;
  let fixture: ComponentFixture<GameComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GameComponent],
      providers: [
        { provide: SettingsStore, useValue: mockSettingsStore },
        { provide: PatternsStore, useValue: mockPatternsStore },
        { provide: BallsStore, useValue: mockBallsStore },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(GameComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('game', makeGame());
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('game-level ball selection', () => {
    const modal = { dismiss: vi.fn() } as unknown as IonModal;

    const answerPrompt = (role: 'confirm' | 'cancel') => {
      const alert = { present: vi.fn().mockResolvedValue(undefined), onDidDismiss: vi.fn().mockResolvedValue({ role }) };
      return vi.spyOn(TestBed.inject(AlertController), 'create').mockResolvedValue(alert as never);
    };

    const setThrowTrackedGame = () => {
      const frames = [makeFrame(0, [makeThrow(0, [], { ball: { name: 'Phaze II' } })]), ...makeFrames().slice(1)];
      fixture.componentRef.setInput('game', makeGame({ frames, ballTracking: 'throw' }));
    };

    it('emits straight away when no throw carries a ball', async () => {
      const create = answerPrompt('cancel');
      const emitted = vi.fn();
      component.ballsChanged.subscribe(emitted);

      await component.onBallSelect([{ name: 'Hammer', weight: '15' }], modal);

      expect(create).not.toHaveBeenCalled();
      expect(emitted).toHaveBeenCalledWith([{ name: 'Hammer', weight: '15' }]);
    });

    it('emits only once replacing the per-throw balls is confirmed', async () => {
      setThrowTrackedGame();
      const emitted = vi.fn();
      component.ballsChanged.subscribe(emitted);

      answerPrompt('cancel');
      await component.onBallSelect([{ name: 'Hammer', weight: '15' }], modal);
      expect(emitted).not.toHaveBeenCalled();

      answerPrompt('confirm');
      await component.onBallSelect([{ name: 'Hammer', weight: '15' }], modal);
      expect(emitted).toHaveBeenCalledWith([{ name: 'Hammer', weight: '15' }]);
    });
  });

  describe('pin mode grid', () => {
    beforeEach(() => {
      fixture.componentRef.setInput('isPinInputMode', true);
      fixture.detectChanges();
    });

    it('treats a tap on the rack under a cell as a tap on that throw', () => {
      const emitted: { frameIndex: number; throwIndex: number }[] = [];
      component.scoreCellClick.subscribe((cell) => emitted.push(cell));

      const racks = fixture.nativeElement.querySelectorAll('.score-throw-rack') as NodeListOf<HTMLElement>;
      racks[3].click();

      expect(emitted).toEqual([{ frameIndex: 1, throwIndex: 1 }]);
    });

    it('keeps no empty row for balls under the racks', () => {
      fixture.componentRef.setInput('game', makeGame({ ballTracking: 'throw' }));
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.reserve-ball-slot')).toBeNull();
    });
  });

  describe('details line', () => {
    it('reads practice without a league and leaves the rest empty while nothing is set', () => {
      expect(component.detailsLine()).toEqual({ league: 'Practice', pattern: null, balls: [], ballsLabel: '', moreBalls: 0, hasNote: false });
    });

    it('shows league, pattern, the balls as thumbnails, and whether there is a note', () => {
      mockBallsStore.knownBalls.mockReturnValueOnce([
        makeBall({ ball_name: 'Phaze II', core_weight: '', thumbnail_image: 'https://img.test/phaze.png' }),
      ]);
      fixture.componentRef.setInput(
        'game',
        makeGame({
          league: 'Monday Night',
          patterns: ['Kegel Navigation'],
          balls: [{ name: 'Phaze II' }, { name: 'Hyroad' }],
          note: 'lanes dry',
        }),
      );

      expect(component.detailsLine()).toEqual({
        league: 'Monday Night',
        pattern: 'Kegel Navigation',
        balls: [
          { label: 'Phaze II', src: 'https://img.test/phaze.png' },
          { label: 'Hyroad', src: 'assets/svg/ball-placeholder.svg' },
        ],
        ballsLabel: 'Phaze II, Hyroad',
        moreBalls: 0,
        hasNote: true,
      });
    });

    it('stacks five thumbnails and counts the rest', () => {
      const balls = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((name) => ({ name }));
      fixture.componentRef.setInput('game', makeGame({ balls }));

      expect(component.detailsLine().balls.map((ball) => ball.label)).toEqual(['A', 'B', 'C', 'D', 'E']);
      expect(component.detailsLine().moreBalls).toBe(2);
    });

    it('ignores a blank note', () => {
      fixture.componentRef.setInput('game', makeGame({ note: '   ' }));

      expect(component.detailsLine().hasNote).toBe(false);
    });
  });

  describe('ball typeahead items', () => {
    afterEach(() => {
      mockBallsStore.arsenal.mockReturnValue([]);
      mockBallsStore.activeArsenal.mockReturnValue([]);
      mockBallsStore.knownBalls.mockReturnValue([]);
    });

    it("lists the game's own balls next to the arsenal, so they start out selected", () => {
      const owned = makeBall({ ball_id: 'a', ball_name: 'Owned', core_weight: '15' });
      const retired = makeBall({ ball_id: 'r', ball_name: 'Retired', core_weight: '15' });
      const other = makeBall({ ball_id: 'o', ball_name: 'Other', core_weight: '15' });
      mockBallsStore.arsenal.mockReturnValue([owned]);
      mockBallsStore.activeArsenal.mockReturnValue([owned]);
      mockBallsStore.knownBalls.mockReturnValue([owned, retired, other]);
      fixture.componentRef.setInput(
        'game',
        makeGame({
          balls: [
            { name: 'Retired', weight: '15' },
            { name: 'Owned', weight: '15' },
          ],
        }),
      );

      expect(component.ballPicker()).toEqual({ items: [owned, retired], selected: ['a-15', 'r-15'] });
    });

    it('offers the balls in use, and a retired ball only on a game that has it', () => {
      const owned = makeBall({ ball_id: 'a', ball_name: 'Owned', core_weight: '15', arsenalId: 'one' });
      const shelved = makeBall({ ball_id: 's', ball_name: 'Shelved', core_weight: '15', arsenalId: 'two', retiredAt: 100 });
      mockBallsStore.arsenal.mockReturnValue([owned, shelved]);
      mockBallsStore.activeArsenal.mockReturnValue([owned]);
      mockBallsStore.knownBalls.mockReturnValue([owned, shelved]);

      fixture.componentRef.setInput('game', makeGame({ balls: [] }));
      expect(component.ballPicker().items).toEqual([owned]);

      fixture.componentRef.setInput('game', makeGame({ balls: [{ name: 'Shelved', weight: '15', arsenalId: 'two' }] }));
      expect(component.ballPicker()).toEqual({ items: [owned, shelved], selected: ['s-15'] });
    });
  });
});
