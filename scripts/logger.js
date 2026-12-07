/**
 * Redacts potential credentials, URIs, and bearer tokens from error messages.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function redactSecrets(value) {
  const message = value instanceof Error ? value.message : String(value ?? 'Unknown error');

  return message
    .replace(/(mongodb(?:\+srv)?:\/\/)([^@\s/]+@)/gi, '$1***:***@')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]')
    .replace(/(apikey["':\s=]+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]');
}

/**
 * Formats duration in milliseconds into a human-readable string.
 *
 * @param {number} durationMs
 * @returns {string}
 */
export function formatDuration(durationMs) {
  if (durationMs < 1000) {
    return `${Math.round(durationMs)}ms`;
  }
  return `${(durationMs / 1000).toFixed(2)}s`;
}

/**
 * Determines the overall execution status from counts and configuration errors.
 *
 * @param {object} params
 * @param {number} params.total
 * @param {number} params.successful
 * @param {number} params.failed
 * @param {boolean} [params.hasConfigError]
 * @returns {string}
 */
export function resolveStatus({ total, successful, failed, hasConfigError = false }) {
  if (hasConfigError && total === 0) {
    return 'CONFIGURATION ERROR';
  }
  if (total === 0) {
    return 'NO TARGETS';
  }
  if (failed === 0 && !hasConfigError) {
    return 'SUCCESS';
  }
  if (successful > 0) {
    return 'PARTIAL FAILURE';
  }
  return 'FAILURE';
}

/**
 * Prints a section of individual database check results.
 *
 * @param {string} title
 * @param {Array<{ name: string, ok: boolean, durationMs?: number, error?: string }>} results
 * @param {(line: string) => void} out
 */
function printSection(title, results, out) {
  if (results.length === 0) {
    return;
  }

  out('');
  out(`${title}:`);
  for (const result of results) {
    const badge = result.ok ? '[OK]' : '[FAIL]';
    const timing = typeof result.durationMs === 'number' ? ` (${formatDuration(result.durationMs)})` : '';
    const detail = !result.ok && result.error ? ` - ${redactSecrets(result.error)}` : '';
    out(`${badge} ${result.name}${timing}${detail}`);
  }
}

/**
 * Prints the full keepalive execution report to stdout (or a custom writer).
 *
 * @param {object} report
 * @param {Date} report.startedAt
 * @param {number} report.durationMs
 * @param {Array<{ name: string, ok: boolean, durationMs?: number, error?: string }>} report.mongoResults
 * @param {Array<{ name: string, ok: boolean, durationMs?: number, error?: string }>} report.supabaseResults
 * @param {string[]} [report.configErrors]
 * @param {(line: string) => void} [out]
 * @returns {{ total: number, successful: number, failed: number, status: string }}
 */
export function printReport(
  { startedAt, durationMs, mongoResults, supabaseResults, configErrors = [] },
  out = console.log
) {
  const allResults = [...mongoResults, ...supabaseResults];
  const total = allResults.length;
  const successful = allResults.filter((r) => r.ok).length;
  const failed = total - successful;
  const status = resolveStatus({
    total,
    successful,
    failed,
    hasConfigError: configErrors.length > 0,
  });

  out('DATABASE KEEPALIVE');
  out('================================');
  out(`Started: ${startedAt.toISOString()}`);
  out('');
  out(`MongoDB clusters: ${mongoResults.length}`);
  out(`Supabase projects: ${supabaseResults.length}`);

  if (configErrors.length > 0) {
    out('');
    out('Configuration Errors:');
    for (const err of configErrors) {
      out(`[ERROR] ${redactSecrets(err)}`);
    }
  }

  printSection('MongoDB Atlas', mongoResults, out);
  printSection('Supabase', supabaseResults, out);

  out('');
  out('================================');
  out(`Total: ${total}`);
  out(`Successful: ${successful}`);
  out(`Failed: ${failed}`);
  out(`Duration: ${formatDuration(durationMs)}`);
  out(`Status: ${status}`);

  return { total, successful, failed, status };
}
