import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { buildIndex } from '../lib/service.js'
import {
  SESSION_CACHE_VERSION,
  clearSessionCache,
  createSessionCache,
  readSessionCache,
  writeSessionCache,
} from '../lib/session-cache.js'

function presented(...files) {
  return { type: 'deliverables/presented', data: { turn: 1, callId: 'p', files: files.map((file) => (typeof file === 'string' ? { path: file } : file)) } }
}

function makeHarness(root) {
  const readCalls = {}
  const events = new Map()
  const live = new Map()
  const records = []
  const ctx = {
    sessionQuery: {
      async listSessions() {
        return records.map((record) => ({ ...record, header: { ...record.header } }))
      },
      async readSession(id) {
        readCalls[id] = (readCalls[id] || 0) + 1
        const value = events.get(id)
        if (value === undefined) throw new Error('unreadable session ' + id)
        return { events: value }
      },
    },
    get(name) {
      if (name === 'sessions') return { get: (id) => live.get(id) }
      return undefined
    },
  }
  return { ctx, records, events, live, readCalls }
}

test('reuses finalized sessions, reads new/live ones, rescans files, and supports a full rebuild', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'material-space-incremental-'))
  try {
    await mkdir(path.join(root, 'generated-images'), { recursive: true })
    const a = path.join(root, 'a.md')
    const b = path.join(root, 'b.md')
    const c = path.join(root, 'c.md')
    const live1 = path.join(root, 'live1.md')
    const live2 = path.join(root, 'live2.md')
    const pic1 = path.join(root, 'generated-images', 'pic1.png')
    const pic2 = path.join(root, 'generated-images', 'pic2.png')
    await writeFile(a, 'a')
    await writeFile(b, 'b')
    await writeFile(c, 'c')
    await writeFile(live1, 'live1')
    await writeFile(live2, 'live2')
    await writeFile(pic1, 'png')

    const h = makeHarness(root)
    h.events.set('s1', [presented({ path: a, description: 'A' })])
    h.events.set('s2', [{ type: 'deliverables/presented', data: { files: [{ path: b }] } }])
    h.records.push(
      { header: { id: 's1', cwd: root }, live: false, persisted: true },
      { header: { id: 's2', cwd: root }, live: false, persisted: true },
    )
    const cache = createSessionCache()

    const first = await buildIndex(h.ctx, cache)
    assert.deepEqual(h.readCalls, { s1: 1, s2: 1 })
    assert.deepEqual(first.items.map((item) => item.name).sort(), ['a.md', 'b.md', 'pic1.png'])
    assert.equal(cache.dirty, true)
    assert.equal(cache.sessions.get('s1').finalized, true)
    assert.equal(cache.sessions.get('s1').candidates[0].description, 'A')

    cache.dirty = false
    const second = await buildIndex(h.ctx, cache)
    assert.deepEqual(h.readCalls, { s1: 1, s2: 1 }, 'finalized sessions are not read again')
    assert.equal(cache.dirty, false, 'an unchanged incremental build is not dirty')
    assert.deepEqual(second.items.map((item) => item.name).sort(), ['a.md', 'b.md', 'pic1.png'])

    h.events.set('s3', [presented(c)])
    h.records.push({ header: { id: 's3', cwd: root }, live: false, persisted: true })
    const third = await buildIndex(h.ctx, cache)
    assert.deepEqual(h.readCalls, { s1: 1, s2: 1, s3: 1 }, 'only the new session is read')
    assert.ok(third.items.some((item) => item.name === 'c.md'))

    const liveEvents = [presented(live1)]
    h.events.set('s4', liveEvents)
    h.live.set('s4', { readEvents: async () => liveEvents })
    h.records.push({ header: { id: 's4', cwd: root }, live: true, persisted: false })
    cache.dirty = false
    const fourth = await buildIndex(h.ctx, cache)
    assert.equal(h.readCalls.s4, undefined, 'a live session is read from memory, not from disk')
    assert.ok(fourth.items.some((item) => item.name === 'live1.md'))
    assert.equal(cache.sessions.get('s4').finalized, false)

    liveEvents.push(presented(live2))
    const fifth = await buildIndex(h.ctx, cache)
    assert.equal(h.readCalls.s4, undefined)
    assert.ok(fifth.items.some((item) => item.name === 'live2.md'), 'new live artifacts appear on the next build')
    assert.equal(cache.dirty, true)

    h.live.delete('s4')
    h.records.find((record) => record.header.id === 's4').live = false
    cache.dirty = false
    const sixth = await buildIndex(h.ctx, cache)
    assert.equal(h.readCalls.s4, 1, 'a formerly live session is finalized once')
    assert.equal(cache.sessions.get('s4').finalized, true)
    assert.ok(sixth.items.some((item) => item.name === 'live2.md'))
    cache.dirty = false
    await buildIndex(h.ctx, cache)
    assert.equal(h.readCalls.s4, 1, 'the finalized session is reused afterwards')
    assert.equal(cache.dirty, false)

    await writeFile(pic2, 'png2')
    const eighth = await buildIndex(h.ctx, cache)
    assert.deepEqual(h.readCalls, { s1: 1, s2: 1, s3: 1, s4: 1 }, 'new generated media needs no session read')
    assert.ok(eighth.items.some((item) => item.name === 'pic2.png'))

    h.records.splice(h.records.findIndex((record) => record.header.id === 's2'), 1)
    cache.dirty = false
    const ninth = await buildIndex(h.ctx, cache)
    assert.equal(cache.sessions.has('s2'), false, 'removed sessions are pruned from the cache')
    assert.equal(ninth.items.some((item) => item.name === 'b.md'), false)
    assert.equal(cache.dirty, true)

    clearSessionCache(cache)
    const rebuilt = await buildIndex(h.ctx, cache)
    assert.deepEqual(h.readCalls, { s1: 2, s2: 1, s3: 2, s4: 2 }, 'a forced rebuild re-reads every current session')
    assert.deepEqual(rebuilt.items.map((item) => item.name).sort(), ['a.md', 'c.md', 'live1.md', 'live2.md', 'pic1.png', 'pic2.png'])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('persists and restores the session cache; corrupt or foreign files start empty', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'material-space-cache-'))
  try {
    const file = path.join(root, 'nested', 'session-cache.json')
    const note = path.join(root, 'note.md')
    await writeFile(note, 'note')
    const h = makeHarness(root)
    h.events.set('s1', [presented({ path: note, description: 'kept' })])
    h.records.push({ header: { id: 's1', cwd: root }, live: false, persisted: true })
    const cache = createSessionCache()
    await buildIndex(h.ctx, cache)
    assert.equal(cache.dirty, true)
    await writeSessionCache(file, cache)

    const restored = await readSessionCache(file)
    assert.equal(restored.dirty, false)
    assert.equal(restored.sessions.size, 1)
    assert.deepEqual(restored.sessions.get('s1'), {
      finalized: true,
      candidates: [{ path: note, source: 'presented', description: 'kept' }],
    })
    const rebuilt = await buildIndex(h.ctx, restored)
    assert.deepEqual(h.readCalls, { s1: 1 }, 'restored finalized sessions are reused without reading')
    assert.deepEqual(rebuilt.items.map((item) => item.name), ['note.md'])

    const corrupt = path.join(root, 'corrupt.json')
    await writeFile(corrupt, '{not json')
    assert.equal((await readSessionCache(corrupt)).sessions.size, 0)
    assert.equal((await readSessionCache(path.join(root, 'missing.json'))).sessions.size, 0)

    const foreign = path.join(root, 'foreign.json')
    await writeFile(foreign, JSON.stringify({ version: SESSION_CACHE_VERSION + 1, sessions: { s1: { finalized: true, candidates: [] } } }))
    assert.equal((await readSessionCache(foreign)).sessions.size, 0)

    const partial = path.join(root, 'partial.json')
    await writeFile(partial, JSON.stringify({
      version: SESSION_CACHE_VERSION,
      sessions: {
        s1: {
          finalized: true,
          candidates: [
            { path: 'relative.md', source: 'generated' },
            { path: '/abs/ok.md', source: 'presented', description: 'ok' },
            { path: '/abs/bad.md', source: 'unknown' },
          ],
        },
        s2: { finalized: 'yes', candidates: [] },
      },
    }))
    const filtered = await readSessionCache(partial)
    assert.deepEqual([...filtered.sessions.keys()], ['s1'])
    assert.deepEqual(filtered.sessions.get('s1').candidates, [{ path: '/abs/ok.md', source: 'presented', description: 'ok' }])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
