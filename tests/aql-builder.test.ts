import { describe, it, expect } from 'vitest';
import { resolveToArchetype, ARCHETYPES } from '../src/archetype-map';
import { buildAqlQueries } from '../src/aql-builder';
import type { ArchetypeMapping } from '../src/archetype-map';

function resolveMappings(attributes: string[]): Map<string, ArchetypeMapping> {
  const mappings = new Map<string, ArchetypeMapping>();
  for (const att of attributes) {
    const m = resolveToArchetype(att);
    if (m) mappings.set(att, m);
  }
  return mappings;
}

describe('buildAqlQueries', () => {
  const ehrId = 'test-ehr-123';

  it('builds a single lab query with IN clause for multiple LOINC codes', () => {
    const mappings = resolveMappings(['lab_bld_egfr', 'lab_bld_hb', 'lab_bld_hba1c']);
    const queries = buildAqlQueries(mappings, ehrId);

    const labQ = queries.find((q) => q.id === 'lab_analytes');
    expect(labQ).toBeDefined();
    expect(labQ!.aql).toContain('laboratory_test_result');
    expect(labQ!.aql).toContain('laboratory_test_analyte');
    expect(labQ!.aql).toContain("'33914-3'"); // eGFR
    expect(labQ!.aql).toContain("'718-7'");   // Hb
    expect(labQ!.aql).toContain("'4548-4'");  // HbA1c
    expect(labQ!.aql).toContain('IN (');
    expect(labQ!.params.ehr_id).toBe(ehrId);
  });

  it('builds blood pressure query for systolic or diastolic', () => {
    const mappings = resolveMappings(['obs_bp_systolic']);
    const queries = buildAqlQueries(mappings, ehrId);

    const bpQ = queries.find((q) => q.id === 'blood_pressure');
    expect(bpQ).toBeDefined();
    expect(bpQ!.aql).toContain('blood_pressure');
    expect(bpQ!.columns).toContain('systolic');
    expect(bpQ!.columns).toContain('diastolic');
  });

  it('builds separate vital sign queries', () => {
    const mappings = resolveMappings(['obs_weight', 'obs_height', 'obs_hr']);
    const queries = buildAqlQueries(mappings, ehrId);

    expect(queries.find((q) => q.id === 'body_weight')).toBeDefined();
    expect(queries.find((q) => q.id === 'height')).toBeDefined();
    expect(queries.find((q) => q.id === 'heart_rate')).toBeDefined();
  });

  it('builds diagnosis query for ICD codes', () => {
    const mappings = resolveMappings(['icd_e11%', 'icd_i10']);
    const queries = buildAqlQueries(mappings, ehrId);

    const dxQ = queries.find((q) => q.id === 'diagnoses');
    expect(dxQ).toBeDefined();
    expect(dxQ!.aql).toContain('problem_diagnosis');
  });

  it('builds medication query for ATC codes', () => {
    const mappings = resolveMappings(['rxnc_c09aa%', 'rxnc_c10aa%']);
    const queries = buildAqlQueries(mappings, ehrId);

    const medQ = queries.find((q) => q.id === 'medications');
    expect(medQ).toBeDefined();
    expect(medQ!.aql).toContain('medication_order');
  });

  it('produces minimal query set for a CKD scenario', () => {
    const mappings = resolveMappings([
      'lab_bld_egfr', 'lab_bld_hb', 'lab_ua_acr', 'lab_bld_hba1c',
      'obs_bp_systolic', 'obs_weight', 'obs_height',
      'icd_e11%', 'icd_i10', 'icd_n18%',
      'rxnc_c09aa%', 'rxnc_c10aa%',
    ]);

    const queries = buildAqlQueries(mappings, ehrId);

    // Should be: lab_analytes + blood_pressure + body_weight + height + diagnoses + medications = 6
    expect(queries).toHaveLength(6);

    const ids = queries.map((q) => q.id).sort();
    expect(ids).toEqual([
      'blood_pressure',
      'body_weight',
      'diagnoses',
      'height',
      'lab_analytes',
      'medications',
    ]);
  });

  it('deduplicates LOINC codes from aliased attributes', () => {
    // lab_bld_haemoglobin and lab_bld_hb both map to 718-7
    const mappings = resolveMappings(['lab_bld_haemoglobin', 'lab_bld_hb']);
    const queries = buildAqlQueries(mappings, ehrId);

    const labQ = queries.find((q) => q.id === 'lab_analytes');
    // Should have 718-7 only once in the IN clause
    const matches = labQ!.aql.match(/718-7/g);
    expect(matches).toHaveLength(1);
  });

  it('returns empty array when no attributes resolve', () => {
    const mappings = new Map<string, ArchetypeMapping>();
    const queries = buildAqlQueries(mappings, ehrId);
    expect(queries).toHaveLength(0);
  });
});
