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
  /** Always a UUID: the GUID of the Kegel page for scraped patterns, a random one for custom patterns. */
  id: string;
  /** The Kegel page of a scraped pattern; for a custom pattern the same UUID as `id`. */
  url: string;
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
export type PatternSummary = Omit<Pattern, 'forwards_data' | 'reverse_data'> & { score?: number };
