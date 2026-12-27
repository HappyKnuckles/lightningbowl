import { signal } from '@angular/core';
import { vi } from 'vitest';
import { FavoriteCollection, FavoriteCollectionOptions } from './favorite-collection';

interface Item {
  id: string;
  name: string;
  /** A field the kept shape drops. */
  extra?: string;
}

const KEY = 'test-favorites';

const owner = { activeBowlerId: signal(''), defaultBowlerId: signal('') };

function collection(options: Partial<FavoriteCollectionOptions<Item>> = {}): FavoriteCollection<Item> {
  return new FavoriteCollection<Item>({
    storageKey: KEY,
    owner,
    keyOf: (item) => item.id,
    normalize: (saved) => {
      const { id, name } = saved as Item;
      return { id, name };
    },
    ...options,
  });
}

const stored = () => JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown;

describe('FavoriteCollection', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('toggles an item and saves it under its own key only', () => {
    localStorage.setItem('other-favorites', '["untouched"]');
    const favorites = collection();

    expect(favorites.toggle({ id: 'a', name: 'A' })).toBe(true);
    expect(favorites.has({ id: 'a', name: 'renamed' })).toBe(true);
    expect(stored()).toEqual([{ id: 'a', name: 'A' }]);

    expect(favorites.toggle({ id: 'a', name: 'A' })).toBe(false);
    expect(favorites.has({ id: 'a', name: 'A' })).toBe(false);
    expect(stored()).toEqual([]);
    expect(localStorage.getItem('other-favorites')).toBe('["untouched"]');
  });

  it('keeps added items in the kept shape', () => {
    const favorites = collection();

    favorites.toggle({ id: 'a', name: 'A', extra: 'big' });

    expect(favorites.all()).toEqual([{ id: 'a', name: 'A' }]);
  });

  it('loads the saved items, and lists them and their keys in the order they were added', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify([
        { id: 'b', name: 'B' },
        { id: 'a', name: 'A' },
      ]),
    );

    const favorites = collection();

    expect(favorites.all().map((item) => item.name)).toEqual(['B', 'A']);
    expect(favorites.keys()).toEqual(['b', 'a']);
    expect(favorites.favorites().get('a')).toEqual({ id: 'a', name: 'A' });
  });

  it('writes items saved in an older shape back once in the current one', () => {
    localStorage.setItem(KEY, JSON.stringify([{ id: 'a', name: 'A', extra: 'big' }]));

    collection();

    expect(stored()).toEqual([{ id: 'a', name: 'A' }]);
  });

  it("doesn't write items that are already in the current shape", () => {
    localStorage.setItem(KEY, JSON.stringify([{ id: 'a', name: 'A' }]));
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    collection();

    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });

  it('starts empty on unreadable data', () => {
    localStorage.setItem(KEY, 'not json');

    expect(collection().all()).toEqual([]);
  });

  it('swaps in fresher copies of favorites and ignores other items', () => {
    const favorites = collection();
    favorites.toggle({ id: 'a', name: 'A' });

    favorites.update([
      { id: 'a', name: 'A fresh' },
      { id: 'b', name: 'B' },
    ]);

    expect(favorites.all()).toEqual([{ id: 'a', name: 'A fresh' }]);
    expect(stored()).toEqual([{ id: 'a', name: 'A fresh' }]);
  });

  describe('favorites saved as plain keys', () => {
    it('migrates them in the background', async () => {
      localStorage.setItem(KEY, JSON.stringify(['a']));
      const migrateLegacy = vi.fn(async (keys: string[]) => keys.map((id) => ({ id, name: id.toUpperCase(), extra: 'big' })));

      const favorites = collection({ migrateLegacy });

      await vi.waitFor(() => expect(favorites.all()).toEqual([{ id: 'a', name: 'A' }]));
      expect(migrateLegacy).toHaveBeenCalledWith(['a']);
      expect(stored()).toEqual([{ id: 'a', name: 'A' }]);
    });

    it('keeps the old keys when nothing is found or the lookup fails, to try again next time', async () => {
      localStorage.setItem(KEY, JSON.stringify(['a']));
      const nothing = vi.fn(async () => []);
      collection({ migrateLegacy: nothing });
      await vi.waitFor(() => expect(nothing).toHaveBeenCalled());

      const failing = vi.fn(async () => {
        throw new Error('offline');
      });
      collection({ migrateLegacy: failing });
      await vi.waitFor(() => expect(failing).toHaveBeenCalled());

      expect(stored()).toEqual(['a']);
    });
  });

  describe('with several bowlers', () => {
    beforeEach(() => {
      owner.activeBowlerId.set('nico');
      owner.defaultBowlerId.set('nico');
    });

    afterEach(() => {
      owner.activeBowlerId.set('');
      owner.defaultBowlerId.set('');
    });

    it('keeps the favorites of each bowler apart, also after a reload', () => {
      const favorites = collection();
      favorites.toggle({ id: 'a', name: 'A' });
      owner.activeBowlerId.set('partner');
      favorites.toggle({ id: 'b', name: 'B' });

      expect(favorites.keys()).toEqual(['b']);
      expect(collection().keys()).toEqual(['b']);
      owner.activeBowlerId.set('nico');
      expect(collection().keys()).toEqual(['a']);
    });

    it('gives favorites saved before there were bowlers to the default bowler only', () => {
      localStorage.setItem(KEY, JSON.stringify([{ id: 'a', name: 'A' }]));
      const favorites = collection();

      expect(favorites.keys()).toEqual(['a']);
      favorites.toggle({ id: 'b', name: 'B' });
      expect(stored()).toEqual({
        nico: [
          { id: 'a', name: 'A' },
          { id: 'b', name: 'B' },
        ],
      });

      owner.activeBowlerId.set('partner');
      expect(favorites.keys()).toEqual([]);
    });

    it('updates every bowler that has the item', () => {
      const favorites = collection();
      favorites.toggle({ id: 'a', name: 'A' });
      owner.activeBowlerId.set('partner');
      favorites.toggle({ id: 'a', name: 'A' });

      favorites.update([{ id: 'a', name: 'fresh' }]);

      expect(favorites.ofAllBowlers().map((item) => item.name)).toEqual(['fresh', 'fresh']);
    });

    it("drops a deleted bowler's favorites, or moves them to another bowler", () => {
      const favorites = collection();
      favorites.toggle({ id: 'a', name: 'A' });
      owner.activeBowlerId.set('partner');
      favorites.toggle({ id: 'b', name: 'B' });

      favorites.removeOwner('partner', 'nico');
      expect(favorites.keys()).toEqual([]);
      owner.activeBowlerId.set('nico');
      expect([...favorites.keys()].sort()).toEqual(['a', 'b']);

      favorites.removeOwner('nico');
      expect(favorites.ofAllBowlers()).toEqual([]);
    });
  });
});
