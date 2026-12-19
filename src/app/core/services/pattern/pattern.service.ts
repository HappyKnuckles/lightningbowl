import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Pattern, PatternCalculation, PatternInput, PatternSummary } from '../../models/pattern.model';
import { PatternSortField, SortDirection } from '../../models/sort.model';
import { patternTitleKey } from '../../utils/pattern-utils/known-pattern.utils';
import { firstValueFrom } from 'rxjs';
import { environment } from 'src/environments/environment';
import { CacheService } from '../cache/cache.service';
import { NetworkService } from '../network/network.service';

interface PatternPage {
  total: number;
  patterns: PatternSummary[];
  page?: number;
  per_page?: number;
}

/** What the pattern list asks the API for; `page` counts from 1. */
export interface PatternQuery {
  page: number;
  sortField: string;
  sortDirection: string;
  search?: string;
  /** Ids of patterns to put first. */
  favorites?: string[];
}

export const PATTERN_PAGE_SIZE = 50;

@Injectable({
  providedIn: 'root',
})
export class PatternService {
  constructor(
    private http: HttpClient,
    private cacheService: CacheService,
    private networkService: NetworkService,
  ) {}

  /** One page of the pattern list, without the oil rows. The API searches, sorts and pages. */
  async searchPatterns(query: PatternQuery): Promise<PatternPage> {
    const params: Record<string, string | number | string[]> = {
      page: query.page,
      per_page: PATTERN_PAGE_SIZE,
      sort_field: query.sortField,
      sort_direction: query.sortDirection,
      include_oil: 'false',
    };
    const term = query.search?.trim();
    if (term) params['q'] = term;
    if (query.favorites?.length) params['favorite'] = query.favorites;
    return firstValueFrom(this.http.get<PatternPage>(`${environment.patternEndpoint}patterns`, { params }));
  }

  /** One page of patterns for a picker, counting from 0: the best matches of `term`, or all by title; empty offline or on errors. */
  async findPatternsPage(term: string, page: number): Promise<{ items: PatternSummary[]; hasMore: boolean }> {
    const searching = term.trim() !== '';
    if (this.networkService.isOffline) return { items: [], hasMore: false };
    try {
      const response = await this.searchPatterns({
        page: page + 1,
        sortField: searching ? PatternSortField.RELEVANCE : PatternSortField.TITLE,
        sortDirection: searching ? SortDirection.DESC : SortDirection.ASC,
        search: term,
      });
      return { items: response.patterns, hasMore: (page + 1) * PATTERN_PAGE_SIZE < response.total };
    } catch (error) {
      console.error('Error fetching patterns:', error);
      return { items: [], hasMore: false };
    }
  }

  /** Searching the API; undefined when there is none or the API can't be reached. */
  async findPatternByTitle(title: string): Promise<PatternSummary | undefined> {
    const wanted = patternTitleKey(title);
    const { items } = await this.findPatternsPage(title, 0);
    return items.find((pattern) => pattern.title && patternTitleKey(pattern.title) === wanted);
  }

  async getPatternCategories(): Promise<string[]> {
    try {
      const response = await firstValueFrom(this.http.get<string[]>(`${environment.patternEndpoint}categories`));
      return response;
    } catch (error) {
      console.error('Error fetching pattern categories:', error);
      return [];
    }
  }

  /** A pattern with its oil rows, by id; kept for offline use, since a list only has the summary. */
  async getPatternData(id: string): Promise<Pattern> {
    const cacheKey = `pattern_${encodeURIComponent(id)}`;
    try {
      const cached = await this.cacheService.get<Pattern>(cacheKey);
      if (cached && ((await this.cacheService.isValid(cacheKey)) || this.networkService.isOffline)) {
        return cached;
      }
      const response = await firstValueFrom(this.http.get<Pattern>(`${environment.patternEndpoint}patterns/${encodeURIComponent(id)}`));
      if (response?.id) await this.cacheService.set(cacheKey, response);
      return response;
    } catch (error) {
      console.error('Error fetching pattern data:', error);
      return (await this.cacheService.get<Pattern>(cacheKey)) ?? ({} as Pattern);
    }
  }

  async getPatternStats() {
    try {
      const response = await firstValueFrom(this.http.get(`${environment.patternEndpoint}stats`));
      return response;
    } catch (error) {
      console.error('Error fetching pattern stats:', error);
      return {};
    }
  }

  /**
   * The pattern that follows from the machine settings entered so far: rows with their oil and
   * distances, totals, ratio and a chart preview. Rejects with the API's message on bad input.
   */
  async calculatePattern(input: PatternInput): Promise<PatternCalculation> {
    try {
      return await firstValueFrom(this.http.post<PatternCalculation>(`${environment.patternEndpoint}patterns/calculate`, input));
    } catch (error) {
      throw new Error(apiErrorMessage(error, 'Could not calculate the pattern.'));
    }
  }

  /** Saves a custom pattern and returns its id. Rejects with the API's message, e.g. on bad input. */
  async addPattern(input: PatternInput): Promise<string> {
    try {
      const response = await firstValueFrom(
        this.http.post<{ success: boolean; pattern_id: string }>(`${environment.patternEndpoint}add-pattern`, input),
      );
      if (!response?.success || !response.pattern_id) {
        throw new Error('The pattern was not saved.');
      }
      return response.pattern_id;
    } catch (error) {
      throw new Error(apiErrorMessage(error, 'Error saving pattern.'));
    }
  }
}

/** The `error` the pattern API sends for bad input, or `fallback` for anything else (offline, server errors). */
function apiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof HttpErrorResponse && error.status === 400 && typeof error.error?.error === 'string') {
    return error.error.error;
  }
  return error instanceof Error && !(error instanceof HttpErrorResponse) ? error.message : fallback;
}
