import { MongoClient } from 'mongodb';
import { redactSecrets } from './logger.js';

const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * Parses and validates newline-separated MongoDB connection URIs.
 * Never returns raw URIs in display metadata.
 *
 * @param {string | undefined} rawUris
 * @returns {Array<{ name: string, uri?: string, error?: string }>}
 */
export function parseMongoUris(rawUris) {
  if (!rawUris || typeof rawUris !== 'string') {
    return [];
  }

  const lines = rawUris
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  return lines.map((uri, index) => {
    const labelPrefix = `Cluster #${index + 1}`;
    try {
      const parsed = new URL(uri);
      if (parsed.protocol !== 'mongodb:' && parsed.protocol !== 'mongodb+srv:') {
        return {
          name: labelPrefix,
          error: 'Invalid MongoDB URI protocol (expected mongodb:// or mongodb+srv://)',
        };
      }
      if (!parsed.hostname) {
        return {
          name: labelPrefix,
          error: 'MongoDB URI is missing a hostname',
        };
      }

      const dbPath = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
      return {
        name: `${labelPrefix} (${parsed.hostname}${dbPath})`,
        uri,
      };
    } catch {
      return {
        name: labelPrefix,
        error: 'Malformed MongoDB connection string',
      };
    }
  });
}

/**
 * Pings a single MongoDB cluster and guarantees client cleanup.
 *
 * @param {{ name: string, uri?: string, error?: string }} entry
 * @param {object} [options]
 * @param {typeof MongoClient} [options.MongoClientClass]
 * @param {number} [options.timeoutMs]
 * @returns {Promise<{ name: string, ok: boolean, durationMs: number, error?: string }>}
 */
export async function pingMongoCluster(
  entry,
  { MongoClientClass = MongoClient, timeoutMs = DEFAULT_TIMEOUT_MS } = {}
) {
  const start = performance.now();

  if (entry.error || !entry.uri) {
    return {
      name: entry.name,
      ok: false,
      durationMs: performance.now() - start,
      error: entry.error || 'Missing MongoDB URI',
    };
  }

  let client;
  try {
    client = new MongoClientClass(entry.uri, {
      connectTimeoutMS: timeoutMs,
      serverSelectionTimeoutMS: timeoutMs,
      socketTimeoutMS: timeoutMs,
    });
    await client.connect();
    await client.db('admin').command({ ping: 1 });
    return {
      name: entry.name,
      ok: true,
      durationMs: performance.now() - start,
    };
  } catch (err) {
    return {
      name: entry.name,
      ok: false,
      durationMs: performance.now() - start,
      error: redactSecrets(err),
    };
  } finally {
    if (client) {
      try {
        await client.close();
      } catch {
        // Ignore close errors to avoid masking the primary check outcome.
      }
    }
  }
}

/**
 * Checks all configured MongoDB Atlas clusters sequentially or independently.
 * Failures are isolated per cluster so every cluster is attempted.
 *
 * @param {string | undefined} rawUris
 * @param {object} [options]
 * @param {typeof MongoClient} [options.MongoClientClass]
 * @param {number} [options.timeoutMs]
 * @returns {Promise<Array<{ name: string, ok: boolean, durationMs: number, error?: string }>>}
 */
export async function checkMongoClusters(rawUris, options = {}) {
  const entries = parseMongoUris(rawUris);
  const results = [];

  for (const entry of entries) {
    results.push(await pingMongoCluster(entry, options));
  }

  return results;
}
