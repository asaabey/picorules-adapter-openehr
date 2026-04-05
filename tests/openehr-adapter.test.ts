import { describe, it, expect } from 'vitest';
import { parse, evaluate } from 'picorules-compiler-js-core';
import { OpenEhrDataAdapter } from '../src/openehr-data-adapter';
import { resolveToArchetype } from '../src/archetype-map';
import type { AqlResultSet } from '../src/aql-client';

// ---------------------------------------------------------------------------
// Mock AQL executor that returns realistic clinical data
// ---------------------------------------------------------------------------

function createMockExecutor() {
  const calls: string[] = [];

  const executor = async (aql: string, _params: Record<string, string | string[]>): Promise<AqlResultSet> => {
    calls.push(aql);

    // Lab analytes
    if (aql.includes('laboratory_test_analyte')) {
      return {
        columns: [
          { name: 'code', path: '' },
          { name: 'val', path: '' },
          { name: 'units', path: '' },
          { name: 'dt', path: '' },
        ],
        rows: [
          // eGFR series (declining)
          ['33914-3', 52, 'mL/min/1.73m2', '2023-01-15T00:00:00'],
          ['33914-3', 48, 'mL/min/1.73m2', '2023-07-10T00:00:00'],
          ['33914-3', 45, 'mL/min/1.73m2', '2024-01-20T00:00:00'],
          ['33914-3', 42, 'mL/min/1.73m2', '2024-07-15T00:00:00'],
          ['33914-3', 39, 'mL/min/1.73m2', '2025-01-10T00:00:00'],
          // Haemoglobin
          ['718-7', 125, 'g/L', '2024-01-20T00:00:00'],
          ['718-7', 118, 'g/L', '2025-01-10T00:00:00'],
          // HbA1c
          ['4548-4', 7.2, '%', '2025-01-10T00:00:00'],
          // ACR
          ['9318-7', 45, 'mg/mmol', '2025-01-10T00:00:00'],
          // Potassium
          ['2823-3', 5.1, 'mmol/L', '2025-01-10T00:00:00'],
        ],
      };
    }

    // Blood pressure
    if (aql.includes('blood_pressure')) {
      return {
        columns: [
          { name: 'systolic', path: '' },
          { name: 'diastolic', path: '' },
          { name: 'dt', path: '' },
        ],
        rows: [
          [145, 88, '2025-01-10T00:00:00'],
          [138, 82, '2024-07-15T00:00:00'],
        ],
      };
    }

    // Body weight
    if (aql.includes('body_weight')) {
      return {
        columns: [
          { name: 'val', path: '' },
          { name: 'units', path: '' },
          { name: 'dt', path: '' },
        ],
        rows: [[92, 'kg', '2025-01-10T00:00:00']],
      };
    }

    // Height
    if (aql.includes('height')) {
      return {
        columns: [
          { name: 'val', path: '' },
          { name: 'units', path: '' },
          { name: 'dt', path: '' },
        ],
        rows: [[175, 'cm', '2024-01-20T00:00:00']],
      };
    }

    // Diagnoses
    if (aql.includes('problem_diagnosis')) {
      return {
        columns: [
          { name: 'code', path: '' },
          { name: 'system', path: '' },
          { name: 'display', path: '' },
          { name: 'onset', path: '' },
        ],
        rows: [
          ['E11.9', 'ICD-10', 'Type 2 diabetes mellitus', '2018-06-01'],
          ['I10', 'ICD-10', 'Essential hypertension', '2020-03-15'],
          ['N18.3', 'ICD-10', 'Chronic kidney disease, stage 3', '2023-01-15'],
          ['M10.9', 'ICD-10', 'Gout, unspecified', '2021-05-10'],
        ],
      };
    }

    // Medications
    if (aql.includes('medication_order')) {
      return {
        columns: [
          { name: 'code', path: '' },
          { name: 'system', path: '' },
          { name: 'display', path: '' },
          { name: 'dt', path: '' },
        ],
        rows: [
          ['C09AA', 'ATC', 'ACE inhibitors', '2020-06-01T00:00:00'],
          ['C10AA', 'ATC', 'Statins', '2019-01-15T00:00:00'],
          ['A10BA', 'ATC', 'Metformin', '2018-07-01T00:00:00'],
        ],
      };
    }

    return { columns: [], rows: [] };
  };

  return { executor, calls };
}

// ---------------------------------------------------------------------------
// OpenEhrDataAdapter tests
// ---------------------------------------------------------------------------

