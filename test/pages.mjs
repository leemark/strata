// Serve the exact Pages build in a repository subdirectory, with no SPA fallback.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'

const prefix = '/strata/'
const root = resolve('docs')
const errors = new Set()
const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
}
const server = createServer(async (req, res) => {
  let url
  try {
    url = new URL(req.url, 'http://localhost').pathname
    if (!url.startsWith(prefix)) throw new Error('Outside project')
    const path = resolve(root, decodeURIComponent(url.slice(prefix.length)) || 'index.html')
    if (!path.startsWith(root + sep)) throw new Error('Outside folder')
    const content = await readFile(path)
    res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream' })
    res.end(content)
  } catch {
    errors.add(url || req.url)
    res.writeHead(404).end('Not found')
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const app = 'http://127.0.0.1:' + server.address().port + prefix
console.log('Testing the static build at ' + app)
try {
  for (const file of [
    'browser',
    'midi',
    'controllers',
    'pad-play',
    'pad-sounds',
    'layers',
    'session',
    'session-input',
    'effects',
    'samples',
    'export-check',
  ]) {
    const proc = spawn(process.execPath, ['test/' + file + '.mjs'], {
      stdio: 'inherit',
      env: { ...process.env, APP_URL: app },
    })
    const [code] = await once(proc, 'exit')
    assert.equal(code, 0, file + ' failed')
  }
  assert.deepEqual([...errors], [], 'Broken asset URLs while testing the subdirectory build')
  console.log('All Pages checks passed.')
} finally {
  server.close()
  server.closeAllConnections()
}
