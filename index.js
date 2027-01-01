/**
 * Host half of the material space bundle.
 *
 * Serves one read-only HTTP prefix: a JSON artifact index derived from durable
 * Sessions, and a ranged file route restricted to files in that index. The
 * browser half renders the page in the Web GUI.
 */
import { createReadStream } from 'node:fs'
import { lstat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { buildIndex } from './lib/service.js'
import {
  clearSessionCache,
  readSessionCache,
  writeSessionCache,
} from './lib/session-cache.js'

export const name = 'material-space'
export const inject = ['webServer', 'sessionQuery']

const PREFIX = '/material-space/api'
const CACHE_TTL_MS = 15_000
const MAX_JSON_BYTES = 16 * 1024
const ARTIFACT_ID = /^[0-9a-f]{16}$/
const SANDBOX_CSP = "sandbox; default-src 'none'; img-src * data: blob:; media-src * blob:; style-src 'self' 'unsafe-inline'; font-src data:"

const MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon', avif: 'image/avif', heic: 'image/heic',
  heif: 'image/heif', tif: 'image/tiff', tiff: 'image/tiff',
  mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm', mkv: 'video/x-matroska',
  avi: 'video/x-msvideo', wmv: 'video/x-ms-wmv', flv: 'video/x-flv', mpg: 'video/mpeg', mpeg: 'video/mpeg',
  '3gp': 'video/3gpp', ogv: 'video/ogg',
  md: 'text/plain; charset=utf-8', markdown: 'text/plain; charset=utf-8', mdx: 'text/plain; charset=utf-8',
  mdown: 'text/plain; charset=utf-8', mkd: 'text/plain; charset=utf-8',
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', xhtml: 'application/xhtml+xml; charset=utf-8',
  txt: 'text/plain; charset=utf-8', json: 'application/json; charset=utf-8', csv: 'text/csv; charset=utf-8',
  tsv: 'text/tab-separated-values; charset=utf-8', srt: 'text/plain; charset=utf-8',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  pptm: 'application/vnd.ms-powerpoint.presentation.macroEnabled.12',
  pps: 'application/vnd.ms-powerpoint',
  ppsx: 'application/vnd.openxmlformats-officedocument.presentationml.slideshow',
  ppsm: 'application/vnd.ms-powerpoint.slideshow.macroEnabled.12',
  pot: 'application/vnd.ms-powerpoint', potx: 'application/vnd.openxmlformats-officedocument.presentationml.template',
  odp: 'application/vnd.oasis.opendocument.presentation',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
  xlsb: 'application/vnd.ms-excel.sheet.binary.macroEnabled.12',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4',
  zip: 'application/zip', gz: 'application/gzip',
}

const SANDBOXED_EXTENSIONS = new Set(['html', 'htm', 'xhtml', 'svg', 'xml'])

function sendJson(res, status, payload) {
  if (res.headersSent) return
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

function encodeRFC5987(value) {
  return encodeURIComponent(value).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)
}

function publicItem(item) {
  const { path: _path, ...rest } = item
  return rest
}

/** Same-origin check for side-effecting POST routes; absent Origin (non-browser) is accepted. */
function sameOrigin(req) {
  const origin = req.headers.origin
  if (origin === undefined) return true
  if (typeof origin !== 'string' || origin === '' || origin === 'null') return false
  let parsed
  try {
    parsed = new URL(origin)
  } catch {
    return false
  }
  const host = req.headers.host
  return typeof host === 'string' && parsed.host === host
}

async function readJsonBody(req) {
  const declared = Number(req.headers['content-length'])
  if (Number.isFinite(declared) && declared > MAX_JSON_BYTES) {
    const error = new Error(`request body exceeds ${MAX_JSON_BYTES} bytes`)
    error.status = 413
    throw error
  }
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buffer.length
    if (total > MAX_JSON_BYTES) {
      const error = new Error(`request body exceeds ${MAX_JSON_BYTES} bytes`)
      error.status = 413
      throw error
    }
    chunks.push(buffer)
  }
  if (total === 0) {
    const error = new Error('request body is required')
    error.status = 400
    throw error
  }
  let parsed
  try {
    parsed = JSON.parse(Buffer.concat(chunks, total).toString('utf8'))
  } catch {
    const error = new Error('invalid JSON body')
    error.status = 400
    throw error
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const error = new Error('expected a JSON object')
    error.status = 400
    throw error
  }
  return parsed
}