describe('OpenEhrDataAdapter', () => {
  it('prefetches and caches lab results', async () => {
    const { executor } = createMockExecutor();
    const adapter = new OpenEhrDataAdapter();

    const attributes = new Set([
      'lab_bld_egfr', 'lab_bld_haemoglobin', 'lab_bld_hba1c', 'lab_ua_acr',
    ]);

    const result = await adapter.prefetch('ehr-123', executor, attributes);
    expect(result.queryCount).toBeGreaterThan(0);
    expect(result.totalRows).toBeGreaterThan(0);

    // Verify cached records
    const egfrRecords = adapter.getRecords(['lab_bld_egfr']);
    expect(egfrRecords).toHaveLength(5);
    expect(egfrRecords[egfrRecords.length - 1].val).toBe(39);

    const hbRecords = adapter.getRecords(['lab_bld_haemoglobin']);
    expect(hbRecords).toHaveLength(2);
    expect(hbRecords[1].val).toBe(118);

    const acrRecords = adapter.getRecords(['lab_ua_acr']);
    expect(acrRecords).toHaveLength(1);
    expect(acrRecords[0].val).toBe(45);
  });

  it('prefetches blood pressure (systolic + diastolic)', async () => {
    const { executor } = createMockExecutor();
    const adapter = new OpenEhrDataAdapter();

    await adapter.prefetch('ehr-123', executor, new Set(['obs_bp_systolic', 'obs_bp_diastolic']));

    const sys = adapter.getRecords(['obs_bp_systolic']);
    expect(sys).toHaveLength(2);
    expect(sys[0].val).toBe(145);

    const dia = adapter.getRecords(['obs_bp_diastolic']);
    expect(dia).toHaveLength(2);
    expect(dia[0].val).toBe(88);
  });

  it('prefetches weight and height', async () => {
    const { executor } = createMockExecutor();
    const adapter = new OpenEhrDataAdapter();

    await adapter.prefetch('ehr-123', executor, new Set(['obs_weight', 'obs_height']));

    expect(adapter.getRecords(['obs_weight'])[0].val).toBe(92);
    expect(adapter.getRecords(['obs_height'])[0].val).toBe(175);
  });

  it('prefetches diagnoses with ICD-10 codes', async () => {
    const { executor } = createMockExecutor();
    const adapter = new OpenEhrDataAdapter();

    await adapter.prefetch('ehr-123', executor, new Set(['icd_e11%', 'icd_i10']));

    // Exact match
    const htn = adapter.getRecords(['icd_i10']);
    expect(htn).toHaveLength(1);
    expect(htn[0].val).toBe(1);

    // Wildcard match (icd_e11% should match E11.9)
    const dm = adapter.getRecords(['icd_e11%']);
    expect(dm.length).toBeGreaterThanOrEqual(1);
  });

  it('prefetches medications with ATC codes', async () => {
    const { executor } = createMockExecutor();
    const adapter = new OpenEhrDataAdapter();

    await adapter.prefetch('ehr-123', executor, new Set(['rxnc_c09aa%', 'rxnc_c10aa%']));

    // Wildcard match
    const acei = adapter.getRecords(['rxnc_c09aa%']);
    expect(acei.length).toBeGreaterThanOrEqual(1);
    expect(acei[0].val).toBe(1);

    const statin = adapter.getRecords(['rxnc_c10aa%']);
    expect(statin.length).toBeGreaterThanOrEqual(1);
  });

  it('returns empty for unresolved attributes', async () => {
    const { executor } = createMockExecutor();
    const adapter = new OpenEhrDataAdapter();

    await adapter.prefetch('ehr-123', executor, new Set(['totally_unknown']));
    expect(adapter.getRecords(['totally_unknown'])).toHaveLength(0);
  });

  it('executes minimal queries (6 for a CKD scenario)', async () => {
    const { executor, calls } = createMockExecutor();
    const adapter = new OpenEhrDataAdapter();

    const attributes = new Set([
      'lab_bld_egfr', 'lab_bld_hb', 'lab_ua_acr', 'lab_bld_hba1c',
      'obs_bp_systolic', 'obs_weight', 'obs_height',
      'icd_e11%', 'icd_i10',
      'rxnc_c09aa%', 'rxnc_c10aa%',
    ]);

    const result = await adapter.prefetch('ehr-123', executor, attributes);
    // 6 queries: labs + BP + weight + height + diagnoses + medications
    expect(result.queryCount).toBe(6);
    expect(calls).toHaveLength(6);
  });
});

// ---------------------------------------------------------------------------
// End-to-end: parse ruleblock → openEHR adapter → evaluate
// ---------------------------------------------------------------------------

