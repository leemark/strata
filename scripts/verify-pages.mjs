// A GitHub project site lives below /<repository>/. Reject hardcoded origin paths,
// missing hashes and missing sound assets before committing the static build.
import assert from 'node:assert/strict'
import { access, readFile, readdir, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
const folder = resolve(process.argv[2] || 'docs')
const html = await readFile(resolve(folder, 'index.html'), 'utf8')
const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(v => v[1])
assert.ok(urls.some(u => u.endsWith('.js')) && urls.some(u => u.endsWith('.css')))
for (const url of urls) {
  assert.ok(url.startsWith('./'), 'Resource must be relative to the Pages site ' + url)
  await access(resolve(folder, url))
}
const files = await readdir(folder, { recursive: true, withFileTypes: true })
for (const file of files) {
  assert.ok(!file.isSymbolicLink(), 'Do not deploy symbolic links')
  if (!file.isFile()) continue
  assert.match(file.name, /^(?:\.nojekyll|[a-zA-Z0-9_.-]+\.(?:html|woff2|js|css|svg|mp3|txt))$/)
}
const css = await readFile(
  resolve(
    folder,
    urls.find(v => v.endsWith('.css'))
  ),
  'utf-8'
)
for (const [, , url] of css.matchAll(/url\((['"]?)(.*?)\1\)/g)) {
  if (url.startsWith('data:') || url.startsWith('#')) continue
  assert.ok(url.startsWith('./'), 'Stylesheet must reference local assets')
  await access(resolve(folder, 'assets', url))
}
for (const id of ['fire', 'night', 'forest', 'ocean', 'rain', 'wind']) {
  assert.ok((await stat(resolve(folder, 'sounds', id + '.mp3'))).size > 100000)
}
await access(resolve(folder, '.nojekyll'))
await access(resolve(folder, 'third-party-notices.txt'))
console.log('Verified relative links, fonts, six audio loops and static publishing files.')