/**
 * Parse one single-range "bytes=" request.
 * @returns {{ start: number, end: number } | 'invalid' | null} null when no Range header
 */
function parseRange(header, size) {
  if (typeof header !== 'string' || header.trim() === '') return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (match === null) return 'invalid'
  const [, rawStart, rawEnd] = match
  if (rawStart === '' && rawEnd === '') return 'invalid'
  let start
  let end
  if (rawStart === '') {
    const suffix = Number(rawEnd)
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return 'invalid'
    start = Math.max(0, size - suffix)
    end = size - 1
  } else {
    start = Number(rawStart)
    end = rawEnd === '' ? size - 1 : Math.min(Number(rawEnd), size - 1)
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size) return 'invalid'
  return { start, end }
}

async function serveArtifact(req, res, item, headOnly) {
  let stats
  try {
    stats = await lstat(item.path)
  } catch {
    sendJson(res, 404, { error: 'File not found', code: 'NOT_FOUND' })
    return
  }
  if (!stats.isFile()) {
    sendJson(res, 404, { error: 'File not found', code: 'NOT_FOUND' })
    return
  }
  const size = stats.size
  const contentType = MIME[item.ext] ?? 'application/octet-stream'
  const headers = {
    'content-type': contentType,
    'accept-ranges': 'bytes',
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
    'content-disposition': `inline; filename*=UTF-8''${encodeRFC5987(item.name)}`,
  }
  if (SANDBOXED_EXTENSIONS.has(item.ext)) headers['content-security-policy'] = SANDBOX_CSP

  const range = parseRange(req.headers.range, size)
  if (range === 'invalid') {
    res.writeHead(416, { 'content-range': `bytes */${size}`, 'accept-ranges': 'bytes' })
    res.end()
    return
  }
  let status = 200
  let start = 0
  let end = size - 1
  if (range !== null) {
    status = 206
    start = range.start
    end = range.end
    headers['content-range'] = `bytes ${start}-${end}/${size}`
  }
  headers['content-length'] = String(size === 0 ? 0 : end - start + 1)
  res.writeHead(status, headers)
  if (headOnly || size === 0) {
    res.end()
    return
  }
  const stream = createReadStream(item.path, { start, end })
  stream.on('error', () => {
    try { res.destroy() } catch { /* ignore */ }
  })
  res.on('close', () => stream.destroy())
  stream.pipe(res)
}

