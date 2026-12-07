import { checkMongoClusters } from './mongodb.js';
import { checkSupabaseProjects } from './supabase.js';
import { printReport } from './logger.js';

/**
 * Executes the keepalive checks across all configured MongoDB and Supabase targets.
 *
 * @param {object} [options]
 * @param {NodeJS.ProcessEnv} [options.env]
 * @param {typeof import('mongodb').MongoClient} [options.MongoClientClass]
 * @param {typeof fetch} [options.fetchImpl]
 * @param {number} [options.timeoutMs]
 * @param {(line: string) => void} [options.out]
 * @returns {Promise<{ exitCode: number, summary: { total: number, successful: number, failed: number, status: string } }>}
 */
export async function runKeepalive({
  env = process.env,
  MongoClientClass,
  fetchImpl,
  timeoutMs,
  out = console.log,
} = {}) {
  const startedAt = new Date();
  const startMs = performance.now();

  const rawMongo = env.MONGODB_URIS;
  const rawSupabase = env.SUPABASE_PROJECTS;

  const hasMongo = typeof rawMongo === 'string' && rawMongo.trim().length > 0;
  const hasSupabase = typeof rawSupabase === 'string' && rawSupabase.trim().length > 0;

  const configErrors = [];
  if (!hasMongo && !hasSupabase) {
    configErrors.push('Neither MONGODB_URIS nor SUPABASE_PROJECTS is configured.');
  }

  const [mongoResults, supabaseOutcome] = await Promise.all([
    hasMongo ? checkMongoClusters(rawMongo, { MongoClientClass, timeoutMs }) : Promise.resolve([]),
    hasSupabase
      ? checkSupabaseProjects(rawSupabase, { fetchImpl, timeoutMs })
      : Promise.resolve({ results: [] }),
  ]);

  if (supabaseOutcome.configError) {
    configErrors.push(supabaseOutcome.configError);
  }

  const durationMs = performance.now() - startMs;
  const summary = printReport(
    {
      startedAt,
      durationMs,
      mongoResults,
      supabaseResults: supabaseOutcome.results,
      configErrors,
    },
    out
  );

  const exitCode = summary.failed > 0 || configErrors.length > 0 || summary.total === 0 ? 1 : 0;
  return { exitCode, summary };
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isDirectExecution) {
  const { exitCode } = await runKeepalive();
  process.exitCode = exitCode;
}