describe('end-to-end: ruleblock evaluation via openEHR', () => {
  it('evaluates a CKD staging rule against openEHR data', async () => {
    const { executor } = createMockExecutor();

    const parsed = parse([{
      name: 'ckd_check',
      text: `
        #define_ruleblock(ckd_check, { description: "CKD check via openEHR", is_active: 2 });
        egfr_last => eadv.lab_bld_egfr.val.last();
        egfr_count => eadv.lab_bld_egfr.dt.count();
        hb_last => eadv.lab_bld_haemoglobin.val.last();
        acr_last => eadv.lab_ua_acr.val.last();
        bp_sys => eadv.obs_bp_systolic.val.last();
        hba1c => eadv.lab_bld_hba1c.val.last();
        has_dm => eadv.[icd_e11%].dt.exists();
        has_htn => eadv.icd_i10.dt.exists();
        on_acei => eadv.[rxnc_c09aa%].dt.exists();
        ckd_stage :
          { egfr_last >= 90 => 1 },
          { egfr_last >= 60 => 2 },
          { egfr_last >= 45 => 3 },
          { egfr_last >= 30 => 4 },
          { egfr_last >= 15 => 5 },
          { => 6 };
        is_anaemic : { hb_last < 130 => 1 }, { => 0 };
      `,
      isActive: true,
    }]);

    // Prefetch using the openEHR adapter
    const adapter = new OpenEhrDataAdapter();

    const attributes = new Set([
      'lab_bld_egfr', 'lab_bld_haemoglobin', 'lab_ua_acr', 'lab_bld_hba1c',
      'obs_bp_systolic', 'icd_e11%', 'icd_i10', 'rxnc_c09aa%',
    ]);

    await adapter.prefetch('ehr-123', executor, attributes);

    // Evaluate
    const result = evaluate(parsed[0] as any, adapter);

    // Same clinical assertions as the FHIR adapter tests
    expect(result.egfr_last).toBe(39);
    expect(result.egfr_count).toBe(5);
    expect(result.hb_last).toBe(118);
    expect(result.acr_last).toBe(45);
    expect(result.bp_sys).toBe(145);
    expect(result.hba1c).toBe(7.2);
    expect(result.has_dm).toBe(1);
    expect(result.has_htn).toBe(1);
    expect(result.on_acei).toBe(1);
    expect(result.ckd_stage).toBe(4);  // eGFR 39 → stage 4
    expect(result.is_anaemic).toBe(1); // Hb 118 < 130
  });

  it('evaluates medication detection rule', async () => {
    const { executor } = createMockExecutor();

    const parsed = parse([{
      name: 'meds',
      text: `
        #define_ruleblock(meds, { description: "test", is_active: 2 });
        acei => eadv.[rxnc_c09aa%].dt.exists();
        arb  => eadv.[rxnc_c09ca%].dt.exists();
        statin => eadv.[rxnc_c10aa%].dt.exists();
        metformin => eadv.[rxnc_a10ba%].dt.exists();
        on_raas : { acei = 1 or arb = 1 => 1 }, { => 0 };
      `,
      isActive: true,
    }]);

    const adapter = new OpenEhrDataAdapter();
    await adapter.prefetch('ehr-123', executor, new Set([
      'rxnc_c09aa%', 'rxnc_c09ca%', 'rxnc_c10aa%', 'rxnc_a10ba%',
    ]));

    const result = evaluate(parsed[0] as any, adapter);

    expect(result.acei).toBe(1);
    expect(result.arb).toBe(0);   // Not in mock data
    expect(result.statin).toBe(1);
    expect(result.metformin).toBe(1);
    expect(result.on_raas).toBe(1);
  });

  it('evaluates BMI from weight and height', async () => {
    const { executor } = createMockExecutor();

    const parsed = parse([{
      name: 'obesity',
      text: `
        #define_ruleblock(obesity, { description: "test", is_active: 2 });
        ht => eadv.obs_height.val.lastdv();
        wt => eadv.obs_weight.val.lastdv();
        bmi : { ht_val > 0 and wt_val > 0 => round(wt_val / power(ht_val / 100, 2), 1) };
        is_obese : { bmi > 30 => 1 }, { => 0 };
      `,
      isActive: true,
    }]);

    const adapter = new OpenEhrDataAdapter();
    await adapter.prefetch('ehr-123', executor, new Set(['obs_weight', 'obs_height']));

    const result = evaluate(parsed[0] as any, adapter);

    expect(result.ht_val).toBe(175);
    expect(result.wt_val).toBe(92);
    expect(result.bmi).toBeCloseTo(30.0, 0);
    expect(result.is_obese).toBe(0); // BMI ~30, borderline
  });
});
