// Produce a no-server, no-network build with media, icons and fonts inline.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, basename } from 'node:path'
import assert from 'node:assert/strict'
const folder = resolve('dist')
const data = async (name, type) =>
  'data:' + type + ';base64,' + (await readFile(resolve(folder, name))).toString('base64')
const html = await readFile(resolve(folder, 'index.html'), 'utf8')
const jsFile = html.match(/src="(\.\/assets\/[^"]+\.js)"/)[1]
const cssFile = html.match(/href="(\.\/assets\/[^"]+\.css)"/)[1]
const icon = await data('strata.svg', 'image/svg+xml')
const script = (await readFile(resolve(folder, jsFile), 'utf8')).replaceAll('./strata.svg', icon)
const sounds = {}
for (const audio of await readdir(resolve(folder, 'sounds'))) {
  if (audio.endsWith('.mp3'))
    sounds[basename(audio, '.mp3')] = await data('sounds/' + audio, 'audio/mpeg')
}
assert.equal(Object.keys(sounds).length, 6)
assert.ok(script.includes('STRATA_SOUNDS'), 'Audio asset resolver must be bundled')
let css = await readFile(resolve(folder, cssFile), 'utf8')
for (const font of await readdir(resolve(folder, 'assets'))) {
  if (font.endsWith('.woff2'))
    css = css.replaceAll('./' + font, await data('assets/' + font, 'font/woff2'))
}
const licenses = await readFile(resolve(folder, 'third-party-notices.txt'), 'utf8')
const output = html
  .replace('./strata.svg', icon)
  .replace(/<script type="module" crossorigin src="[^"]+"><\/script>/, '')
  .replace(/<link rel="stylesheet" crossorigin href="[^"]+">/, () => '<style>' + css + '</style>')
  .replace(
    '</body>',
    () =>
      '<script type="text/plain" id="third-party-notices">' +
      licenses +
      '</script>\n<script>window.STRATA_SOUNDS=' +
      JSON.stringify(sounds) +
      '</script>\n<script type="module">' +
      script.replace(/<\/script/gi, '<\\/script') +
      '</script>\n</body>'
  )
assert.ok(!output.includes('url(./'))
await writeFile(process.argv[2] || 'Strata.html', output)
console.log('Built portable Strata studio ·', Buffer.byteLength(output), 'bytes')
