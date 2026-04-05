import { describe, it, expect } from 'vitest';
import { resolveToArchetype } from '../src/archetype-map';

describe('resolveToArchetype', () => {
  // --- Lab results (LOINC) ---

  it('resolves eGFR to lab_analyte with LOINC code', () => {
    const m = resolveToArchetype('lab_bld_egfr');
    expect(m).not.toBeNull();
    expect(m!.queryGroup).toBe('lab_analyte');
    expect(m!.codeSystem).toBe('LOINC');
    expect(m!.code).toBe('33914-3');
  });

  it('resolves haemoglobin (both aliases)', () => {
    const m1 = resolveToArchetype('lab_bld_haemoglobin');
    const m2 = resolveToArchetype('lab_bld_hb');
    expect(m1!.code).toBe('718-7');
    expect(m2!.code).toBe('718-7');
  });

  it('resolves HbA1c', () => {
    const m = resolveToArchetype('lab_bld_hba1c');
    expect(m!.code).toBe('4548-4');
    expect(m!.queryGroup).toBe('lab_analyte');
  });

  it('resolves ACR', () => {
    const m = resolveToArchetype('lab_ua_acr');
    expect(m!.code).toBe('9318-7');
  });

  // --- Vitals ---

  it('resolves systolic BP', () => {
    const m = resolveToArchetype('obs_bp_systolic');
    expect(m!.queryGroup).toBe('bp_systolic');
  });

  it('resolves diastolic BP', () => {
    const m = resolveToArchetype('obs_bp_diastolic');
    expect(m!.queryGroup).toBe('bp_diastolic');
  });

  it('resolves weight', () => {
    expect(resolveToArchetype('obs_weight')!.queryGroup).toBe('body_weight');
  });

  it('resolves height', () => {
    expect(resolveToArchetype('obs_height')!.queryGroup).toBe('height');
  });

  it('resolves heart rate', () => {
    expect(resolveToArchetype('obs_hr')!.queryGroup).toBe('heart_rate');
  });

  // --- ICD-10 diagnoses ---

  it('resolves ICD-10 code', () => {
    const m = resolveToArchetype('icd_e11');
    expect(m!.queryGroup).toBe('diagnosis_icd');
    expect(m!.codeSystem).toBe('ICD10');
    expect(m!.code).toBe('E11');
  });

  it('resolves ICD-10 with subcode (underscore to dot)', () => {
    const m = resolveToArchetype('icd_n18_3');
    expect(m!.code).toBe('N18.3');
  });

  it('handles ICD-10 wildcards', () => {
    const m = resolveToArchetype('icd_e11%');
    expect(m!.code).toBe('E11');
    expect(m!.isWildcard).toBe(true);
  });

  // --- ICPC-2 diagnoses ---

  it('resolves ICPC-2 code', () => {
    const m = resolveToArchetype('icpc_k86005');
    expect(m!.queryGroup).toBe('diagnosis_icpc');
    expect(m!.codeSystem).toBe('ICPC2');
    expect(m!.code).toBe('K86005');
  });

  // --- ATC medications ---

  it('resolves ATC code', () => {
    const m = resolveToArchetype('rxnc_c09aa');
    expect(m!.queryGroup).toBe('medication_atc');
    expect(m!.codeSystem).toBe('ATC');
    expect(m!.code).toBe('C09AA');
  });

  it('handles ATC wildcards', () => {
    const m = resolveToArchetype('rxnc_c09aa%');
    expect(m!.code).toBe('C09AA');
    expect(m!.isWildcard).toBe(true);
  });

  // --- Demographics ---

  it('resolves gender', () => {
    expect(resolveToArchetype('dmg_gender')!.queryGroup).toBe('demographic');
  });

  it('resolves DOB', () => {
    expect(resolveToArchetype('dmg_dob')!.queryGroup).toBe('demographic');
  });

  // --- Unknown ---

  it('returns null for unknown attributes', () => {
    expect(resolveToArchetype('totally_unknown')).toBeNull();
  });
});
