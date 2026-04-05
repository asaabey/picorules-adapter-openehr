/**
 * Maps EADV attribute prefixes to openEHR archetype IDs, AQL containment
 * paths, and value extraction paths.
 *
 * The same LOINC/ICD-10/ATC code systems used by the FHIR adapter apply
 * here — only the transport (AQL vs FHIR Search) changes.
 */

// ---------------------------------------------------------------------------
// openEHR Archetype IDs (international CKM published archetypes)
// ---------------------------------------------------------------------------

export const ARCHETYPES = {
  LAB_TEST_RESULT:  'openEHR-EHR-OBSERVATION.laboratory_test_result.v1',
  LAB_ANALYTE:      'openEHR-EHR-CLUSTER.laboratory_test_analyte.v1',
  BLOOD_PRESSURE:   'openEHR-EHR-OBSERVATION.blood_pressure.v2',
  BODY_WEIGHT:      'openEHR-EHR-OBSERVATION.body_weight.v2',
  HEIGHT:           'openEHR-EHR-OBSERVATION.height.v2',
  PROBLEM_DIAGNOSIS:'openEHR-EHR-EVALUATION.problem_diagnosis.v1',
  MEDICATION_ORDER: 'openEHR-EHR-INSTRUCTION.medication_order.v3',
  PULSE:            'openEHR-EHR-OBSERVATION.pulse.v2',
  BODY_TEMPERATURE: 'openEHR-EHR-OBSERVATION.body_temperature.v2',
  RESPIRATION:      'openEHR-EHR-OBSERVATION.respiration.v2',
  PULSE_OXIMETRY:   'openEHR-EHR-OBSERVATION.pulse_oximetry.v1',
  BMI:              'openEHR-EHR-OBSERVATION.body_mass_index.v2',
  WAIST_CIRC:       'openEHR-EHR-OBSERVATION.waist_circumference.v2',
} as const;

// ---------------------------------------------------------------------------
// AQL path fragments for value/date extraction within each archetype
// ---------------------------------------------------------------------------

/** Describes how to extract data from an openEHR archetype via AQL. */
export interface ArchetypeMapping {
  /** The archetype query group this attribute belongs to */
  queryGroup: QueryGroup;
  /** For lab analytes: the code system (LOINC, etc.) */
  codeSystem?: string;
  /** For lab analytes: the LOINC/SNOMED code */
  code?: string;
  /** Whether the code match is a prefix (wildcard) */
  isWildcard?: boolean;
}

export type QueryGroup =
  | 'lab_analyte'       // LOINC-coded lab results via laboratory_test_analyte
  | 'bp_systolic'       // Blood pressure — systolic
  | 'bp_diastolic'      // Blood pressure — diastolic
  | 'body_weight'       // Body weight
  | 'height'            // Height/length
  | 'bmi'               // BMI
  | 'heart_rate'        // Pulse/heart rate
  | 'temperature'       // Body temperature
  | 'resp_rate'         // Respiratory rate
  | 'spo2'              // Pulse oximetry
  | 'waist_circ'        // Waist circumference
  | 'diagnosis_icd'     // ICD-10 coded diagnoses
  | 'diagnosis_icpc'    // ICPC-2 coded diagnoses
  | 'medication_atc'    // ATC-coded medication orders
  | 'demographic'       // Patient demographics (gender, DOB)
  | 'smoking_status';   // Smoking status observation

// ---------------------------------------------------------------------------
// LOINC map (shared with FHIR adapter — same codes)
// ---------------------------------------------------------------------------

