import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { apply } from '../index.js'

async function withServer(setup, run) {
  const root = await mkdtemp(path.join(tmpdir(), 'material-space-route-'))
  const server = http.createServer()
  try {
    const files = await setup(root)
    const events = [{
      type: 'deliverables/presented',
      data: { turn: 1, callId: 'p', files: Object.values(files).map((file) => ({ path: file })) },
    }]
    let route = null
    const opened = []
    const desktop = {
      canOpen: () => true,
      hostDesktop: () => ({ name: 'test', available: true, fileManager: 'finder' }),
      async open(request, signal) { opened.push({ request, signal }) },
    }
    const ctx = {
      effect(fn) { return fn() },
      get(name) { return name === 'desktopFiles' ? desktop : undefined },
      webServer: {
        register(candidate) {
          route = candidate
          return () => {}
        },
      },
      sessionQuery: {
        async listSessions() { return [{ header: { id: 's1', cwd: root } }] },
        async readSession() { return { events } },
      },
    }
    const cacheFile = path.join(root, 'material-space-session-cache.json')
    apply(ctx, { cacheFile })
    assert.ok(route, 'prefix route is registered')
    assert.equal(route.kind, 'prefix')
    assert.equal(route.path, '/material-space/api')
    server.on('request', (req, res) => { route.handler(req, res) })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    await run({ base: `http://127.0.0.1:${port}/material-space/api`, files, opened, desktop, cacheFile })
  } finally {
    await new Promise((resolve) => server.close(resolve))
    await rm(root, { recursive: true, force: true })
  }
}

test('lists artifacts and serves only indexed files with range and sandbox headers', async () => {
  await withServer(async (root) => {
    const files = {
      md: path.join(root, 'notes.md'),
      html: path.join(root, 'page.html'),
      png: path.join(root, 'photo.png'),
    }
    await writeFile(files.md, 'hello markdown')
    await writeFile(files.html, '<script>alert(1)</script><h1>page</h1>')
    await writeFile(files.png, Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]))
    return files
  }, async ({ base, files, cacheFile }) => {
    const listResponse = await fetch(`${base}/list`)
    assert.equal(listResponse.status, 200)
    const list = await listResponse.json()
    assert.equal(list.items.length, 3)
    assert.equal(list.truncated, false)
    assert.deepEqual(list.counts, { all: 3, image: 1, video: 0, ppt: 0, sheet: 0, md: 1, html: 1, other: 0 })
    for (const item of list.items) {
      assert.equal(Object.hasOwn(item, 'path'), false, 'absolute paths stay on the Host')
      assert.match(item.id, /^[0-9a-f]{16}$/)
      assert.equal(typeof item.name, 'string')
      assert.equal(typeof item.mtimeMs, 'number')
    }
    const byName = Object.fromEntries(list.items.map((item) => [item.name, item]))
    const persisted = JSON.parse(await readFile(cacheFile, 'utf8'))
    assert.equal(persisted.version, 1)
    assert.equal(Object.keys(persisted.sessions).length, 1, 'the session cache is written beside the plugin data')

    const png = await fetch(`${base}/file?id=${byName['photo.png'].id}`)
    assert.equal(png.status, 200)
    assert.equal(png.headers.get('content-type'), 'image/png')
    assert.equal(png.headers.get('x-content-type-options'), 'nosniff')
    assert.match(png.headers.get('content-disposition'), /filename\*=UTF-8''photo\.png/)
    assert.deepEqual([...new Uint8Array(await png.arrayBuffer())], [1, 2, 3, 4, 5, 6, 7, 8])

    const ranged = await fetch(`${base}/file?id=${byName['photo.png'].id}`, { headers: { range: 'bytes=2-4' } })
    assert.equal(ranged.status, 206)
    assert.equal(ranged.headers.get('content-range'), 'bytes 2-4/8')
    assert.equal(ranged.headers.get('content-length'), '3')
    assert.deepEqual([...new Uint8Array(await ranged.arrayBuffer())], [3, 4, 5])

    const invalidRange = await fetch(`${base}/file?id=${byName['photo.png'].id}`, { headers: { range: 'bytes=99-' } })
    assert.equal(invalidRange.status, 416)
    assert.equal(invalidRange.headers.get('content-range'), 'bytes */8')

    const html = await fetch(`${base}/file?id=${byName['page.html'].id}`)
    assert.equal(html.status, 200)
    assert.equal(html.headers.get('content-type'), 'text/html; charset=utf-8')
    const csp = html.headers.get('content-security-policy')
    assert.ok(csp && csp.includes('sandbox'), 'executable documents are sandboxed')
    assert.ok(!csp.includes('allow-scripts'))
    await html.text()

    const md = await fetch(`${base}/file?id=${byName['notes.md'].id}`)
    assert.equal(md.headers.get('content-type'), 'text/plain; charset=utf-8')
    assert.equal(await md.text(), 'hello markdown')

    const head = await fetch(`${base}/file?id=${byName['photo.png'].id}`, { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.equal(head.headers.get('content-length'), '8')
    assert.equal((await head.arrayBuffer()).byteLength, 0)

    const unknown = await fetch(`${base}/file?id=0123456789abcdef`)
    assert.equal(unknown.status, 404)
    const malformed = await fetch(`${base}/file?id=../../etc/passwd`)
    assert.equal(malformed.status, 404)
    const missing = await fetch(`${base}/nope`)
    assert.equal(missing.status, 404)
    const post = await fetch(`${base}/list`, { method: 'POST' })
    assert.equal(post.status, 405)
    const refreshed = await fetch(`${base}/list?refresh=1`)
    assert.equal(refreshed.status, 200)
    await refreshed.json()

    // A file that was indexed and then removed is no longer served.
    await rm(files.md)
    const gone = await fetch(`${base}/file?id=${byName['notes.md'].id}`)
    assert.equal(gone.status, 404)
  })
})

