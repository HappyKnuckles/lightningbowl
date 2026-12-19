export interface ForwardsData {
  number: string;
  // start is the starting board 1L first left board, 1R first right board, 39 total boards; x axis
  start: string;
  stop: string;
  load: string;
  mics: string;
  speed: string;
  buf: string;
  tank: string;
  total_oil: string;

  // this is the y-axis, start from foul line and end 60ft total
  distance_start: string;
  distance_end: string;
}

export interface ReverseData {
  number: string;
  start: string;
  stop: string;
  load: string;
  mics: string;
  speed: string;
  buf: string;
  tank: string;
  total_oil: string;
  distance_start: string;
  distance_end: string;
}

export interface Pattern {
  id: string;
  url: string | null;
  title: string;
  category: string;
  distance: string;
  ratio?: string;
  volume: string;
  forward: string;
  reverse: string;
  pump: string;
  tanks?: string;
  pdf_url: string;
  kosi_url: string;
  forwards_data: ForwardsData[];
  reverse_data: ReverseData[];
  chart_standard: string;
  chart_horizontal: string;
}

/** A pattern as lists get it: everything but the oil rows, which only a pattern's detail has. */
export type PatternSummary = Omit<Pattern, 'forwards_data' | 'reverse_data'>;

/** One row of a pass with its oil and distances. */
export type PatternRow = ForwardsData;

/** One row as it is programmed on the lane machine. */
export interface PatternInputRow {
  buf?: number;
  /** Feet where a row without loads ends; ignored for rows with oil. */
  distance_end?: number;
  load: number;
  mics: number;
  /** Inches per second. */
  speed: number;
  /** First board, nL or nR (a plain number counts from the left). */
  start: string;
  /** Last board, nL or nR (a plain number counts from the right). */
  stop: string;
  tank?: string;
}

/** A pattern as it is programmed on the lane machine, for adding a custom pattern. */
export interface PatternInput {
  forwards_data: PatternInputRow[];
  /** Pump size; a plain number is read as µL. */
  pump?: string;
  reverse_data?: PatternInputRow[];
  /** Feet where the reverse pass starts (the turnaround); defaults to where the forward pass ends. */
  reverse_start?: number;
  tanks?: string;
  /** Required to save, not to calculate. */
  title?: string;
}

/** What the pattern API calculates from a PatternInput, before it is saved. */
export interface PatternCalculation {
  /** Preview of the chart as an SVG data URI. */
  chart_standard?: string;
  distance: string;
  forward: string;
  forwards_data: PatternRow[];
  pump?: string;
  /** Missing when there is no oil on the centre or outside boards. */
  ratio?: string;
  reverse: string;
  reverse_data: PatternRow[];
  tanks?: string;
  volume: string;
}