export function apply(ctx, config = {}) {
  const options = config !== null && typeof config === 'object' ? config : {}
  const cacheFile = typeof options.cacheFile === 'string' && options.cacheFile.trim() !== ''
    ? path.resolve(options.cacheFile)
    : path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), 'material-space', 'session-cache.json')
  let cache = null
  let building = null
  let sessionCache = null
  let loadingCache = null

  async function loadCache() {
    if (sessionCache !== null) return sessionCache
    if (loadingCache !== null) return loadingCache
    loadingCache = readSessionCache(cacheFile)
      .then((loaded) => {
        sessionCache = loaded
        return loaded
      })
      .finally(() => { loadingCache = null })
    return loadingCache
  }

  async function getIndex(force, rebuild = false) {
    if (!force && cache !== null && Date.now() - cache.at < CACHE_TTL_MS) return cache.index
    if (building !== null) {
      if (!rebuild) return building
      try { await building } catch { /* retry below with a full rebuild */ }
      return getIndex(true, true)
    }
    building = (async () => {
      const sessions = await loadCache()
      if (rebuild) clearSessionCache(sessions)
      const index = await buildIndex(ctx, sessions)
      cache = { at: Date.now(), index }
      if (sessions.dirty) {
        try {
          await writeSessionCache(cacheFile, sessions)
          sessions.dirty = false
        } catch {
          // A failed cache write must never fail the listing; keep dirty so a later build retries.
        }
      }
      return index
    })()
      .finally(() => { building = null })
    return building
  }

  /** Reveal one indexed file in the Host desktop's file manager (Finder / Explorer). */
  async function handleReveal(req, res) {
    if (!sameOrigin(req)) {
      if (!req.complete) req.resume()
      sendJson(res, 403, { error: 'untrusted origin', code: 'UNTRUSTED_ORIGIN' })
      return
    }
    let body
    try {
      body = await readJsonBody(req)
    } catch (error) {
      if (!req.complete) req.resume()
      const status = typeof error.status === 'number' ? error.status : 400
      sendJson(res, status, {
        error: error instanceof Error ? error.message : String(error),
        code: status === 413 ? 'TOO_LARGE' : 'INVALID_BODY',
      })
      return
    }
    const id = typeof body.id === 'string' ? body.id : ''
    if (!ARTIFACT_ID.test(id)) {
      sendJson(res, 404, { error: 'File not found', code: 'NOT_FOUND' })
      return
    }
    const index = await getIndex(false)
    const item = index.byId.get(id)
    if (item === undefined) {
      sendJson(res, 404, { error: 'File not found', code: 'NOT_FOUND' })
      return
    }
    let stats
    try {
      stats = await lstat(item.path)
    } catch {
      sendJson(res, 404, { error: 'File not found', code: 'NOT_FOUND' })
      return
    }
    if (!stats.isFile()) {
      sendJson(res, 404, { error: 'File not found', code: 'NOT_FOUND' })
      return
    }
    const desktop = typeof ctx.get === 'function' ? ctx.get('desktopFiles') : ctx.desktopFiles
    if (!desktop || typeof desktop.open !== 'function') {
      sendJson(res, 501, { error: 'Desktop file access is not available on this Host.', code: 'DESKTOP_UNAVAILABLE' })
      return
    }
    let available = true
    try {
      if (typeof desktop.hostDesktop === 'function') {
        const info = desktop.hostDesktop()
        if (info && info.available === false) available = false
      }
    } catch {
      available = false
    }
    if (available && typeof desktop.canOpen === 'function') {
      try {
        available = desktop.canOpen() === true
      } catch {
        available = false
      }
    }
    if (!available) {
      sendJson(res, 501, { error: 'Desktop file access is not available on this Host.', code: 'DESKTOP_UNAVAILABLE' })
      return
    }
    const controller = new AbortController()
    const onClose = () => {
      if (!res.writableEnded) controller.abort()
    }
    res.on('close', onClose)
    try {
      await desktop.open({ path: item.path, action: 'reveal' }, controller.signal)
    } catch (error) {
      sendJson(res, 500, {
        error: error instanceof Error ? error.message : String(error),
        code: 'REVEAL_FAILED',
      })
      return
    } finally {
      res.off('close', onClose)
    }
    sendJson(res, 200, { opened: true })
  }

  const handler = async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const subpath = url.pathname.startsWith(PREFIX) ? (url.pathname.slice(PREFIX.length) || '/') : '/'
    try {
      const method = req.method ?? 'GET'
      if (method === 'POST') {
        if (subpath === '/reveal') {
          await handleReveal(req, res)
          return
        }
        if (subpath === '/list' || subpath === '/' || subpath === '/file') {
          if (!req.complete) req.resume()
          res.writeHead(405, { allow: 'GET, HEAD', 'content-type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ error: 'method not allowed', code: 'METHOD_NOT_ALLOWED' }))
          return
        }
        sendJson(res, 404, { error: 'not found', code: 'NOT_FOUND' })
        return
      }
      if (method !== 'GET' && method !== 'HEAD') {
        res.writeHead(405, { allow: 'GET, HEAD, POST', 'content-type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ error: 'method not allowed', code: 'METHOD_NOT_ALLOWED' }))
        return
      }
      if (subpath === '/list' || subpath === '/') {
        if (method === 'HEAD') {
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
          res.end()
          return
        }
        const index = await getIndex(true, url.searchParams.get('rebuild') === '1')
        sendJson(res, 200, {
          generatedAt: index.generatedAt,
          counts: index.counts,
          truncated: index.truncated,
          items: index.items.map(publicItem),
        })
        return
      }
      if (subpath === '/file') {
        const id = url.searchParams.get('id') ?? ''
        if (!ARTIFACT_ID.test(id)) {
          sendJson(res, 404, { error: 'File not found', code: 'NOT_FOUND' })
          return
        }
        const index = await getIndex(false)
        const item = index.byId.get(id)
        if (item === undefined) {
          sendJson(res, 404, { error: 'File not found', code: 'NOT_FOUND' })
          return
        }
        await serveArtifact(req, res, item, method === 'HEAD')
        return
      }
      sendJson(res, 404, { error: 'not found', code: 'NOT_FOUND' })
    } catch (error) {
      if (!req.complete) req.resume()
      sendJson(res, 500, {
        error: error instanceof Error ? error.message : String(error),
        code: 'INTERNAL',
      })
    }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: PREFIX,
    handler,
  }), 'material-space: HTTP routes')
}
