/**
 * Pure helpers that turn durable Session events into artifact candidates.
 *
 * The rules mirror the first-party deliverables derivation:
 * successful mutations and their recorded `meta.path`, explicit `present`
 * deliveries, and the saved path reported by the image/video generators.
 */
import { createHash } from 'node:crypto'
import path from 'node:path'

/** Categories in display order (excluding the synthetic "all" tab). */
export const CATEGORIES = Object.freeze(['image', 'video', 'ppt', 'sheet', 'md', 'html', 'other'])

const EXTENSIONS = {
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'ico', 'avif', 'heic', 'heif', 'tif', 'tiff'],
  video: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', 'wmv', 'flv', 'mpg', 'mpeg', '3gp', 'ogv'],
  ppt: ['ppt', 'pptx', 'pptm', 'pps', 'ppsx', 'ppsm', 'pot', 'potx', 'odp', 'key'],
  sheet: ['xls', 'xlsx', 'xlsm', 'xlsb', 'xlt', 'xltx', 'csv', 'tsv', 'ods', 'numbers'],
  md: ['md', 'markdown', 'mdx', 'mdown', 'mkd'],
  html: ['html', 'htm', 'xhtml'],
}

const EXTENSION_CATEGORY = new Map()
for (const [category, exts] of Object.entries(EXTENSIONS)) {
  for (const ext of exts) EXTENSION_CATEGORY.set(ext, category)
}

/**
 * Lowercase extension without the leading dot.
 * @param {string} filePath
 * @returns {string} extension or an empty string
 */
export function extensionOf(filePath) {
  return path.extname(String(filePath)).toLowerCase().replace(/^\./, '')
}

/**
 * Category of a path by extension; unknown extensions fall into "other".
 * @param {string} filePath
 * @returns {string} one of CATEGORIES
 */
export function categoryOf(filePath) {
  return EXTENSION_CATEGORY.get(extensionOf(filePath)) ?? 'other'
}

/**
 * Stable short identifier for one absolute path.
 * @param {string} filePath
 * @returns {string} 16 lowercase hex characters
 */
export function artifactId(filePath) {
  return createHash('sha1').update(filePath).digest('hex').slice(0, 16)
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonBlank(value) {
  return typeof value === 'string' && value.trim().length > 0 ? value : null
}

/**
 * Resolve a recorded path: absolute paths stay as-is, relative paths resolve
 * against the Session working directory when it is known.
 * @param {unknown} rawPath
 * @param {string | undefined} cwd
 * @returns {string | null} normalized absolute path, or null when unresolvable
 */
export function resolveArtifactPath(rawPath, cwd) {
  const value = nonBlank(rawPath)
  if (value === null) return null
  if (path.isAbsolute(value)) return path.normalize(value)
  if (typeof cwd === 'string' && path.isAbsolute(cwd)) return path.resolve(cwd, value)
  return null
}

/**
 * Path named by a supported first-party mutation call, before its result.
 * @param {string} name tool name
 * @param {string} argsRaw raw JSON arguments
 * @returns {string | null} the argument path for a complete mutating call
 */
export function mutationArgumentPath(name, argsRaw) {
  if (typeof argsRaw !== 'string') return null
  let args
  try {
    args = JSON.parse(argsRaw)
  } catch {
    return null
  }
  if (!isRecord(args)) return null
  switch (name) {
    case 'write':
      return typeof args.content === 'string' ? nonBlank(args.file_path) : null
    case 'edit': {
      const valid = typeof args.old_string === 'string'
        && args.old_string.length > 0
        && typeof args.new_string === 'string'
        && args.old_string !== args.new_string
        && (args.replace_all === undefined || typeof args.replace_all === 'boolean')
      return valid ? nonBlank(args.file_path) : null
    }
    case 'str_replace_editor': {
      const target = nonBlank(args.path)
      if (target === null) return null
      if (args.command === 'create') return typeof args.file_text === 'string' ? target : null
      if (args.command === 'str_replace') {
        return typeof args.old_str === 'string' && args.old_str.length > 0 && (args.new_str === undefined || typeof args.new_str === 'string')
          ? target
          : null
      }
      if (args.command === 'insert') {
        return typeof args.insert_line === 'number' && Number.isInteger(args.insert_line) && args.insert_line >= 0 && typeof args.new_str === 'string'
          ? target
          : null
      }
      return null
    }
    default:
      return null
  }
}

function resultText(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  let text = ''
  for (const block of content) {
    if (block && block.type === 'text' && typeof block.text === 'string') text += block.text
  }
  return text
}

function mutationResultPath(argumentPath, meta) {
  if (!isRecord(meta) || !Object.hasOwn(meta, 'path')) return argumentPath
  if (typeof meta.path === 'string' && path.isAbsolute(meta.path)) return meta.path
  return typeof argumentPath === 'string' && path.isAbsolute(argumentPath) ? argumentPath : null
}

/**
 * Collect artifact candidates from one Session's ordered events.
 * Failed tool results and unreadable inputs contribute nothing.
 * @param {readonly unknown[]} events durable Session events
 * @param {string | undefined} cwd Session working directory
 * @returns {{ path: string, source: 'presented' | 'mutation' | 'generated', description?: string }[]}
 */
export function collectEventArtifacts(events, cwd) {
  const found = []
  const calls = new Map()
  if (!Array.isArray(events)) return found
  for (const event of events) {
    if (!isRecord(event)) continue
    const data = event.data
    if (!isRecord(data)) continue
    if (event.type === 'deliverables/presented') {
      if (!Array.isArray(data.files)) continue
      for (const file of data.files) {
        if (!isRecord(file)) continue
        const resolved = resolveArtifactPath(file.path, cwd)
        if (resolved === null) continue
        const description = typeof file.description === 'string' && file.description.trim().length > 0 ? file.description : undefined
        found.push({ path: resolved, source: 'presented', ...(description === undefined ? {} : { description }) })
      }
      continue
    }
    if (event.type === 'tool/call') {
      if (data.callId === undefined || typeof data.name !== 'string') continue
      calls.set(String(data.callId), {
        name: data.name,
        argumentPath: mutationArgumentPath(data.name, data.arguments),
      })
      continue
    }
    if (event.type !== 'tool/result') continue
    const message = data.message
    if (!isRecord(message) || message.isError === true) continue
    const source = isRecord(message.source) ? message.source.callId : undefined
    const callId = source ?? message.toolCallId
    if (callId === undefined) continue
    const call = calls.get(String(callId))
    if (call === undefined) continue
    const meta = data.meta
    if (call.name === 'write' || call.name === 'edit' || call.name === 'str_replace_editor') {
      const resolved = resolveArtifactPath(mutationResultPath(call.argumentPath, meta), cwd)
      if (resolved !== null) found.push({ path: resolved, source: 'mutation' })
      continue
    }
    if (call.name === 'apply_patch') {
      if (isRecord(meta) && Array.isArray(meta.diffs)) {
        for (const diff of meta.diffs) {
          if (!isRecord(diff)) continue
          const resolved = resolveArtifactPath(diff.path, cwd)
          if (resolved !== null) found.push({ path: resolved, source: 'mutation' })
        }
      }
      continue
    }
    if (call.name === 'generate_image' || call.name === 'generate_video') {
      const match = /saved to:\s*([^\r\n]+)/i.exec(resultText(message.content))
      if (match !== null) {
        const resolved = resolveArtifactPath(match[1].trim(), cwd)
        if (resolved !== null) found.push({ path: resolved, source: 'generated' })
      }
    }
  }
  return found
}
