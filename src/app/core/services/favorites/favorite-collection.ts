import { computed, signal, Signal } from '@angular/core';

export interface FavoriteCollectionOptions<T> {
  storageKey: string;
  keyOf: (item: T) => string;
  /** Brings an item, saved in any earlier shape or just added, to the shape that is kept. */
  normalize: (item: unknown) => T;
  /** Turns favorites saved in the oldest format (plain key strings) into items; called once, in the background. */
  migrateLegacy?: (keys: string[]) => Promise<T[]>;
}

/**
 * Favorites of one kind, kept in a signal and saved to their own localStorage key.
 * On load, favorites saved in an older shape are normalized and saved again in the current one.
 */
export class FavoriteCollection<T> {
  readonly #items = signal(new Map<string, T>());
  /** The favorites by key. */
  readonly items: Signal<ReadonlyMap<string, T>> = this.#items.asReadonly();
  /** The favorites, in the order they were added. */
  readonly all = computed(() => [...this.#items().values()]);
  /** The favorites' keys, in the order they were added. */
  readonly keys = computed(() => [...this.#items().keys()]);

  constructor(private readonly options: FavoriteCollectionOptions<T>) {
    this.#load();
  }

  has(item: T): boolean {
    return this.#items().has(this.options.keyOf(item));
  }

  /** Adds the item, or removes it if it's a favorite already; returns whether it's a favorite now. */
  toggle(item: T): boolean {
    const key = this.options.keyOf(item);
    const next = new Map(this.#items());
    const added = !next.delete(key);
    if (added) next.set(key, this.options.normalize(item));
    this.#set(next);
    return added;
  }

  /** Swaps in fresher copies of items that are favorites; other items are ignored. */
  update(items: readonly T[]): void {
    const current = this.#items();
    const fresh = items.filter((item) => current.has(this.options.keyOf(item)));
    if (fresh.length === 0) return;
    const next = new Map(current);
    for (const item of fresh) next.set(this.options.keyOf(item), this.options.normalize(item));
    this.#set(next);
  }

  #set(items: Map<string, T>): void {
    this.#items.set(items);
    this.#save();
  }

  #save(): void {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(this.options.storageKey, JSON.stringify(this.all()));
  }

  #load(): void {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(this.options.storageKey);
    if (!raw) return;

    let saved: unknown;
    try {
      saved = JSON.parse(raw);
    } catch (error) {
      console.warn(`Failed to parse saved favorites (${this.options.storageKey}):`, error);
      return;
    }
    if (!Array.isArray(saved) || saved.length === 0) return;

    if (typeof saved[0] === 'string') {
      void this.#migrate(saved as string[]);
      return;
    }
    const items = saved.filter((item) => typeof item === 'object' && item !== null).map(this.options.normalize);
    this.#items.set(new Map(items.map((item) => [this.options.keyOf(item), item])));
    // saved in an older shape: write them back once in the current one
    if (JSON.stringify(this.all()) !== raw) this.#save();
  }

  async #migrate(keys: string[]): Promise<void> {
    if (!this.options.migrateLegacy) return;
    try {
      const items = (await this.options.migrateLegacy(keys)).map(this.options.normalize);
      // nothing found (e.g. offline): keep the old keys and try again on the next start
      if (items.length === 0) return;
      this.#set(new Map(items.map((item) => [this.options.keyOf(item), item])));
    } catch (error) {
      console.warn(`Failed to migrate saved favorites (${this.options.storageKey}):`, error);
    }
  }
}
