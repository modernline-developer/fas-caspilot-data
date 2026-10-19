import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkEligibility, ELIGIBILITY_DEFAULTS, FLAG_CODES, fromMatchFlags, opportunityText, sortFlags, toMatchFlags } from './eligibility';
import { COUNTIES } from '../synthetic/generate';
import { FAS_MISSION_THEMES, FAS_PROFILE_SYNTHETIC, loadOrgProfile, profileFromOrgRow } from './profile';
import type { Flag, OpportunityInput, OrgProfile } from './types';

// Fixture field mapping: see tests/fixtures/grants/opportunities.json `_mapping` (Grants.gov v1 summary -> opportunity.eligibility).
const fixture = JSON.parse(readFileSync('tests/fixtures/grants/opportunities.json', 'utf8')) as { opportunities: OpportunityInput[] };
const opp = (id: string) => fixture.opportunities.find((o) => o.id === id)!;
const NOW = new Date('2026-10-14T12:00:00Z');
const org = FAS_PROFILE_SYNTHETIC;
const run = (id: string, profile: OrgProfile = org) => checkEligibility(opp(id), profile, NOW);
const byCode = (flags: Flag[], code: string) => flags.find((f) => f.code === code);

describe('checkEligibility on fixtures', () => {
  it('clearly eligible: no flags, every check passes', () => {
    const r = run('eligible');
    expect(r).toEqual({ eligible: true, flags: [], checks: Object.fromEntries(FLAG_CODES.map((c) => [c, 'pass'])) });
  });
  it('state-only applicant type is a blocker with a plain-English message', () => {
    const r = run('state-only');
    expect([r.eligible, r.checks.applicant_type]).toEqual([false, 'flagged']);
    expect(byCode(r.flags, 'applicant_type')).toEqual({ code: 'applicant_type', severity: 'blocker', message: 'Only state governments may apply', source_ref: 'opportunity.eligibility.applicant_types' });
  });
  it('national with cost share: warning showing the percent, still eligible', () => {
    const r = run('national-cost-share');
    expect([r.eligible, r.checks.geography]).toEqual([true, 'pass']);
    expect(byCode(r.flags, 'cost_share')).toMatchObject({ severity: 'warning', message: 'Requires cost share or match of 25%' });
  });
  it('closed last week is a blocker naming the date', () => {
    const r = run('closed-last-week');
    expect([r.eligible, r.flags.length]).toEqual([false, 1]);
    expect(r.flags[0]).toMatchObject({ severity: 'blocker', message: 'Closed on 2026-10-07', source_ref: 'opportunity.close_date' });
  });
  it('closes in 6 days is a warning inside the 21-day window', () => {
    const r = run('closes-soon');
    expect([r.eligible, r.flags.length]).toEqual([true, 1]);
    expect(r.flags[0]).toMatchObject({ severity: 'warning', message: 'Closes in 6 days' });
    expect(checkEligibility(opp('closes-soon'), org, NOW, { ...ELIGIBILITY_DEFAULTS, closeWarnDays: 5 }).flags).toEqual([]);
  });
  it('award floor above 50% of budget is a warning; Colorado-only text is a geography blocker', () => {
    const r = run('floor-too-high');
    expect(r.eligible).toBe(false);
    expect(byCode(r.flags, 'award_size')).toMatchObject({ severity: 'warning', message: 'Award floor $2,000,000 is above $300,000 (50% of annual budget)', source_ref: 'opportunity.award_floor' });
    expect(byCode(r.flags, 'geography')).toMatchObject({ severity: 'blocker', message: 'Only applicants in Colorado may apply' });
  });
  it('missing eligibility data yields info flags and eligible = unknown, never a silent pass', () => {
    const r = run('missing-eligibility');
    expect(r.eligible).toBe('unknown');
    expect(r.flags.map((f) => [f.code, f.severity, f.message])).toEqual([
      ['applicant_type', 'info', 'Could not check applicant type: opportunity.eligibility.applicant_types missing'],
      ['award_size', 'info', 'Could not check award size: opportunity.award_floor missing'],
      ['close_date', 'info', 'Could not check close date: opportunity.close_date missing'],
      ['cost_share', 'info', 'Could not check cost share: opportunity.eligibility.is_cost_sharing missing'],
      ['geography', 'info', 'Could not check geography: opportunity.description missing'],
      ['theme_overlap', 'info', 'Could not check program themes: opportunity.eligibility.funding_categories missing'],
    ]);
    expect(r.checks).toMatchObject({ applicant_type: 'unclear', sam_registration: 'pass', loi_required: 'pass' });
  });
  it('LOI, audit and minimum years are read from text; the synthetic profile passes audit and years', () => {
    const r = run('loi-required');
    expect([r.eligible, r.flags.map((f) => f.code)]).toEqual([true, ['loi_required']]);
    expect(r.flags[0]).toMatchObject({ severity: 'warning', message: 'Letter of intent or pre-application required before the full proposal' });
    expect(r.checks).toMatchObject({ audit_required: 'pass', min_years_operating: 'pass' });
  });
  it('org facts flip checks: young org, no audit, expired SAM, unknown budget', () => {
    const young = run('loi-required', { ...org, years_operating: 1, has_audited_financials: false });
    expect(young.eligible).toBe(false);
    expect(young.flags.map((f) => [f.code, f.severity])).toEqual([['audit_required', 'blocker'], ['min_years_operating', 'blocker'], ['loi_required', 'warning']]);
    expect(byCode(young.flags, 'min_years_operating')?.message).toBe('Requires 3 years operating; FAS has 1');
    expect(run('eligible', { ...org, sam_status: 'expired' }).flags)
      .toEqual([{ code: 'sam_registration', severity: 'warning', message: 'SAM.gov registration expired; renew before applying', source_ref: 'org.sam_status' }]);
    const noBudget = run('eligible', { ...org, annual_budget_usd: 'unknown' });
    expect([noBudget.eligible, noBudget.flags[0]?.message]).toEqual(['unknown', 'Could not check award size: org.annual_budget_usd missing']);
  });
  it('flags are ordered by severity then code, deterministically', () => {
    const mk = (code: string, severity: Flag['severity']): Flag => ({ code, severity, message: code, source_ref: 'x' });
    const shuffled = [mk('loi_required', 'warning'), mk('geography', 'blocker'), mk('award_size', 'info'), mk('close_date', 'warning'), mk('applicant_type', 'blocker')];
    expect(sortFlags(shuffled).map((f) => f.code)).toEqual(['applicant_type', 'geography', 'close_date', 'loi_required', 'award_size']);
    expect(sortFlags(shuffled)).toEqual(sortFlags([...shuffled].reverse()));
  });
});