test('reveal route shows an indexed file in the host file manager and rejects everything else', async () => {
  await withServer(async (root) => {
    const files = {
      md: path.join(root, 'notes.md'),
      png: path.join(root, 'photo.png'),
    }
    await writeFile(files.md, '# notes')
    await writeFile(files.png, Buffer.from([1, 2, 3]))
    return files
  }, async ({ base, files, opened, desktop }) => {
    const list = await (await fetch(`${base}/list`)).json()
    const byName = Object.fromEntries(list.items.map((item) => [item.name, item]))
    const reveal = (body, headers = {}) => fetch(`${base}/reveal`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })

    const ok = await reveal({ id: byName['photo.png'].id })
    assert.equal(ok.status, 200)
    assert.deepEqual(await ok.json(), { opened: true })
    assert.equal(opened.length, 1)
    assert.deepEqual(opened[0].request, { path: files.png, action: 'reveal' })
    assert.equal(opened[0].signal.aborted, false)

    const unknown = await reveal({ id: '0123456789abcdef' })
    assert.equal(unknown.status, 404)
    const malformed = await reveal({ id: '../notes.md' })
    assert.equal(malformed.status, 404)
    assert.equal(opened.length, 1, 'unknown or malformed ids never reach the desktop opener')

    const crossOrigin = await reveal({ id: byName['notes.md'].id }, { origin: 'http://evil.example' })
    assert.equal(crossOrigin.status, 403)
    assert.equal(opened.length, 1)

    const invalidJson = await reveal('{not json')
    assert.equal(invalidJson.status, 400)
    const emptyBody = await reveal('')
    assert.equal(emptyBody.status, 400)

    desktop.canOpen = () => false
    const unavailable = await reveal({ id: byName['notes.md'].id })
    assert.equal(unavailable.status, 501)
    assert.equal((await unavailable.json()).code, 'DESKTOP_UNAVAILABLE')
    desktop.canOpen = () => true

    desktop.open = async () => { throw new Error('opener refused the path') }
    const failed = await reveal({ id: byName['notes.md'].id })
    assert.equal(failed.status, 500)
    assert.equal((await failed.json()).code, 'REVEAL_FAILED')
    assert.equal(opened.length, 1)
    desktop.open = async (request, signal) => { opened.push({ request, signal }) }

    const postList = await fetch(`${base}/list`, { method: 'POST', body: '{}' })
    assert.equal(postList.status, 405)
    const getReveal = await fetch(`${base}/reveal?id=${byName['notes.md'].id}`)
    assert.equal(getReveal.status, 404)

    await rm(files.png)
    const gone = await reveal({ id: byName['photo.png'].id })
    assert.equal(gone.status, 404)
    assert.equal(opened.length, 1, 'a deleted file is rejected before the desktop opener')
  })
})
