import { computed, signal, Signal } from '@angular/core';

/** Whose favorites the collection shows; the bowlers store has both. */
export interface FavoriteOwner {
  readonly activeBowlerId: Signal<string>;
  readonly defaultBowlerId: Signal<string>;
}

/**
 * Favorites saved before there were several bowlers. They are the default bowler's until that
 * bowler's favorites are first changed.
 */
const LEGACY_OWNER = '';

type FavoritesByOwner<T> = Readonly<Record<string, ReadonlyMap<string, T>>>;

export interface FavoriteCollectionOptions<T> {
  storageKey: string;
  owner: FavoriteOwner;
  keyOf: (item: T) => string;
  /** Brings an item, saved in any earlier shape or just added, to the shape that is kept. */
  normalize: (item: unknown) => T;
  /** Turns favorites saved in the oldest format (plain key strings) into items; called once, in the background. */
  migrateLegacy?: (keys: string[]) => Promise<T[]>;
}

/**
 * Each bowler's favorites of one kind, kept in a signal and saved to their own localStorage key.
 * Reading and toggling is about the active bowler's favorites.
 * On load, favorites saved in an older shape are normalized and saved again in the current one.
 */
export class FavoriteCollection<T> {
  readonly #byOwner = signal<FavoritesByOwner<T>>({});
  /** The active bowler's favorites by key. */
  readonly favorites: Signal<ReadonlyMap<string, T>> = computed(() => this.#favoritesOf(this.options.owner.activeBowlerId()));
  /** The active bowler's favorites, in the order they were added. */
  readonly all = computed(() => [...this.favorites().values()]);
  /** The keys of the active bowler's favorites, in the order they were added. */
  readonly keys = computed(() => [...this.favorites().keys()]);
  /** The favorites of all bowlers; one that several bowlers have comes up once for each. */
  readonly ofAllBowlers = computed(() => Object.values(this.#byOwner()).flatMap((items) => [...items.values()]));

  constructor(private readonly options: FavoriteCollectionOptions<T>) {
    this.#load();
  }

  has(item: T): boolean {
    return this.favorites().has(this.options.keyOf(item));
  }

  /** Adds the item, or removes it if it's a favorite already; returns whether it's a favorite now. */
  toggle(item: T): boolean {
    const key = this.options.keyOf(item);
    const next = new Map(this.favorites());
    const added = !next.delete(key);
    if (added) next.set(key, this.options.normalize(item));
    this.#setActive(next);
    return added;
  }

  /** Swaps in fresher copies of items that are any bowler's favorites; other items are ignored. */
  update(items: readonly T[]): void {
    const fresh = new Map(items.map((item) => [this.options.keyOf(item), item]));
    const byOwner = Object.entries(this.#byOwner());
    if (!byOwner.some(([, favorites]) => [...favorites.keys()].some((key) => fresh.has(key)))) return;
    this.#set(
      Object.fromEntries(
        byOwner.map(([owner, favorites]) => [
          owner,
          new Map([...favorites].map(([key, item]) => [key, fresh.has(key) ? this.options.normalize(fresh.get(key)) : item])),
        ]),
      ),
    );
  }

  /** Drops a bowler's favorites, or adds them to another bowler's. */
  removeOwner(bowlerId: string, reassignTo?: string): void {
    const removed = this.#favoritesOf(bowlerId);
    const next = { ...this.#byOwner() };
    delete next[bowlerId];
    if (this.#ownsLegacy(bowlerId)) delete next[LEGACY_OWNER];
    if (reassignTo && removed.size > 0) next[reassignTo] = new Map([...removed, ...this.#favoritesOf(reassignTo)]);
    this.#set(next);
  }

  #ownsLegacy(bowlerId: string): boolean {
    return bowlerId === this.options.owner.defaultBowlerId();
  }

  #favoritesOf(bowlerId: string): ReadonlyMap<string, T> {
    const byOwner = this.#byOwner();
    return byOwner[bowlerId] ?? (this.#ownsLegacy(bowlerId) ? byOwner[LEGACY_OWNER] : undefined) ?? new Map<string, T>();
  }

  #setActive(items: ReadonlyMap<string, T>): void {
    const bowlerId = this.options.owner.activeBowlerId();
    const next = { ...this.#byOwner() };
    if (this.#ownsLegacy(bowlerId)) delete next[LEGACY_OWNER];
    next[bowlerId] = items;
    this.#set(next);
  }

  #set(byOwner: FavoritesByOwner<T>): void {
    this.#byOwner.set(byOwner);
    this.#save();
  }

  #fromItems(items: T[]): ReadonlyMap<string, T> {
    return new Map(items.map((item) => [this.options.keyOf(item), item]));
  }

  /** A plain list while nothing belongs to a specific bowler yet, else a list per bowler id. */
  #serialize(): string {
    const byOwner = this.#byOwner();
    const lists = Object.fromEntries(Object.entries(byOwner).map(([owner, items]) => [owner, [...items.values()]]));
    const onlyLegacy = Object.keys(lists).every((owner) => owner === LEGACY_OWNER);
    return JSON.stringify(onlyLegacy ? (lists[LEGACY_OWNER] ?? []) : lists);
  }

  #save(): void {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(this.options.storageKey, this.#serialize());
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
    if (typeof saved !== 'object' || saved === null) return;
    if (Array.isArray(saved) && saved.length === 0) return;

    if (Array.isArray(saved) && typeof saved[0] === 'string') {
      void this.#migrate(saved as string[]);
      return;
    }
    const lists: Record<string, unknown> = Array.isArray(saved) ? { [LEGACY_OWNER]: saved } : { ...saved };
    this.#byOwner.set(
      Object.fromEntries(
        Object.entries(lists)
          .filter((entry): entry is [string, unknown[]] => Array.isArray(entry[1]))
          .map(([owner, list]) => [
            owner,
            this.#fromItems(list.filter((item) => typeof item === 'object' && item !== null).map(this.options.normalize)),
          ]),
      ),
    );
    // saved in an older shape: write them back once in the current one
    if (this.#serialize() !== raw) this.#save();
  }

  async #migrate(keys: string[]): Promise<void> {
    if (!this.options.migrateLegacy) return;
    try {
      const items = (await this.options.migrateLegacy(keys)).map(this.options.normalize);
      if (items.length === 0) return;
      this.#set({ ...this.#byOwner(), [LEGACY_OWNER]: this.#fromItems(items) });
    } catch (error) {
      console.warn(`Failed to migrate saved favorites (${this.options.storageKey}):`, error);
    }
  }
}
