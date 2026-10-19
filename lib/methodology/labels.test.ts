import { describe, expect, it } from 'vitest';
import { indicatorCodes, inputLabel, sourceLabel, UNLABELED } from './labels';

describe('F-210 methodology labels', () => {
  it('maps weight keys and sources to display labels; unknown keys stay raw and flagged', () => {
    expect([inputLabel('uninsured'), inputLabel('uninsured_rate')]).toEqual([{ label: 'Uninsured rate', known: true }, { label: 'Uninsured rate', known: true }]);
    expect(['poverty_rate', 'child_poverty_rate', 'single_parent_pct', 'no_vehicle_pct'].map((k) => inputLabel(k).label)).toEqual(['Poverty rate', 'Child poverty rate', 'Single-parent households', 'No-vehicle households']);
    expect(inputLabel('mystery_key')).toEqual({ label: 'mystery_key', known: false });
    expect(UNLABELED).toBe('Unlabeled input');
    expect([indicatorCodes('uninsured'), indicatorCodes('poverty_rate')]).toEqual([['uninsured', 'uninsured_rate'], ['poverty_rate']]);
    expect(['census-sahie', 'census-saipe', 'census-acs', 'other'].map(sourceLabel)).toEqual(['Census SAHIE', 'Census SAIPE', 'Census ACS 5-year', 'other']);
  });

  it('F-210 v3 (D-042): mental-health and court inputs have labels; the per-1,000 rate is shown by its filings row', () => {
    expect(['mental_distress_rate', 'mh_hpsa_score_max', 'court_filings_juvenile_per_1000'].map(inputLabel)).toEqual([
      { label: 'Frequent mental distress (adults)', known: true },
      { label: 'Mental health shortage score (HRSA)', known: true },
      { label: 'Juvenile court filings per 1,000 residents', known: true },
    ]);
    expect(indicatorCodes('court_filings_juvenile_per_1000')).toEqual(['court_filings_juvenile_per_1000', 'court_filings_juvenile']);
    expect(['cdc-places', 'hrsa-hpsa-mh', 'ut_courts'].map(sourceLabel)).toEqual(['CDC PLACES', 'HRSA mental health shortage areas', 'Utah State Courts']);
  });
});