describe('foundation rows and text edge cases', () => {
  const base = opp('eligible');
  const foundation = (eligibility: OpportunityInput['eligibility'], description: string | null = null): OpportunityInput =>
    ({ ...base, source: 'foundation_manual', raw: {}, description, eligibility });
  const geo = (text: string) => checkEligibility({ ...base, description: text, eligibility: { ...base.eligibility, applicant_eligibility_description: null } }, org, NOW).flags.find((f) => f.code === 'geography');
  it('free-text nonprofit applicant types pass; agencies, tribes, universities and "without 501(c)(3)" still block', () => {
    for (const t of ['501(c)(3)', '501c3 organizations', 'Utah nonprofits', 'Non-profit organizations', 'Registered charities', 'nonprofit', '501c3', 'Not-for-profit organizations',
      'Nonprofits that are not universities', 'Nonprofit organizations (no individuals)'])
      expect(checkEligibility(foundation({ applicant_types: [t] }), org, NOW).checks.applicant_type, t).toBe('pass');
    for (const t of ['State agencies', 'Federally recognized tribes', 'Universities', 'Nonprofits without 501(c)(3) status', 'Nonprofits other than 501(c)(3)', 'nonprofits_non_higher_education_without_501c3',
      'Non-501(c)(3) nonprofits', '501(c)(4) nonprofits', 'state_governments'])
      expect(byCode(checkEligibility(foundation({ applicant_types: [t] }), org, NOW).flags, 'applicant_type')?.severity, t).toBe('blocker');
  });
  it('foundation eligibility notes (eligibility.description) are read as opportunity text', () => {
    const o = foundation({ applicant_types: ['501(c)(3)'], description: 'Utah applicants only. A letter of intent is due first.' });
    expect(opportunityText(o)).toContain('letter of intent');
    expect(byCode(checkEligibility(o, org, NOW).flags, 'loi_required')?.severity).toBe('warning');
  });
  it('Washington, D.C. is its own restricted place, never Washington state', () => {
    for (const t of ['Only organizations based in Washington, D.C. may apply.', 'Applicants must be headquartered in Washington, DC.', 'Serving residents of Washington, D. C. and Maryland.',
      'Applicants based in Washington, D.C or Virginia.', 'Only applicants located in the District of Columbia may apply.', 'Nonprofits operating in Washington DC only.',
      'We fund only organizations located in Washington, D.C.', 'Our grants are limited to nonprofits based in Washington, D.C.', 'The foundation funds only nonprofits located in Washington, D.C.',
      'Foundation grants are for nonprofits located in Washington, DC.', 'Applicants must be based in Washington, D.C.; national organizations are not eligible.',
      'Only local groups based in Washington, D.C. may apply; national groups should apply elsewhere.', 'Based in Washington, District of Columbia; funds nationally.'])
      expect(geo(t), t).toMatchObject({ severity: 'blocker', message: 'Only applicants in Washington, D.C. may apply' });
    const crossField: OpportunityInput = { ...base, description: 'The Synthetic Family Foundation funds family services.', eligibility: { ...base.eligibility, applicant_eligibility_description: 'Only organizations located in Washington, D.C. may apply.' } };
    expect(byCode(checkEligibility(crossField, org, NOW).flags, 'geography')).toMatchObject({ severity: 'blocker', message: 'Only applicants in Washington, D.C. may apply' });
    expect(geo('Applicants must be based in Washington , D.C.')).toMatchObject({ message: 'Only applicants in Washington, D.C. may apply' });
    expect(geo('Washington, D.C.-based funder supports Utah nonprofits.')).toBeUndefined(); // Utah is named, as on main
    expect(geo('Only applicants located in Washington may apply.')).toMatchObject({ severity: 'blocker', message: 'Only applicants in Washington may apply' });
  });

  it('foundation notes never remove a geography blocker the description gives, even when they name Utah', () => {
    const both = (d: string, notes: string) => checkEligibility({ ...base, source: 'foundation_manual', raw: {}, description: d,
      eligibility: { ...base.eligibility, applicant_eligibility_description: null, description: notes } }, org, NOW);
    const cases: [string, string, string][] = [['Only applicants located in Colorado may apply.', 'Utah-based organizations are ineligible.', 'Colorado'],
      ['Grants for nonprofits located in Nevada.', 'We do not currently fund in Utah.', 'Nevada'],
      ['Only organizations based in Washington, D.C. may apply.', 'Utah nonprofits should contact our regional office.', 'Washington, D.C.'],
      ['Only applicants located in Colorado may apply.', 'Utah applicants are not eligible.', 'Colorado']];
    for (const [d, notes, place] of cases) expect([both(d, notes).eligible, byCode(both(d, notes).flags, 'geography')?.message], d).toEqual([false, `Only applicants in ${place} may apply`]);
    const descriptions = ['Only applicants located in Colorado may apply.', 'Applicants must be headquartered in Washington, DC.', 'Serving residents of Washington, D. C. and Maryland.',
      'Nonprofits operating in Nevada.', 'Applicants located in Oregon only.', 'We fund only organizations located in Washington, D.C.', 'Only applicants located in Washington may apply.'];
    const notesList = ['Utah-based organizations are ineligible.', 'Utah nonprofits are eligible.', 'All states except Utah.', 'Excluding Utah County.', 'Serving families in Utah.', 'Open nationally.', ''];
    for (const d of descriptions) {
      const alone = geo(d);
      expect(alone?.severity, d).toBe('blocker');
      for (const n of notesList) expect(byCode(both(d, n).flags, 'geography'), `${d} || ${n}`).toEqual(alone);
    }
    for (const n of ['Nonprofits based in Washington, D.C., Utah, and Colorado may apply.', 'Washington, D.C.-based funder supports Utah nonprofits.'])
      expect(byCode(both('Family services grants.', n).flags, 'geography'), n).toBeUndefined();
  });
  it('text that may exclude Utah is a visible geography warning (never a blocker), instead of passing on the word "Utah"', () => {
    for (const t of ['Open to all states excluding Utah.', 'Available nationwide except in Utah.', 'All western states except Idaho and Utah.', 'All states except Utah.',
      'This program is not available in Utah.', 'Utah is not eligible.', 'Applicants in Utah are ineligible.', 'No applicants from Utah will be considered.', 'No applicants from Utah may apply.',
      'Organizations in Utah are not eligible for Track B.', 'Excluding Utah, Idaho and Nevada.', 'Open to all states except Utah and Idaho.', 'Excluding Utah nonprofits.'])
      expect(geo(t), t).toEqual({ code: 'geography', severity: 'warning', message: 'May exclude Utah applicants: check the eligibility text', source_ref: 'opportunity.description' });
    for (const t of ['Serving families in Utah.', 'Except for Arizona, Utah nonprofits are eligible.', 'Excluding indirect costs, Utah nonprofits may apply.',
      'Excluding capital projects or Utah endowments, operating costs are allowed.', 'Nonprofits (excluding Utah-based hospitals).',
      "Applicants from any state except Utah's neighbors.", 'Utah nonprofits are eligible; no applicants from Utah universities.', 'Excluding Utah County, all counties may apply.',
      'Open to Utah nonprofits excluding Utah County.', "Excluding Utah's Wasatch Front, rural programs are funded.", 'Organizations outside Utah are not eligible.',
      'Except in Utah, applicants need a state license; Utah nonprofits may apply.'])
      expect(geo(t), t).toBeUndefined();
    for (const t of ['Open to all applicants except Utah and Nevada state agencies.', 'No applicants from Utah or Nevada universities.', 'Not open to Utah or Idaho school districts.',
      'Except Utah and Idaho hospitals, all nonprofits are eligible.', 'Excluding Utah and Colorado tribal nations, nonprofits in the region are eligible.',
      'Except Utah or Arizona agencies, any nonprofit may apply.', 'Except Utah nonprofits with budgets over $5M, all nonprofits may apply.'])
      expect(geo(t)?.severity, t).not.toBe('blocker'); // a warning is allowed here; a person reads the text
    const o: OpportunityInput = { ...base, description: 'All states except Utah.', eligibility: { ...base.eligibility, applicant_eligibility_description: null } };
    expect([checkEligibility(o, org, NOW).eligible, checkEligibility(o, org, NOW).checks.geography]).toEqual([true, 'flagged']);
  });
});

