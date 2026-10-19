// F-503: FAS org profile for eligibility checks. Reads the `org` row (F-102 part 1) and fills gaps with 'unknown'.
import type { SupabaseClient } from '@supabase/supabase-js';
import { COUNTIES } from '../synthetic/generate';
import type { OrgProfile, SamStatus } from './types';

// D-044 (George, 2026-10-18): FAS pays for mental-health therapy and counseling for families, many court-referred.
// Used when the org row stores no program_themes; stored settings.program_themes always win.
export const FAS_MISSION_THEMES: string[] = ['therapy', 'counseling', 'mental health', 'behavioral health', 'family preservation', 'court-involved families', 'trauma', 'child welfare', 'foster care', 'kinship care', 'social services'];

// Synthetic test values for tests and previews, not FAS facts (the real FAS profile is George-gated). Service area: statewide Utah (D-043).
export const FAS_PROFILE_SYNTHETIC: OrgProfile = {
  name: 'Synthetic test org',
  is_501c3: true,
  state: 'UT',
  sam_status: 'active',
  service_counties: COUNTIES.map((c) => c.fips),
  annual_budget_usd: 600_000,
  populations_served: ['court-involved families', 'low-income families', 'children'],
  program_themes: FAS_MISSION_THEMES,
  has_audited_financials: true,
  years_operating: 12,
};

type OrgRow = { name: string; ein: string | null; uei: string | null; state: string | null; settings: Record<string, unknown> | null };
const SAM: SamStatus[] = ['active', 'expired', 'unknown'];
const str = (v: unknown) => (typeof v === 'string' && v ? v : 'unknown') as string | 'unknown';
const bool = (v: unknown) => (typeof v === 'boolean' ? v : 'unknown') as boolean | 'unknown';
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 'unknown') as number | 'unknown';
const list = (v: unknown) => (Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : 'unknown') as string[] | 'unknown';

/** Map an `org` row: name/state are columns (uei alone says nothing about SAM status); the rest is `settings` jsonb or 'unknown'. */
export function profileFromOrgRow(row: OrgRow): OrgProfile {
  const s = row.settings ?? {};
  const stored = list(s.program_themes), themes = stored === 'unknown' ? FAS_MISSION_THEMES : stored; // D-044 fallback
  const sam: SamStatus = SAM.includes(s.sam_status as SamStatus) ? (s.sam_status as SamStatus) : 'unknown';
  return { name: row.name, is_501c3: bool(s.is_501c3), state: str(row.state), sam_status: sam, service_counties: list(s.service_counties),
    annual_budget_usd: num(s.annual_budget_usd), populations_served: list(s.populations_served), program_themes: themes,
    has_audited_financials: bool(s.has_audited_financials), years_operating: num(s.years_operating) };
}

/** Load the org profile; null when the row is missing or RLS hides it. */
export async function loadOrgProfile(client: SupabaseClient, orgId: string): Promise<OrgProfile | null> {
  const { data, error } = await client.from('org').select('name,ein,uei,state,settings').eq('id', orgId).maybeSingle();
  if (error || !data) return null;
  return profileFromOrgRow(data as OrgRow);
}
