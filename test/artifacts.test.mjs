import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  artifactId,
  categoryOf,
  collectEventArtifacts,
  extensionOf,
  mutationArgumentPath,
  resolveArtifactPath,
} from '../lib/artifacts.js'
import { buildIndex } from '../lib/service.js'

test('classifies known extensions case-insensitively', () => {
  assert.equal(categoryOf('photo.PNG'), 'image')
  assert.equal(categoryOf('clip.MP4'), 'video')
  assert.equal(categoryOf('deck.pptx'), 'ppt')
  assert.equal(categoryOf('data.xlsx'), 'sheet')
  assert.equal(categoryOf('table.csv'), 'sheet')
  assert.equal(categoryOf('notes.md'), 'md')
  assert.equal(categoryOf('page.html'), 'html')
  assert.equal(categoryOf('report.pdf'), 'other')
  assert.equal(categoryOf('archive.zip'), 'other')
  assert.equal(categoryOf('README'), 'other')
  assert.equal(extensionOf('a/b/Name.Tar.MD'), 'md')
})

test('artifact id is a stable 16-character hex digest', () => {
  const id = artifactId('/tmp/file.txt')
  assert.match(id, /^[0-9a-f]{16}$/)
  assert.equal(id, artifactId('/tmp/file.txt'))
  assert.notEqual(id, artifactId('/tmp/other.txt'))
})

test('resolves relative paths only when a cwd is known', () => {
  assert.equal(resolveArtifactPath('/a/b.md', '/x'), path.normalize('/a/b.md'))
  assert.equal(resolveArtifactPath('out/b.md', '/workspace'), path.resolve('/workspace', 'out/b.md'))
  assert.equal(resolveArtifactPath('out/b.md', undefined), null)
  assert.equal(resolveArtifactPath('   ', '/workspace'), null)
  assert.equal(resolveArtifactPath(42, '/workspace'), null)
})

test('validates mutating call arguments', () => {
  assert.equal(mutationArgumentPath('write', JSON.stringify({ file_path: 'a.md', content: 'x' })), 'a.md')
  assert.equal(mutationArgumentPath('write', JSON.stringify({ file_path: 'a.md' })), null)
  assert.equal(mutationArgumentPath('edit', JSON.stringify({ file_path: 'a.md', old_string: 'x', new_string: 'y' })), 'a.md')
  assert.equal(mutationArgumentPath('edit', JSON.stringify({ file_path: 'a.md', old_string: 'x', new_string: 'x' })), null)
  assert.equal(mutationArgumentPath('edit', JSON.stringify({ file_path: 'a.md', old_string: 'x', new_string: 'y', replace_all: 'yes' })), null)
  assert.equal(mutationArgumentPath('str_replace_editor', JSON.stringify({ command: 'create', path: 'b.md', file_text: '' })), 'b.md')
  assert.equal(mutationArgumentPath('str_replace_editor', JSON.stringify({ command: 'view', path: 'b.md' })), null)
  assert.equal(mutationArgumentPath('str_replace_editor', JSON.stringify({ command: 'insert', path: 'b.md', insert_line: 2, new_str: 'x' })), 'b.md')
  assert.equal(mutationArgumentPath('write', 'not json'), null)
  assert.equal(mutationArgumentPath('bash', JSON.stringify({ command: 'touch a.md' })), null)
})

function toolResult(callId, text, extra = {}) {
  return {
    type: 'tool/result',
    data: {
      message: {
        role: 'tool',
        source: { kind: 'tool', callId },
        toolCallId: callId,
        content: [{ type: 'text', text }],
        ...extra.message,
      },
      ...(extra.meta === undefined ? {} : { meta: extra.meta }),
    },
  }
}

function toolCall(callId, name, args) {
  return { type: 'tool/call', data: { callId, name, arguments: JSON.stringify(args) } }
}

