// The application sees only the Web MIDI interfaces, never a testing hook.
// This fixture can be used against the production bundle or the GitHub Pages URL.
export function virtualMidi() {
  const outputs = new Map(),
    inputs = new Map()
  const names = {
    push: 'Ableton Push 2 Live Port',
    user: 'Ableton Push 2 User Port',
    classic: 'Launchpad S',
    keys: 'Launchkey 49 MK2',
    daw: 'Launchkey 49 MK2 InControl',
    other: 'Studio keyboard',
    rgb: 'Launchpad MK2',
    bad: 'Port in use',
  }
  const log = [],
    requests = []
  const access = { inputs, outputs, onstatechange: null }
  let permission = 'prompt'
  const api = (window.ports = {
    requests,
    log,
    send(id, ...data) {
      const port = inputs.get(id)
      if (!port) throw new Error('Input ' + id + ' is unplugged')
      port.onmidimessage?.({ data: Uint8Array.from(data), target: port })
    },
    available(id) {
      return !!inputs.get(id)?.onmidimessage
    },
    attach(id) {
      const port = {
        id,
        type: 'input',
        state: 'connected',
        name: names[id],
        manufacturer: 'Virtual',
        onmidimessage: null,
        open: async () => {
          if (id === 'bad') throw new Error('Busy')
          return port
        },
        close: async () => port,
      }
      inputs.set(id, port)
      access.onstatechange?.({ port })
    },
    detach(id) {
      const port = inputs.get(id)
      inputs.delete(id)
      port.state = 'disconnected'
      access.onstatechange?.({ port })
    },
    output(id) {
      const name = names[id]
      const port = {
        id: id + '-out',
        type: 'output',
        name,
        state: 'connected',
        send(data) {
          if (port.state === 'disconnected') throw new Error('Unplugged output')
          log.push([id, ...data])
        },
        close: async () => port,
      }
      outputs.set(port.id, port)
      access.onstatechange?.({ port })
    },
    removeOutput(id) {
      const port = outputs.get(id + '-out')
      outputs.delete(port.id)
      port.state = 'disconnected'
      access.onstatechange?.({ port })
    },
    permission(state) {
      permission = state
    },
  })
  for (const id of ['push', 'user', 'classic', 'keys', 'daw']) api.attach(id)
  for (const id of ['push', 'user', 'classic', 'other', 'daw']) api.output(id)
  Object.defineProperty(navigator, 'requestMIDIAccess', {
    configurable: true,
    value: async options => {
      requests.push(options)
      if (permission === 'denied') throw new DOMException('Denied', 'SecurityError')
      return access
    },
  })
  const original = navigator.permissions?.query?.bind(navigator.permissions)
  if (original)
    Object.defineProperty(navigator.permissions, 'query', {
      configurable: true,
      value: async descriptor => {
        if (descriptor.name === 'midi')
          return { state: localStorage.getItem('test:permission') || permission }
        return original(descriptor)
      },
    })
}
