/**
 * OpenEhrDataAdapter — implements the Picorules DataAdapter interface
 * for openEHR Clinical Data Repositories.
 *
 * Resolves EADV attributes to AQL queries, executes them against an
 * openEHR REST API, and returns DataRecords for the evaluator.
 *
 * Usage:
 *   const adapter = new OpenEhrDataAdapter();
 *   await adapter.prefetch(ehrId, aqlExecutor, attributes);
 *   const result = evaluate(parsedRuleblock, adapter);
 */

import type { DataAdapter } from 'picorules-compiler-js-core';
import type { DataRecord } from 'picorules-compiler-js-core';
import { resolveToArchetype, LOINC_MAP, type ArchetypeMapping } from './archetype-map';
import { buildAqlQueries, type AqlQuery } from './aql-builder';
import type { AqlExecutor, AqlResultSet } from './aql-client';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface OpenEhrAdapterOptions {
  /** Custom EADV → ArchetypeMapping overrides */
  overrides?: Record<string, ArchetypeMapping>;
  /** Gender mapping (openEHR uses 'Male'/'Female' text, EADV uses 1/2) */
  genderMap?: Record<string, number>;
}

export interface PrefetchResult {
  /** Number of AQL queries executed */
  queryCount: number;
  /** Total rows fetched across all queries */
  totalRows: number;
  /** Per-query metrics */
  queries: Array<{ id: string; rowCount: number; durationMs: number }>;
  /** Total prefetch duration */
  durationMs: number;
}

// ---------------------------------------------------------------------------
// Adapter
// ---------------------------------------------------------------------------

export class OpenEhrDataAdapter implements DataAdapter {
  private cache = new Map<string, DataRecord[]>();
  private bpCache: Array<{ systolic: number; diastolic: number; dt: Date }> = [];
  private options: OpenEhrAdapterOptions;

  constructor(options?: OpenEhrAdapterOptions) {
    this.options = options ?? {};
  }

  /**
   * Pre-fetch all data needed for evaluation by executing AQL queries.
   *
   * Call this before passing the adapter to evaluate()/evaluateAll().
   *
   * @param ehrId      - openEHR EHR ID (UUID)
   * @param executor   - AQL execution function (from createAqlExecutor or mock)
   * @param attributes - Set of EADV attribute names the rules need
   */
  async prefetch(
    ehrId: string,
    executor: AqlExecutor,
    attributes: Set<string>
  ): Promise<PrefetchResult> {
    const start = Date.now();
    this.cache.clear();
    this.bpCache = [];

    // Resolve attributes to archetype mappings
    const mappings = new Map<string, ArchetypeMapping>();
    for (const att of attributes) {
      const mapping = resolveToArchetype(att);
      if (mapping) {
        mappings.set(att, mapping);
      }
    }

    // Build AQL queries
    const queries = buildAqlQueries(mappings, ehrId);

    // Execute all queries in parallel
    const queryMetrics: PrefetchResult['queries'] = [];
    const results = await Promise.all(
      queries.map(async (query) => {
        const qStart = Date.now();
        const resultSet = await executor(query.aql, query.params);
        const duration = Date.now() - qStart;
        queryMetrics.push({ id: query.id, rowCount: resultSet.rows.length, durationMs: duration });
        return { query, resultSet };
      })
    );

    // Parse results and populate cache
    for (const { query, resultSet } of results) {
      this.parseResultSet(query, resultSet, mappings);
    }

    return {
      queryCount: queries.length,
      totalRows: queryMetrics.reduce((sum, q) => sum + q.rowCount, 0),
      queries: queryMetrics,
      durationMs: Date.now() - start,
    };
  }

  /**
   * Get data records for the given attribute list.
   * Called by the Picorules evaluator for each FETCH statement.
   */
  getRecords(attributeList: string[]): DataRecord[] {
    const records: DataRecord[] = [];

    for (const att of attributeList) {
      const lower = att.toLowerCase();
      const baseAtt = lower.replace(/%$/, '');
      const isWildcard = lower.endsWith('%');

      // Direct cache hit (exact attribute)
      if (this.cache.has(lower)) {
        records.push(...this.cache.get(lower)!);
        continue;
      }

      // Blood pressure — special case (two values per row)
      if (baseAtt === 'obs_bp_systolic') {
        for (const bp of this.bpCache) {
          records.push({ val: bp.systolic, dt: bp.dt });
        }
        continue;
      }
      if (baseAtt === 'obs_bp_diastolic') {
        for (const bp of this.bpCache) {
          records.push({ val: bp.diastolic, dt: bp.dt });
        }
        continue;
      }

      // Wildcard matching for diagnosis/medication codes
      if (isWildcard) {
        for (const [key, recs] of this.cache) {
          if (key.startsWith(baseAtt)) {
            records.push(...recs);
          }
        }
        continue;
      }

      // Demographics
      if (this.cache.has(baseAtt)) {
        records.push(...this.cache.get(baseAtt)!);
      }
    }

    return records;
  }

  // ---------------------------------------------------------------------------
  // Result parsing
  // ---------------------------------------------------------------------------

