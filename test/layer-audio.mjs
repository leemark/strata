import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { build } from 'vite'
import { newProject } from '../src/model.ts'
import { pairedPatch, pairs } from '../src/pad-layers.ts'

// Use Chromium's Web Audio implementation and the same graph as live MIDI
// and WAV bounces. Offline suspension makes mid-note edits sample-repeatable.
const bundle = await build({
  configFile: false,
  logLevel: 'silent',
  build: { lib: { entry: 'src/audio/graph.ts', formats: ['iife'], name: 'AudioGraph' }, write: false },
})
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  headless: true,
  args: ['--disable-dev-shm-usage', '--no-sandbox'],
})
try {
  const page = await browser.newPage()
  await page.addScriptTag({ content: bundle[0].output[0].code })
  const project = newProject()
  project.master = 0.45
  for (const rate of [44100, 48000]) {
    const result = await page.evaluate(
      async ({ project, patch, rate }) => {
        const base = project.tracks[0]
        async function render(patch, changes = [], audio = false) {
          const ctx = new OfflineAudioContext(2, rate * 5, rate)
          const track = { ...base, patch }
          const p = { ...project, tracks: [track] }
          const graph = new AudioGraph.Graph(ctx, p, true)
          const channel = graph.channels.get(track.id)
          if (audio) {
            const input = ctx.createOscillator()
            input.frequency.value = 117
            input.connect(channel.effects.input)
            input.start(0)
            input.stop(3.5)
          } else {
            for (const pitch of [48, 55, 64]) channel.trigger(pitch, 0.35, 0.02, 3.6)
          }
          const points = changes.map(([t, p]) => [ctx.suspend(t), p])
          const rendering = ctx.startRendering()
          for (const [when, next] of points) {
            await when
            graph.update({ ...p, tracks: [{ ...track, patch: next }] })
            await ctx.resume()
          }
          const out = await rendering
          const data = [out.getChannelData(0), out.getChannelData(1)]
          graph.dispose()
          return data
        }
        const silence = [new Float32Array(rate * 5), new Float32Array(rate * 5)]
        function difference(x, y, from = 0, to = 5) {
          let sum = 0,
            count = 0
          for (let c = 0; c < 2; c++)
            for (let i = Math.round(from * rate); i < Math.round(to * rate); i++) {
              sum += (x[c][i] - y[c][i]) ** 2
              count++
            }
          return Math.sqrt(sum / count)
        }
        const { layer, ...a } = patch
        const b = layer.b.patch
        const at = mix => ({ ...patch, layer: { ...layer, mix } })
        const left = await render(a),
          right = await render(b)
        const start = await render(at(0)),
          end = await render(at(100))
        const middle = await render(at(50))
        const dry = mix => ({
          ...at(mix),
          fx: false,
          release: 0.3,
          layer: { ...at(mix).layer, b: { ...layer.b, patch: { ...b, fx: false, release: 0.3 } } },
        })
        const onlyA = await render(dry(0)),
          onlyB = await render(dry(100))
        const moving = await render(dry(0), [
          [1.85, dry(100)],
          [2.75, dry(0)],
        ])
        const added = await render({ ...a, fx: false, release: 0.3 }, [[0.55, dry(100)]])
        const liveLoop = await render(a, [], true)
        const layerLoop = await render(at(100), [], true)
        return {
          diffA: difference(left, start),
          diffB: difference(right, end),
          midA: difference(left, middle),
          midB: difference(right, middle),
          sustainA: difference(onlyA, moving, 1, 1.8),
          sustainB: difference(onlyB, moving, 2.25, 2.74),
          returnedA: difference(onlyA, moving, 3.15, 3.59),
          release: difference(moving, silence, 4.1),
          added: difference(added, silence, 2.8, 3.55),
          addedRelease: difference(added, silence, 4.1),
          loop: difference(liveLoop, layerLoop),
          transition: difference(moving, silence, 1.85, 1.95),
        }
      },
      { project, patch: pairedPatch(pairs[0]), rate }
    )
    for (const key of [
      'diffA',
      'diffB',
      'sustainA',
      'sustainB',
      'returnedA',
      'release',
      'addedRelease',
      'loop',
    ])
      assert.ok(result[key] < 0.00002, key + ' ' + result[key])
    for (const key of ['midA', 'midB', 'transition', 'added'])
      assert.ok(result[key] > 0.003, key + ' ' + result[key])
    console.log(
      '✓ ' +
        rate +
        ' Hz stereo endpoints, two audible pads, held-chord changes without retriggering, release and independent audio input'
    )
  }
} finally {
  await browser.close()
}
