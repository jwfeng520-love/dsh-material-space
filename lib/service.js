/**
 * Host-side material index: durable Session records plus the generator output
 * folders are folded into one flat, read-only list of existing regular files.
 */
import { readdir, lstat } from 'node:fs/promises'
import path from 'node:path'
import {
  CATEGORIES,
  artifactId,
  categoryOf,
  collectEventArtifacts,
  extensionOf,
} from './artifacts.js'
import { createSessionCache } from './session-cache.js'

/** Generated media folders created by the image/video generator plugins. */
const GENERATED_FOLDERS = ['generated-images', 'generated-videos']
const MAX_SCAN_ENTRIES = 2000
const MAX_SCAN_DEPTH = 3
const MAX_ITEMS = 5000
const STAT_CONCURRENCY = 16

function addCandidate(candidates, found) {
  const existing = candidates.get(found.path)
  if (existing === undefined) {
    candidates.set(found.path, { ...found })
    return
  }
  // A presented description is more useful than a mutation record.
  if (found.description !== undefined && existing.description === undefined) {
    existing.description = found.description
  }
  if (existing.source !== 'presented' && found.source === 'presented') {
    existing.source = 'presented'
  }
}

async function scanGeneratedMedia(root, candidates) {
  const stack = [{ dir: root, depth: 0 }]
  let visited = 0
  while (stack.length > 0) {
    const { dir, depth } = stack.pop()
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (visited >= MAX_SCAN_ENTRIES) return
      visited += 1
      if (entry.name.startsWith('.')) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (depth < MAX_SCAN_DEPTH) stack.push({ dir: full, depth: depth + 1 })
        continue
      }
      if (!entry.isFile()) continue
      const category = categoryOf(full)
      if (category === 'image' || category === 'video') {
        addCandidate(candidates, { path: full, source: 'generated' })
      }
    }
  }
}

function sameCandidates(a, b) {
  if (a.length !== b.length) return false
  for (let index = 0; index < a.length; index += 1) {
    const left = a[index]
    const right = b[index]
    if (left.path !== right.path || left.source !== right.source || left.description !== right.description) return false
  }
  return true
}

/**
 * Build the artifact index incrementally.
 *
 * Per-session artifact candidates are cached. A non-live Session whose cached
 * result is already finalized is reused without reading its log again; live
 * Sessions are read from the in-memory Session store; new or unfinished
 * Sessions are read through `sessionQuery.readSession`. Generator folders are
 * always rescanned and every candidate is re-stat'ed, so new files, deletions,
 * and modified timestamps are reflected on every build.
 * @param {{ sessionQuery: { listSessions: Function, readSession: Function }, get?: Function, sessions?: { get?: Function } }} ctx
 * @param {{ sessions: Map<string, { finalized: boolean, candidates: Array<Record<string, string>> }>, dirty: boolean }} [sessionCache]
 * @returns {Promise<{ generatedAt: number, items: Array<Record<string, unknown>>, byId: Map<string, Record<string, unknown>>, counts: Record<string, number>, truncated: boolean }>}
 */
export async function buildIndex(ctx, sessionCache = createSessionCache()) {
  const records = await ctx.sessionQuery.listSessions()
  const candidates = new Map()
  const cwds = new Set()
  const seenSessions = new Set()
  const liveStore = typeof ctx.get === 'function' ? ctx.get('sessions') : ctx.sessions
  const sessionMap = sessionCache.sessions
  const remember = (id, finalized, found) => {
    const previous = sessionMap.get(id)
    if (previous !== undefined && previous.finalized === finalized && sameCandidates(previous.candidates, found)) return
    sessionMap.set(id, { finalized, candidates: found })
    sessionCache.dirty = true
  }

  for (const record of Array.isArray(records) ? records : []) {
    const header = record && record.header
    if (!header || typeof header.id !== 'string') continue
    const id = header.id
    seenSessions.add(id)
    const cwd = typeof header.cwd === 'string' && path.isAbsolute(header.cwd) ? header.cwd : undefined
    if (cwd !== undefined) cwds.add(cwd)
    const cached = sessionMap.get(id)
    const liveSession = liveStore && typeof liveStore.get === 'function' ? liveStore.get(id) : undefined
    const isLive = record.live === true || liveSession !== undefined
    let refreshed = false
    if (liveSession && typeof liveSession.readEvents === 'function') {
      try {
        const events = await liveSession.readEvents()
        remember(id, false, collectEventArtifacts(events, cwd))
        refreshed = true
      } catch {
        refreshed = false
      }
    }
    if (!refreshed) {
      if (!isLive && cached !== undefined && cached.finalized === true) {
        // Finalized non-live logs are immutable: reuse the cached candidates.
      } else {
        try {
          const snapshot = await ctx.sessionQuery.readSession(id)
          const events = snapshot && Array.isArray(snapshot.events) ? snapshot.events : []
          remember(id, !isLive, collectEventArtifacts(events, cwd))
        } catch {
          // Keep any previous entry; an unreadable Session must not fail the whole index.
        }
      }
    }
    const entry = sessionMap.get(id)
    if (entry !== undefined) for (const found of entry.candidates) addCandidate(candidates, found)
  }
  for (const id of [...sessionMap.keys()]) {
    if (!seenSessions.has(id)) {
      sessionMap.delete(id)
      sessionCache.dirty = true
    }
  }
  for (const cwd of cwds) {
    for (const folder of GENERATED_FOLDERS) {
      await scanGeneratedMedia(path.join(cwd, folder), candidates)
    }
  }

  const pending = [...candidates.values()]
  const existing = []
  let cursor = 0
  async function worker() {
    while (cursor < pending.length) {
      const candidate = pending[cursor]
      cursor += 1
      let stats
      try {
        stats = await lstat(candidate.path)
      } catch {
        continue
      }
      if (!stats.isFile()) continue
      existing.push({
        id: artifactId(candidate.path),
        name: path.basename(candidate.path),
        ext: extensionOf(candidate.path),
        category: categoryOf(candidate.path),
        size: stats.size,
        mtimeMs: Math.round(stats.mtimeMs),
        source: candidate.source,
        ...(candidate.description === undefined ? {} : { description: candidate.description }),
        path: candidate.path,
      })
    }
  }
  const workers = Math.min(STAT_CONCURRENCY, Math.max(1, pending.length))
  await Promise.all(Array.from({ length: workers }, () => worker()))

  existing.sort((a, b) => (b.mtimeMs - a.mtimeMs) || a.name.localeCompare(b.name) || a.path.localeCompare(b.path))
  const truncated = existing.length > MAX_ITEMS
  const items = truncated ? existing.slice(0, MAX_ITEMS) : existing
  const byId = new Map()
  const counts = { all: items.length }
  for (const category of CATEGORIES) counts[category] = 0
  for (const item of items) {
    byId.set(item.id, item)
    counts[item.category] += 1
  }
  return { generatedAt: Date.now(), items, byId, counts, truncated }
}