  private parseResultSet(
    query: AqlQuery,
    resultSet: AqlResultSet,
    mappings: Map<string, ArchetypeMapping>
  ): void {
    const colIndex = new Map<string, number>();
    for (let i = 0; i < resultSet.columns.length; i++) {
      colIndex.set(resultSet.columns[i].name, i);
    }

    switch (query.id) {
      case 'lab_analytes':
        this.parseLabAnalytes(resultSet.rows, colIndex);
        break;
      case 'blood_pressure':
        this.parseBloodPressure(resultSet.rows, colIndex);
        break;
      case 'body_weight':
        this.parseSimpleVital('obs_weight', resultSet.rows, colIndex);
        break;
      case 'height':
        this.parseSimpleVital('obs_height', resultSet.rows, colIndex);
        break;
      case 'heart_rate':
        this.parseSimpleVital('obs_hr', resultSet.rows, colIndex);
        break;
      case 'diagnoses':
        this.parseDiagnoses(resultSet.rows, colIndex);
        break;
      case 'medications':
        this.parseMedications(resultSet.rows, colIndex);
        break;
    }
  }

  private parseLabAnalytes(rows: any[][], colIndex: Map<string, number>): void {
    const codeIdx = colIndex.get('code')!;
    const valIdx = colIndex.get('val')!;
    const dtIdx = colIndex.get('dt')!;

    // Build reverse map: LOINC code → EADV attribute names
    const codeToAtts = new Map<string, string[]>();
    for (const [att, loinc] of Object.entries(LOINC_MAP as Record<string, string>)) {
      if (!codeToAtts.has(loinc)) codeToAtts.set(loinc, []);
      codeToAtts.get(loinc)!.push(att);
    }

    for (const row of rows) {
      const code = String(row[codeIdx]);
      const val = row[valIdx] != null ? Number(row[valIdx]) : null;
      const dt = row[dtIdx] ? new Date(row[dtIdx]) : null;

      const record: DataRecord = { val, dt };

      // Cache under all matching EADV attribute names
      const atts = codeToAtts.get(code) ?? [];
      for (const att of atts) {
        if (!this.cache.has(att)) this.cache.set(att, []);
        this.cache.get(att)!.push(record);
      }
    }
  }

  private parseBloodPressure(rows: any[][], colIndex: Map<string, number>): void {
    const sysIdx = colIndex.get('systolic')!;
    const diaIdx = colIndex.get('diastolic')!;
    const dtIdx = colIndex.get('dt')!;

    for (const row of rows) {
      const systolic = row[sysIdx] != null ? Number(row[sysIdx]) : null;
      const diastolic = row[diaIdx] != null ? Number(row[diaIdx]) : null;
      const dt = row[dtIdx] ? new Date(row[dtIdx]) : null;

      if (systolic !== null && diastolic !== null && dt) {
        this.bpCache.push({ systolic, diastolic, dt });
      }
    }
  }

  private parseSimpleVital(attName: string, rows: any[][], colIndex: Map<string, number>): void {
    const valIdx = colIndex.get('val')!;
    const dtIdx = colIndex.get('dt')!;

    const records: DataRecord[] = [];
    for (const row of rows) {
      const val = row[valIdx] != null ? Number(row[valIdx]) : null;
      const dt = row[dtIdx] ? new Date(row[dtIdx]) : null;
      records.push({ val, dt });
    }
    this.cache.set(attName, records);
  }

  private parseDiagnoses(rows: any[][], colIndex: Map<string, number>): void {
    const codeIdx = colIndex.get('code')!;
    const systemIdx = colIndex.get('system')!;
    const onsetIdx = colIndex.get('onset')!;

    for (const row of rows) {
      const code = String(row[codeIdx] ?? '').toUpperCase();
      const system = String(row[systemIdx] ?? '').toLowerCase();
      const dt = row[onsetIdx] ? new Date(row[onsetIdx]) : null;
      const record: DataRecord = { val: 1, dt };

      // Determine EADV prefix from terminology system
      let prefix: string;
      if (system.includes('icd') || system.includes('ICD')) {
        prefix = 'icd_';
      } else if (system.includes('icpc') || system.includes('ICPC')) {
        prefix = 'icpc_';
      } else {
        // SNOMED or other — cache under the raw code
        prefix = 'dx_';
      }

      // Cache under the normalised key (e.g., "icd_e11.9")
      const key = `${prefix}${code.toLowerCase().replace(/\./g, '_')}`;
      if (!this.cache.has(key)) this.cache.set(key, []);
      this.cache.get(key)!.push(record);
    }
  }

  private parseMedications(rows: any[][], colIndex: Map<string, number>): void {
    const codeIdx = colIndex.get('code')!;
    const dtIdx = colIndex.get('dt')!;

    for (const row of rows) {
      const code = String(row[codeIdx] ?? '').toUpperCase();
      const dt = row[dtIdx] ? new Date(row[dtIdx]) : null;
      const record: DataRecord = { val: 1, dt };

      // Cache under ATC key (e.g., "rxnc_c09aa")
      const key = `rxnc_${code.toLowerCase()}`;
      if (!this.cache.has(key)) this.cache.set(key, []);
      this.cache.get(key)!.push(record);
    }
  }
}