describe('match_result.flags json round-trip', () => {
  it('toMatchFlags / fromMatchFlags preserve eligible and flags', () => {
    const r = run('floor-too-high');
    const json = JSON.parse(JSON.stringify(toMatchFlags(r)));
    expect(json).toEqual({ eligible: false, flags: r.flags });
    expect(fromMatchFlags(json)).toEqual({ eligible: false, flags: r.flags });
  });
  it('rejects malformed json', () => {
    expect(() => fromMatchFlags(null)).toThrow('expected { eligible, flags[] }');
    expect(() => fromMatchFlags({ eligible: 'maybe', flags: [] })).toThrow('expected { eligible, flags[] }');
    expect(() => fromMatchFlags({ eligible: true, flags: [{ code: 'nope', severity: 'info', message: 'm', source_ref: 's' }] })).toThrow('flags[0]: invalid flag');
    expect(() => fromMatchFlags({ eligible: true, flags: [{ code: 'geography', severity: 'red', message: 'm', source_ref: 's' }] })).toThrow('flags[0]: invalid flag');
  });
});

describe('org profile', () => {
  it('D-043: the synthetic fixture is labelled as a test org, not FAS, and serves all 29 Utah counties', () => {
    expect([FAS_PROFILE_SYNTHETIC.name, FAS_PROFILE_SYNTHETIC.service_counties]).toEqual(['Synthetic test org', COUNTIES.map((c) => c.fips)]);
    expect([(FAS_PROFILE_SYNTHETIC.service_counties as string[]).length, JSON.stringify(FAS_PROFILE_SYNTHETIC)]).toEqual([29, expect.not.stringContaining('Family Advocacy')]);
  });
  it('maps org columns and settings, filling gaps with unknown', () => {
    const p = profileFromOrgRow({ name: 'Org', ein: null, uei: 'ABC', state: 'UT', settings: { sam_status: 'active', annual_budget_usd: 1, program_themes: ['therapy'], is_501c3: 'yes' } });
    expect(p).toMatchObject({ state: 'UT', sam_status: 'active', annual_budget_usd: 1, program_themes: ['therapy'], is_501c3: 'unknown', years_operating: 'unknown', service_counties: 'unknown' });
    expect(profileFromOrgRow({ name: 'Org', ein: null, uei: null, state: null, settings: null }).sam_status).toBe('unknown');
  });
  it('D-044: program_themes fall back to FAS_MISSION_THEMES when settings lack valid themes; stored themes win', () => {
    for (const settings of [null, {}, { program_themes: 'therapy' }, { program_themes: [1, 2] }])
      expect(profileFromOrgRow({ name: 'Org', ein: null, uei: null, state: 'UT', settings }).program_themes, JSON.stringify(settings)).toEqual(FAS_MISSION_THEMES);
    expect(profileFromOrgRow({ name: 'Org', ein: null, uei: null, state: 'UT', settings: { program_themes: ['youth sports'] } }).program_themes).toEqual(['youth sports']);
    expect(FAS_PROFILE_SYNTHETIC.program_themes).toEqual(FAS_MISSION_THEMES);
    expect(FAS_MISSION_THEMES).toEqual(expect.arrayContaining(['counseling', 'behavioral health', 'trauma', 'child welfare']));
  });
  it('loadOrgProfile reads one org row and returns null when hidden', async () => {
    const mk = (data: unknown, error: unknown = null) =>
      ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data, error }) }) }) }) }) as never;
    expect(await loadOrgProfile(mk({ name: 'Org', ein: null, uei: null, state: 'UT', settings: {} }), 'id')).toMatchObject({ name: 'Org', state: 'UT' });
    expect(await loadOrgProfile(mk(null), 'id')).toBeNull();
    expect(await loadOrgProfile(mk(null, { message: 'denied' }), 'id')).toBeNull();
  });
});
