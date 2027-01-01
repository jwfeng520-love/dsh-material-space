/**
 * Per-session artifact cache and its optional on-disk snapshot.
 *
 * Only artifact candidates (path, source, optional description) and the
 * "finalized" flag are stored; file contents, filesystem metadata and absolute
 * paths never leave the local Host.
 */
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

export const SESSION_CACHE_VERSION = 1

/**
 * Create an empty mutable cache owned by one Host plugin instance.
 * @returns {{ sessions: Map<string, { finalized: boolean, candidates: Array<Record<string, string>> }>, dirty: boolean }}
 */
export function createSessionCache() {
  return { sessions: new Map(), dirty: false }
}

/**
 * Forget every cached session so the next build re-reads all logs.
 * @param {{ sessions: Map<string, unknown>, dirty: boolean }} cache
 */
export function clearSessionCache(cache) {
  cache.sessions.clear()
  cache.dirty = true
}

function validCandidate(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  if (typeof value.path !== 'string' || !path.isAbsolute(value.path)) return null
  if (value.source !== 'presented' && value.source !== 'mutation' && value.source !== 'generated') return null
  const candidate = { path: value.path, source: value.source }
  if (typeof value.description === 'string' && value.description.length > 0) candidate.description = value.description
  return candidate
}

/**
 * Read a persisted cache snapshot. A missing, malformed, or older-version file
 * yields an empty cache; this function never rejects.
 * @param {string} file absolute cache file path
 * @returns {Promise<{ sessions: Map<string, { finalized: boolean, candidates: Array<Record<string, string>> }>, dirty: boolean }>}
 */
export async function readSessionCache(file) {
  const cache = createSessionCache()
  let parsed
  try {
    parsed = JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return cache
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return cache
  if (parsed.version !== SESSION_CACHE_VERSION) return cache
  if (typeof parsed.sessions !== 'object' || parsed.sessions === null || Array.isArray(parsed.sessions)) return cache
  for (const [id, entry] of Object.entries(parsed.sessions)) {
    if (typeof id !== 'string' || id.length === 0) continue
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue
    if (typeof entry.finalized !== 'boolean' || !Array.isArray(entry.candidates)) continue
    const candidates = []
    for (const raw of entry.candidates) {
      const candidate = validCandidate(raw)
      if (candidate !== null) candidates.push(candidate)
    }
    cache.sessions.set(id, { finalized: entry.finalized, candidates })
  }
  return cache
}

/**
 * Atomically persist one cache snapshot (0600, temp file + rename).
 * @param {string} file absolute cache file path
 * @param {{ sessions: Map<string, { finalized: boolean, candidates: Array<Record<string, string>> }> }} cache
 */
export async function writeSessionCache(file, cache) {
  const sessions = {}
  for (const [id, entry] of cache.sessions) {
    sessions[id] = {
      finalized: entry.finalized,
      candidates: entry.candidates.map((candidate) => ({
        path: candidate.path,
        source: candidate.source,
        ...(candidate.description === undefined ? {} : { description: candidate.description }),
      })),
    }
  }
  const body = JSON.stringify({ version: SESSION_CACHE_VERSION, sessions })
  await mkdir(path.dirname(file), { recursive: true })
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`
  try {
    await writeFile(temporary, body, { encoding: 'utf8', mode: 0o600 })
    await rename(temporary, file)
  } catch (error) {
    try { await rm(temporary, { force: true }) } catch { /* best-effort cleanup */ }
    throw error
  }
}
