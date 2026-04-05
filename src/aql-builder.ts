/**
 * Build AQL (Archetype Query Language) queries from EADV attributes.
 *
 * Groups attributes by archetype/query pattern and produces minimal
 * AQL queries with IN clauses for code-based matching.
 */

import { ARCHETYPES, type QueryGroup, type ArchetypeMapping } from './archetype-map';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AqlQuery {
  /** Identifier for this query (used as cache key) */
  id: string;
  /** The AQL query string */
  aql: string;
  /** Query parameters (e.g., ehr_id, codes) */
  params: Record<string, string | string[]>;
  /** Which query group this serves */
  queryGroup: QueryGroup;
  /** Column names in the result set */
  columns: string[];
}

// ---------------------------------------------------------------------------
// AQL Templates
// ---------------------------------------------------------------------------

const AQL_LAB_ANALYTE = `
SELECT
  r/items[at0024]/value/defining_code/code_string as code,
  r/items[at0001]/value/magnitude as val,
  r/items[at0001]/value/units as units,
  c/context/start_time/value as dt
FROM EHR e
  CONTAINS COMPOSITION c
    CONTAINS OBSERVATION o[${ARCHETYPES.LAB_TEST_RESULT}]
      CONTAINS CLUSTER r[${ARCHETYPES.LAB_ANALYTE}]
WHERE e/ehr_id/value = $ehr_id
`.trim();

const AQL_BP = `
SELECT
  o/data[at0001]/events[at0006]/data[at0003]/items[at0004]/value/magnitude as systolic,
  o/data[at0001]/events[at0006]/data[at0003]/items[at0005]/value/magnitude as diastolic,
  o/data[at0001]/events[at0006]/time/value as dt
FROM EHR e
  CONTAINS OBSERVATION o[${ARCHETYPES.BLOOD_PRESSURE}]
WHERE e/ehr_id/value = $ehr_id
`.trim();

const AQL_BODY_WEIGHT = `
SELECT
  o/data[at0002]/events[at0003]/data[at0001]/items[at0004]/value/magnitude as val,
  o/data[at0002]/events[at0003]/data[at0001]/items[at0004]/value/units as units,
  o/data[at0002]/events[at0003]/time/value as dt
FROM EHR e
  CONTAINS OBSERVATION o[${ARCHETYPES.BODY_WEIGHT}]
WHERE e/ehr_id/value = $ehr_id
`.trim();

const AQL_HEIGHT = `
SELECT
  o/data[at0001]/events[at0002]/data[at0003]/items[at0004]/value/magnitude as val,
  o/data[at0001]/events[at0002]/data[at0003]/items[at0004]/value/units as units,
  o/data[at0001]/events[at0002]/time/value as dt
FROM EHR e
  CONTAINS OBSERVATION o[${ARCHETYPES.HEIGHT}]
WHERE e/ehr_id/value = $ehr_id
`.trim();

const AQL_HEART_RATE = `
SELECT
  o/data[at0002]/events[at0003]/data[at0001]/items[at0004]/value/magnitude as val,
  o/data[at0002]/events[at0003]/time/value as dt
FROM EHR e
  CONTAINS OBSERVATION o[${ARCHETYPES.PULSE}]
WHERE e/ehr_id/value = $ehr_id
`.trim();

const AQL_DIAGNOSIS = `
SELECT
  d/data[at0001]/items[at0002]/value/defining_code/code_string as code,
  d/data[at0001]/items[at0002]/value/defining_code/terminology_id/value as system,
  d/data[at0001]/items[at0002]/value/value as display,
  d/data[at0001]/items[at0077]/value/value as onset
FROM EHR e
  CONTAINS EVALUATION d[${ARCHETYPES.PROBLEM_DIAGNOSIS}]
WHERE e/ehr_id/value = $ehr_id
`.trim();

