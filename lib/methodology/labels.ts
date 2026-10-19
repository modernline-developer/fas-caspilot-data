import { DERIVED } from '../need-score/derived';

export const ALIAS: Record<string, string> = { uninsured: 'uninsured_rate' };
const LABELS: Record<string, string> = {
  uninsured_rate: 'Uninsured rate',
  poverty_rate: 'Poverty rate',
  child_poverty_rate: 'Child poverty rate',
  single_parent_pct: 'Single-parent households',
  no_vehicle_pct: 'No-vehicle households',
  mental_distress_rate: 'Frequent mental distress (adults)',
  depression_rate: 'Depression (adults)',
  mh_hpsa_score_max: 'Mental health shortage score (HRSA)',
  court_filings_juvenile_per_1000: 'Juvenile court filings per 1,000 residents',
  total_population: 'Population',
};
const SOURCES: Record<string, string> = {
  'census-sahie': 'Census SAHIE', 'census-saipe': 'Census SAIPE', 'census-acs': 'Census ACS 5-year',
  'cdc-places': 'CDC PLACES', 'hrsa-hpsa-mh': 'HRSA mental health shortage areas', ut_courts: 'Utah State Courts',
};
export const UNLABELED = 'Unlabeled input';

/** Stored codes whose row stands for this input; a derived rate (per 1,000) is shown by its numerator's source and vintage. */
export function indicatorCodes(key: string): string[] {
  const d = DERIVED[key];
  return ALIAS[key] ? [key, ALIAS[key]] : d ? [key, d.numerator] : [key];
}

export function inputLabel(key: string): { label: string; known: boolean } {
  const label = LABELS[key] ?? LABELS[ALIAS[key] ?? ''];
  return label ? { label, known: true } : { label: key, known: false };
}

export function sourceLabel(name: string): string {
  return SOURCES[name] ?? name;
}
