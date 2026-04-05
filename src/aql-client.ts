/**
 * Execute AQL queries against an openEHR REST API and parse the results.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** openEHR AQL ResultSet as returned by POST /v1/query/aql */
export interface AqlResultSet {
  columns: Array<{ name: string; path: string }>;
  rows: any[][];
}

/** A function that executes an AQL query and returns the ResultSet. */
export type AqlExecutor = (aql: string, params: Record<string, string | string[]>) => Promise<AqlResultSet>;

// ---------------------------------------------------------------------------
// Default AQL executor (openEHR REST API)
// ---------------------------------------------------------------------------

/**
 * Create an AQL executor that calls the openEHR REST API.
 *
 * @param baseUrl - openEHR CDR base URL (e.g., "https://ehrbase.example.com/ehrbase/rest/openehr/v1")
 * @param auth    - Authorization header value (e.g., "Basic ..." or "Bearer ...")
 */
export function createAqlExecutor(baseUrl: string, auth?: string): AqlExecutor {
  return async (aql: string, params: Record<string, string | string[]>): Promise<AqlResultSet> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
    if (auth) headers['Authorization'] = auth;

    const url = `${baseUrl.replace(/\/$/, '')}/query/aql`;
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        q: aql,
        query_parameters: params,
      }),
    });

    if (!resp.ok) {
      const body = await resp.text();
      throw new Error(`AQL query failed (${resp.status}): ${body}`);
    }

    const result = await resp.json();
    return {
      columns: result.columns ?? [],
      rows: result.rows ?? [],
    };
  };
}
