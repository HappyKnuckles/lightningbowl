import type { components, operations } from './generated/pattern-api';

type Schemas = components['schemas'];

/** One row of a pass with its oil and distances. */
export type PatternRow = Schemas['PatternRow'];
export type ForwardsData = PatternRow;
export type ReverseData = PatternRow;

/** A pattern with its oil rows, as `GET /api/v2/patterns/{id}` returns it. */
export type Pattern = Schemas['Pattern'];

/** A pattern as lists get it: everything but the oil rows, which only a pattern's detail has. */
export type PatternSummary = Schemas['PatternListItem'];

/** One page of `GET /api/v2/patterns`. */
export type PatternPage = Schemas['PatternPageV2'];

/** The query parameters of `GET /api/v2/patterns`. */
export type PatternQueryParams = NonNullable<operations['getPatternsV2']['parameters']['query']>;

/** One row as it is programmed on the lane machine. */
export type PatternInputRow = Schemas['PatternInputRow'];

/** A pattern as it is programmed on the lane machine, for adding a custom pattern. */
export type PatternInput = Schemas['PatternInput'];

/** What the pattern API calculates from a PatternInput, before it is saved. */
export type PatternCalculation = Schemas['PatternCalculation'];