test('collects presented, mutated, patched, and generated artifacts', () => {
  const cwd = '/workspace'
  const events = [
    { type: 'deliverables/presented', data: { turn: 1, callId: 'x', files: [{ path: 'out/deck.pptx', description: '季度汇报' }, { path: '/abs/report.pdf' }] } },
    toolCall('c1', 'write', { file_path: 'notes.md', content: '# hi' }),
    toolResult('c1', 'ok', { meta: { path: '/workspace/notes.md' } }),
    // legacy result without meta falls back to the absolute argument path
    toolCall('c2', 'edit', { file_path: '/workspace/legacy.md', old_string: 'a', new_string: 'b' }),
    toolResult('c2', 'ok'),
    // failed write contributes nothing
    toolCall('c3', 'write', { file_path: 'failed.md', content: 'x' }),
    toolResult('c3', 'denied', { message: { isError: true } }),
    toolCall('c4', 'apply_patch', { input: '...' }),
    toolResult('c4', 'Success', { meta: { diffs: [{ path: '/workspace/one.html' }, { path: '/workspace/two.xlsx' }] } }),
    toolCall('c5', 'generate_image', { prompt: 'x' }),
    toolResult('c5', 'Generated image (m) saved to: /workspace/img/pic.png\n\nPreview URL: https://example.invalid'),
    toolCall('c6', 'generate_video', { prompt: 'x' }),
    toolResult('c6', 'Generated video saved to: /workspace/vid/clip.mp4\nTask ID: 1'),
    toolCall('c7', 'read', { file_path: 'ignored.md' }),
    toolResult('c7', 'content'),
    // generator error contributes nothing
    toolCall('c8', 'generate_image', { prompt: 'x' }),
    toolResult('c8', 'Error: failed', { message: { isError: true } }),
  ]
  const found = collectEventArtifacts(events, cwd)
  const paths = found.map((entry) => entry.path)
  assert.deepEqual(paths, [
    path.normalize('/workspace/out/deck.pptx'),
    path.normalize('/abs/report.pdf'),
    '/workspace/notes.md',
    '/workspace/legacy.md',
    '/workspace/one.html',
    '/workspace/two.xlsx',
    '/workspace/img/pic.png',
    '/workspace/vid/clip.mp4',
  ])
  assert.equal(found[0].source, 'presented')
  assert.equal(found[0].description, '季度汇报')
  assert.equal(found[2].source, 'mutation')
  assert.equal(found[6].source, 'generated')
  assert.equal(found.filter((entry) => entry.path.includes('failed')).length, 0)
})

test('buildIndex deduplicates, filters missing files, and scans generated folders', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'material-space-test-'))
  try {
    const notes = path.join(root, 'notes.md')
    const generated = path.join(root, 'generated-images')
    const nested = path.join(generated, 'nested')
    const videos = path.join(root, 'generated-videos')
    await mkdir(nested, { recursive: true })
    await mkdir(videos, { recursive: true })
    await writeFile(notes, '# notes')
    await writeFile(path.join(generated, 'pic.png'), 'png')
    await writeFile(path.join(nested, 'clip.mp4'), 'mp4')
    await writeFile(path.join(generated, '.hidden.png'), 'hidden')
    await writeFile(path.join(generated, 'notes.txt'), 'not media')
    await writeFile(path.join(videos, 'demo.webm'), 'webm')

    const older = new Date('2026-01-01T00:00:00Z')
    const middle = new Date('2026-01-02T00:00:00Z')
    const newer = new Date('2026-01-03T00:00:00Z')
    await utimes(notes, older, older)
    await utimes(path.join(generated, 'pic.png'), middle, middle)
    await utimes(path.join(nested, 'clip.mp4'), newer, newer)
    await utimes(path.join(videos, 'demo.webm'), newer, newer)

    const events = [
      { type: 'deliverables/presented', data: { turn: 1, callId: 'p', files: [{ path: notes, description: '笔记' }, { path: path.join(root, 'gone.txt') }] } },
      toolCall('w1', 'write', { file_path: notes, content: '# notes' }),
      toolResult('w1', 'ok', { meta: { path: notes } }),
    ]
    const fakeCtx = {
      sessionQuery: {
        async listSessions() {
          return [{ header: { id: 's1', cwd: root } }, { header: { id: 's2', cwd: root } }]
        },
        async readSession(id) {
          if (id === 's2') throw new Error('unreadable')
          return { events }
        },
      },
    }
    const index = await buildIndex(fakeCtx)
    const names = index.items.map((item) => item.name)
    assert.deepEqual(names.slice().sort(), ['clip.mp4', 'demo.webm', 'notes.md', 'pic.png'].sort())
    const note = index.items.find((item) => item.name === 'notes.md')
    assert.ok(note.description === '笔记', 'presented record keeps its description through deduplication')
    assert.equal(note.source, 'presented')
    assert.equal(index.items.filter((item) => item.name === 'notes.md').length, 1)
    assert.equal(index.items[0].mtimeMs, newer.getTime())
    assert.equal(index.items.at(-1).name, 'notes.md')
    assert.deepEqual(index.counts, { all: 4, image: 1, video: 2, ppt: 0, sheet: 0, md: 1, html: 0, other: 0 })
    assert.equal(index.truncated, false)
    for (const item of index.items) {
      assert.match(item.id, /^[0-9a-f]{16}$/)
      assert.equal(index.byId.get(item.id).path, item.path)
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