const AQL_MEDICATION = `
SELECT
  m/activities[at0001]/description[at0002]/items[at0070]/value/defining_code/code_string as code,
  m/activities[at0001]/description[at0002]/items[at0070]/value/defining_code/terminology_id/value as system,
  m/activities[at0001]/description[at0002]/items[at0070]/value/value as display,
  c/context/start_time/value as dt
FROM EHR e
  CONTAINS COMPOSITION c
    CONTAINS INSTRUCTION m[${ARCHETYPES.MEDICATION_ORDER}]
WHERE e/ehr_id/value = $ehr_id
`.trim();

// ---------------------------------------------------------------------------
// Query builder
// ---------------------------------------------------------------------------

/**
 * Build AQL queries from grouped archetype mappings.
 *
 * Groups LOINC codes into a single lab query with IN clause,
 * produces one query per vital sign archetype, and one each
 * for diagnoses and medications.
 *
 * @param mappings - Map of EADV attribute → ArchetypeMapping (from resolveToArchetype)
 * @param ehrId    - openEHR EHR ID (UUID)
 */
export function buildAqlQueries(
  mappings: Map<string, ArchetypeMapping>,
  ehrId: string
): AqlQuery[] {
  const queries: AqlQuery[] = [];

  // Group by query group
  const groups = new Map<QueryGroup, ArchetypeMapping[]>();
  for (const [, mapping] of mappings) {
    if (!groups.has(mapping.queryGroup)) {
      groups.set(mapping.queryGroup, []);
    }
    groups.get(mapping.queryGroup)!.push(mapping);
  }

  // --- Lab analytes (batched by LOINC codes) ---
  if (groups.has('lab_analyte')) {
    const labMappings = groups.get('lab_analyte')!;
    const codes = [...new Set(labMappings.map((m) => m.code!))];

    const codeList = codes.map((c) => `'${c}'`).join(', ');
    queries.push({
      id: 'lab_analytes',
      aql: `${AQL_LAB_ANALYTE}\n  AND r/items[at0024]/value/defining_code/code_string IN (${codeList})`,
      params: { ehr_id: ehrId },
      queryGroup: 'lab_analyte',
      columns: ['code', 'val', 'units', 'dt'],
    });
  }

  // --- Blood pressure ---
  if (groups.has('bp_systolic') || groups.has('bp_diastolic')) {
    queries.push({
      id: 'blood_pressure',
      aql: AQL_BP,
      params: { ehr_id: ehrId },
      queryGroup: 'bp_systolic', // serves both systolic and diastolic
      columns: ['systolic', 'diastolic', 'dt'],
    });
  }

  // --- Simple vital signs (one query each) ---
  const vitalQueries: Array<{ group: QueryGroup; id: string; aql: string; columns: string[] }> = [
    { group: 'body_weight', id: 'body_weight', aql: AQL_BODY_WEIGHT, columns: ['val', 'units', 'dt'] },
    { group: 'height', id: 'height', aql: AQL_HEIGHT, columns: ['val', 'units', 'dt'] },
    { group: 'heart_rate', id: 'heart_rate', aql: AQL_HEART_RATE, columns: ['val', 'dt'] },
  ];

  for (const vq of vitalQueries) {
    if (groups.has(vq.group)) {
      queries.push({
        id: vq.id,
        aql: vq.aql,
        params: { ehr_id: ehrId },
        queryGroup: vq.group,
        columns: vq.columns,
      });
    }
  }

  // --- Diagnoses (fetch all, filter client-side for wildcards) ---
  if (groups.has('diagnosis_icd') || groups.has('diagnosis_icpc')) {
    queries.push({
      id: 'diagnoses',
      aql: AQL_DIAGNOSIS,
      params: { ehr_id: ehrId },
      queryGroup: 'diagnosis_icd',
      columns: ['code', 'system', 'display', 'onset'],
    });
  }

  // --- Medications (fetch all, filter client-side for ATC wildcards) ---
  if (groups.has('medication_atc')) {
    queries.push({
      id: 'medications',
      aql: AQL_MEDICATION,
      params: { ehr_id: ehrId },
      queryGroup: 'medication_atc',
      columns: ['code', 'system', 'display', 'dt'],
    });
  }

  return queries;
}
