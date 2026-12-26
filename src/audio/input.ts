import { MAX_SAMPLE_SECONDS } from './samples.ts'
import { clamp } from '../model.ts'

// Keep capture in the same clock domain as the synth and the click. A muted
// output keeps the processing graph alive without feeding speakers back in.
const processor = [
  'class ClipInput extends AudioWorkletProcessor {',
  '  constructor(){super();this.port.onmessage=()=>{this.closed=true}}',
  '  process(inputs) {',
  '    if(this.closed)return false',
  '    const data = inputs[0]',
  '    if (data && data.length) this.port.postMessage([currentFrame,data.slice(0,2)])',
  '    return true',
  '  }',
  '}',
  "registerProcessor('strata-input', ClipInput)",
].join('\n')
const installed = new WeakSet<AudioContext>()
async function prepare(ctx: AudioContext) {
  if (!ctx.audioWorklet || installed.has(ctx)) return
  const url = URL.createObjectURL(new Blob([processor], { type: 'application/javascript' }))
  try {
    await ctx.audioWorklet.addModule(url)
    installed.add(ctx)
  } catch {
    // Local files and some embedded webviews block worklet modules.
  } finally {
    URL.revokeObjectURL(url)
  }
}

export class ClipInput {
  level = 0
  channel: -1 | 0 | 1 = -1
  startTime = Infinity
  private stream?: MediaStream
  private source?: MediaStreamAudioSourceNode
  private node?: AudioWorkletNode | ScriptProcessorNode
  private closed = false
  private frames: { start: number; data: Float32Array[] }[] = []
  private ctx: AudioContext
  private interrupted: () => void
  constructor(ctx: AudioContext, interrupted: () => void) {
    this.ctx = ctx
    this.interrupted = interrupted
  }
  async open(deviceId: string) {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error('Audio input needs HTTPS or localhost and a browser with microphone access.')
    const ctx = this.ctx
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        channelCount: { ideal: 2 },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    })
    if (this.closed) {
      stream.getTracks().forEach(t => t.stop())
      return
    }
    this.stream = stream
    await prepare(ctx)
    if (this.closed) return
    this.source = ctx.createMediaStreamSource(stream)
    for (const track of stream.getAudioTracks())
      track.onended = () => {
        if (!this.closed) this.interrupted()
      }
    if (installed.has(ctx)) {
      const node = new AudioWorkletNode(ctx, 'strata-input', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      })
      node.port.onmessage = (e: MessageEvent<[number, Float32Array[]]>) => this.receive(...e.data)
      node.onprocessorerror = () => {
        if (!this.closed) this.interrupted()
      }
      this.node = node
    } else {
      const node = ctx.createScriptProcessor(512, 2, 1)
      node.onaudioprocess = e => {
        const b = e.inputBuffer
        const data = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i).slice())
        this.receive(Math.round(ctx.currentTime * ctx.sampleRate) - b.length, data)
      }
      this.node = node
    }
    const mute = ctx.createGain()
    mute.gain.value = 0
    this.source.connect(this.node).connect(mute).connect(ctx.destination)
  }
  private receive(start: number, data: Float32Array[]) {
    if (this.closed || !data.length) return
    const rate = this.ctx.sampleRate
    if (this.channel !== -1) data = [data[this.channel] ?? data[0]]
    let peak = this.level * 0.96
    for (const channel of data)
      for (let i = 0; i < channel.length; i++) peak = Math.max(peak, Math.abs(channel[i]))
    this.level = Math.min(1, peak)
    if (
      start + data[0].length < this.startTime * rate ||
      start > (this.startTime + MAX_SAMPLE_SECONDS) * rate
    )
      return
    this.frames.push({ start, data })
  }
  firstBeat() {
    if (this.frames.length && Number.isFinite(this.startTime)) return this.result(this.startTime + 0.32)
  }
  result(endTime: number) {
    const rate = this.ctx.sampleRate
    const first = Math.round(this.startTime * rate)
    const count = clamp(Math.round(endTime * rate) - first, 0, rate * MAX_SAMPLE_SECONDS)
    if (count < rate * 0.15 || !this.frames.length)
      throw new Error('No audio reached this slot. Check the input and try again.')
    const channels = this.frames[0].data.length
    const audio = this.ctx.createBuffer(channels, count, rate)
    for (let ch = 0; ch < channels; ch++) {
      const out = audio.getChannelData(ch)
      for (const { start, data } of this.frames) {
        const offset = start - first
        const source = data[ch] ?? data[0]
        if (offset >= count) break
        if (offset + source.length <= 0) continue
        out.set(
          source.subarray(Math.max(0, -offset), Math.min(source.length, count - offset)),
          Math.max(0, offset)
        )
      }
      // Short, length-preserving fades suppress seam clicks.
      const fade = Math.round(rate * 0.003)
      for (let i = 0; i < fade; i++) {
        out[i] *= i / fade
        out[count - 1 - i] *= i / fade
      }
    }
    return audio
  }
  close() {
    this.closed = true
    this.stream?.getTracks().forEach(t => t.stop())
    this.source?.disconnect()
    this.node?.disconnect()
    if (this.node && 'port' in this.node) {
      this.node.port.onmessage = null
      this.node.port.postMessage('stop')
      this.node.port.close()
    }
    if (this.node && 'onaudioprocess' in this.node) this.node.onaudioprocess = null
    this.frames = []
  }
}