export const LOINC_MAP: Record<string, string> = {
  'lab_bld_egfr':              '33914-3',
  'lab_bld_egfr_c':            '33914-3',
  'lab_bld_creatinine':        '2160-0',
  'lab_bld_urea':              '3094-0',
  'lab_bld_cystatin_c':        '33863-2',
  'lab_ua_acr':                '9318-7',
  'lab_ua_pcr':                '2890-2',
  'lab_ua_protein':            '5804-0',
  'lab_ua_rbc':                '30391-8',
  'lab_ua_wbc':                '5821-4',
  'lab_ua_leucocytes':         '5821-4',
  'lab_bld_haemoglobin':       '718-7',
  'lab_bld_hb':                '718-7',
  'lab_bld_wbc':               '6690-2',
  'lab_bld_platelet':          '777-3',
  'lab_bld_rbc':               '789-8',
  'lab_bld_ferritin':          '2276-4',
  'lab_bld_iron':              '2498-4',
  'lab_bld_transferrin_sat':   '2502-3',
  'lab_bld_hba1c':             '4548-4',
  'lab_bld_hba1c_ngsp':        '4548-4',
  'lab_bld_hba1c_ifcc':        '59261-8',
  'lab_bld_glucose':           '2339-0',
  'lab_bld_glucose_fasting':   '1558-6',
  'lab_bld_cholesterol_total': '2093-3',
  'lab_bld_cholesterol_hdl':   '2085-9',
  'lab_bld_cholesterol_ldl':   '2089-1',
  'lab_bld_cholesterol_tg':    '2571-8',
  'lab_bld_cholesterol':       '2093-3',
  'lab_bld_ldl':               '2089-1',
  'lab_bld_hdl':               '2085-9',
  'lab_bld_triglycerides':     '2571-8',
  'lab_bld_potassium':         '2823-3',
  'lab_bld_sodium':            '2951-2',
  'lab_bld_calcium':           '17861-6',
  'lab_bld_calcium_corrected': '29265-6',
  'lab_bld_phosphate':         '2777-1',
  'lab_bld_magnesium':         '19123-9',
  'lab_bld_bicarbonate':       '1963-8',
  'lab_bld_chloride':          '2075-0',
  'lab_bld_alt':               '1742-6',
  'lab_bld_ast':               '1920-8',
  'lab_bld_alp':               '6768-6',
  'lab_bld_ggt':               '2324-2',
  'lab_bld_bilirubin':         '1975-2',
  'lab_bld_albumin':           '1751-7',
  'lab_bld_total_protein':     '2885-2',
  'lab_bld_tsh':               '3016-3',
  'lab_bld_t4':                '3026-2',
  'lab_bld_t3':                '3053-6',
  'lab_bld_inr':               '6301-6',
  'lab_bld_aptt':              '3173-2',
  'lab_bld_crp':               '1988-5',
  'lab_bld_esr':               '4537-7',
  'lab_bld_pth':               '2731-8',
  'lab_bld_vitd':              '1989-3',
  'lab_bld_urate':             '3084-1',
  'lab_bld_mcv':               '787-2',
};

// ---------------------------------------------------------------------------
// Resolve an EADV attribute to an archetype mapping
// ---------------------------------------------------------------------------

/**
 * Resolve an EADV attribute name to its openEHR archetype mapping.
 *
 * Uses the same terminology codes as the FHIR adapter — the code systems
 * are shared, only the query transport differs.
 */
export function resolveToArchetype(att: string): ArchetypeMapping | null {
  const lower = att.toLowerCase().replace(/%$/, '');
  const isWildcard = att.endsWith('%');

  // Lab results (LOINC)
  if (lower in LOINC_MAP) {
    return {
      queryGroup: 'lab_analyte',
      codeSystem: 'LOINC',
      code: LOINC_MAP[lower],
      isWildcard,
    };
  }

  // Vitals — direct archetype mapping
  if (lower === 'obs_bp_systolic')  return { queryGroup: 'bp_systolic' };
  if (lower === 'obs_bp_diastolic') return { queryGroup: 'bp_diastolic' };
  if (lower === 'obs_weight')       return { queryGroup: 'body_weight' };
  if (lower === 'obs_height')       return { queryGroup: 'height' };
  if (lower === 'obs_bmi')          return { queryGroup: 'bmi' };
  if (lower === 'obs_hr')           return { queryGroup: 'heart_rate' };
  if (lower === 'obs_temperature')  return { queryGroup: 'temperature' };
  if (lower === 'obs_resp_rate')    return { queryGroup: 'resp_rate' };
  if (lower === 'obs_spo2')         return { queryGroup: 'spo2' };
  if (lower === 'obs_waist_circ')   return { queryGroup: 'waist_circ' };

  // ICD-10 diagnoses
  if (lower.startsWith('icd_')) {
    const code = lower.substring(4).toUpperCase().replace(/_/g, '.');
    return {
      queryGroup: 'diagnosis_icd',
      codeSystem: 'ICD10',
      code,
      isWildcard,
    };
  }

  // ICPC-2 diagnoses
  if (lower.startsWith('icpc_')) {
    const code = lower.substring(5).toUpperCase();
    return {
      queryGroup: 'diagnosis_icpc',
      codeSystem: 'ICPC2',
      code,
      isWildcard,
    };
  }

  // ATC medications
  if (lower.startsWith('rxnc_')) {
    const code = lower.substring(5).toUpperCase();
    return {
      queryGroup: 'medication_atc',
      codeSystem: 'ATC',
      code,
      isWildcard,
    };
  }

  // Demographics
  if (lower === 'dmg_gender' || lower === 'dmg_dob') {
    return { queryGroup: 'demographic' };
  }

  // Smoking status
  if (lower.startsWith('status_smoking')) {
    return { queryGroup: 'smoking_status' };
  }

  return null;
}
