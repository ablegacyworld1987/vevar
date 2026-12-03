import { afterEach, describe, expect, it } from 'vitest'
import { listen, voiceMode, voiceSupported } from './voice'

type Handlers = {
  onresult: ((e: unknown) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}
let last: (Handlers & { lang: string; processLocally?: boolean; started: boolean }) | null = null

class FakeRec {
  lang = ''
  continuous = true
  interimResults = false
  maxAlternatives = 5
  processLocally?: boolean
  onresult: Handlers['onresult'] = null
  onerror: Handlers['onerror'] = null
  onend: Handlers['onend'] = null
  started = false
  constructor() {
    last = this as unknown as typeof last
  }
  start() {
    this.started = true
  }
  stop() {
    this.onend?.()
  }
  abort() {}
}

const result = (index: number, parts: [string, boolean][]) => ({
  resultIndex: index,
  results: parts.map(([transcript, isFinal]) => ({ isFinal, 0: { transcript } })),
})

function install(extra: Record<string, unknown> = {}) {
  Object.assign(FakeRec, extra)
  ;(globalThis as { window?: unknown }).window = { SpeechRecognition: FakeRec }
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window
  delete (FakeRec as unknown as { available?: unknown }).available
  delete (FakeRec as unknown as { install?: unknown }).install
  last = null
})

describe('voice', () => {
  it('reports no support when the browser has no recogniser', async () => {
    ;(globalThis as { window?: unknown }).window = {}
    expect(voiceSupported()).toBe(false)
    expect(await voiceMode('en')).toBeNull()
  })

  it('uses on-device recognition when the browser offers it', async () => {
    install({ available: async () => 'available' })
    expect(await voiceMode('gu')).toBe('local')
  })

  it('downloads the on-device language pack when needed', async () => {
    let installed = ''
    install({
      available: async () => 'downloadable',
      install: async (o: { langs: string[] }) => ((installed = o.langs[0]), true),
    })
    expect(await voiceMode('hi')).toBe('local')
    expect(installed).toBe('hi-IN')
  })

  it('falls back to the online service when on-device is not possible', async () => {
    install({ available: async () => 'unavailable' })
    expect(await voiceMode('en')).toBe('cloud')
    install({ available: async () => Promise.reject(new Error('bad options')) })
    expect(await voiceMode('en')).toBe('cloud')
  })

  it('streams interim words, then the final text, in the chosen language', () => {
    install()
    const heard: [string, boolean][] = []
    let done: string | undefined | null = null
    listen('gu', true, (text, final) => heard.push([text, final]), (e) => (done = e))
    expect(last!.lang).toBe('gu-IN')
    expect(last!.processLocally).toBe(true)
    expect(last!.started).toBe(true)
    last!.onresult!(result(0, [['પેટ્રોલ', false]]))
    last!.onresult!(result(0, [['પેટ્રોલ 500', true]]))
    last!.onend!()
    expect(heard).toEqual([
      ['પેટ્રોલ', false],
      ['પેટ્રોલ 500', true],
    ])
    expect(done).toBeUndefined()
  })

  it('treats silence as a normal stop but reports a blocked microphone', () => {
    install()
    let done: string | undefined | null = null
    listen('en', false, () => {}, (e) => (done = e))
    expect(last!.processLocally).toBeUndefined()
    last!.onerror!({ error: 'no-speech' })
    last!.onend!()
    expect(done).toBeUndefined()

    listen('en', false, () => {}, (e) => (done = e))
    last!.onerror!({ error: 'not-allowed' })
    last!.onend!()
    expect(done).toBe('not-allowed')
  })
})
