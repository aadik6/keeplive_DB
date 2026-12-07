import { redactSecrets } from './logger.js';

const DEFAULT_TIMEOUT_MS = 10_000;
const KEEPALIVE_RPC_PATH = '/rest/v1/rpc/keepalive_ping';

/**
 * Parses and validates the SUPABASE_PROJECTS JSON configuration.
 *
 * @param {string | undefined} rawJson
 * @returns {{ projects: Array<{ name: string, url?: string, key?: string, error?: string }>, configError?: string }}
 */
export function parseSupabaseProjects(rawJson) {
  if (!rawJson || typeof rawJson !== 'string' || rawJson.trim().length === 0) {
    return { projects: [] };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      projects: [],
      configError: 'SUPABASE_PROJECTS is not valid JSON.',
    };
  }

  if (!Array.isArray(parsed)) {
    return {
      projects: [],
      configError: 'SUPABASE_PROJECTS must be a JSON array of project objects.',
    };
  }

  const projects = parsed.map((item, index) => {
    const fallbackName = `Supabase Project #${index + 1}`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return {
        name: fallbackName,
        error: 'Project entry must be a JSON object',
      };
    }

    const name = typeof item.name === 'string' && item.name.trim().length > 0
      ? item.name.trim()
      : fallbackName;

    if (typeof item.name !== 'string' || item.name.trim().length === 0) {
      return { name, error: 'Missing or invalid project name' };
    }

    if (typeof item.url !== 'string' || item.url.trim().length === 0) {
      return { name, error: 'Missing or invalid project URL' };
    }

    let normalizedUrl;
    try {
      const parsedUrl = new URL(item.url.trim());
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        return { name, error: 'Project URL must use https:// or http://' };
      }
      if (parsedUrl.username || parsedUrl.password) {
        return { name, error: 'Project URL must not contain embedded credentials' };
      }
      normalizedUrl = parsedUrl.origin;
    } catch {
      return { name, error: 'Malformed project URL' };
    }

    if (typeof item.key !== 'string' || item.key.trim().length === 0) {
      return { name, error: 'Missing or invalid API key' };
    }

    return {
      name,
      url: normalizedUrl,
      key: item.key.trim(),
    };
  });

  return { projects };
}

/**
 * Sends a keepalive RPC POST request to a single Supabase project.
 *
 * @param {{ name: string, url?: string, key?: string, error?: string }} project
 * @param {object} [options]
 * @param {typeof fetch} [options.fetchImpl]
 * @param {number} [options.timeoutMs]
 * @returns {Promise<{ name: string, ok: boolean, durationMs: number, error?: string }>}
 */
export async function pingSupabaseProject(
  project,
  { fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = {}
) {
  const start = performance.now();

  if (project.error || !project.url || !project.key) {
    return {
      name: project.name,
      ok: false,
      durationMs: performance.now() - start,
      error: project.error || 'Incomplete project configuration',
    };
  }

  const endpoint = `${project.url}${KEEPALIVE_RPC_PATH}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers = {
      apikey: project.key,
      'Content-Type': 'application/json',
    };

    // New sb_publishable_* keys are opaque tokens (not JWTs) and should only be sent via apikey.
    // Legacy anon JWTs (eyJ...) are also sent as Bearer tokens.
    if (!project.key.startsWith('sb_publishable_')) {
      headers.Authorization = `Bearer ${project.key}`;
    }

    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        name: project.name,
        ok: false,
        durationMs: performance.now() - start,
        error: `HTTP ${response.status} ${response.statusText}`.trim(),
      };
    }

    return {
      name: project.name,
      ok: true,
      durationMs: performance.now() - start,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      name: project.name,
      ok: false,
      durationMs: performance.now() - start,
      error: isAbort ? `Request timed out after ${timeoutMs}ms` : redactSecrets(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks all configured Supabase projects, isolating failures per project.
 *
 * @param {string | undefined} rawJson
 * @param {object} [options]
 * @param {typeof fetch} [options.fetchImpl]
 * @param {number} [options.timeoutMs]
 * @returns {Promise<{ results: Array<{ name: string, ok: boolean, durationMs: number, error?: string }>, configError?: string }>}
 */
export async function checkSupabaseProjects(rawJson, options = {}) {
  const { projects, configError } = parseSupabaseProjects(rawJson);
  if (configError) {
    return { results: [], configError };
  }

  const results = [];
  for (const project of projects) {
    results.push(await pingSupabaseProject(project, options));
  }

  return { results };
}
