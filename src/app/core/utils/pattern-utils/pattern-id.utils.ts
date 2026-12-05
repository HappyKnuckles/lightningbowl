/**
 * The id the pattern API gives a pattern: the GUID that ends its Kegel URL
 * (`…/pattern/0404b357-…` → `0404b357-…`), and for a custom pattern, whose url holds a UUID, that
 * UUID. Kept in step with the backend's `patterns.id`.
 */
export function patternIdFromUrl(url: string): string {
  return url.replace(/\/+$/, '').replace(/^.*\//, '');
}

/** The pattern with its id filled in, for patterns saved before the API sent ids. */
export function withPatternId<T extends { id?: string; url?: string | null }>(pattern: T): T & { id: string } {
  return { ...pattern, id: pattern.id || patternIdFromUrl(pattern.url ?? '') };
}
