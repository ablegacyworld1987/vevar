import type { Lang } from '../i18n'

/**
 * Speech-to-text through the browser's own SpeechRecognition.
 *
 * Privacy: Vevar never sends anything anywhere, but the browser may. Chrome can
 * recognise speech on the device (processLocally); when it cannot, Chrome sends the
 * audio to Google and Safari to Apple. We try on-device first and only fall back to
 * the browser's online service after the person has agreed to it once.
 */

interface RecResult {
  isFinal: boolean
  0: { transcript: string }
}
interface RecEvent {
  resultIndex: number
  results: ArrayLike<RecResult>
}
interface Rec {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  processLocally?: boolean
  onresult: ((e: RecEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type Availability = 'available' | 'downloadable' | 'downloading' | 'unavailable'
interface RecCtor {
  new (): Rec
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<Availability>
  install?: (o: { langs: string[]; processLocally: boolean }) => Promise<boolean>
}

const LOCALES: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', gu: 'gu-IN' }
const CLOUD_OK = 'vevar.voiceCloudOk'

function ctor(): RecCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export const voiceSupported = () => !!ctor()

/** 'local' = stays on the phone; 'cloud' = browser's online service; null = none. */
export async function voiceMode(lang: Lang): Promise<'local' | 'cloud' | null> {
  const C = ctor()
  if (!C) return null
  if (!C.available) return 'cloud'
  const opts = { langs: [LOCALES[lang]], processLocally: true }
  try {
    const a = await C.available(opts)
    if (a === 'available') return 'local'
    if ((a === 'downloadable' || a === 'downloading') && C.install && (await C.install(opts))) return 'local'
  } catch {
    // Older builds expose available() but reject these options.
  }
  return 'cloud'
}

export const cloudAllowed = () => localStorage.getItem(CLOUD_OK) === '1'
export const allowCloud = () => localStorage.setItem(CLOUD_OK, '1')

export interface Listening {
  stop(): void
}

/**
 * Starts listening. onText gets the words heard so far (interim, then final);
 * onDone fires once when listening ends, with an error code if it failed.
 */
export function listen(
  lang: Lang,
  local: boolean,
  onText: (text: string, final: boolean) => void,
  onDone: (error?: string) => void,
): Listening {
  const C = ctor()
  if (!C) {
    onDone('not-supported')
    return { stop() {} }
  }
  const rec = new C()
  rec.lang = LOCALES[lang]
  rec.continuous = false
  rec.interimResults = true
  rec.maxAlternatives = 1
  if (local) rec.processLocally = true

  let finalText = ''
  let error: string | undefined
  rec.onresult = (e) => {
    let interim = ''
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i]
      if (r.isFinal) finalText += r[0].transcript
      else interim += r[0].transcript
    }
    onText((finalText + interim).trim(), interim === '')
  }
  rec.onerror = (e) => {
    // 'no-speech' and 'aborted' are normal ways to stop, not failures.
    if (e.error !== 'no-speech' && e.error !== 'aborted') error = e.error
  }
  rec.onend = () => onDone(error)
  try {
    rec.start()
  } catch {
    onDone('start-failed')
  }
  return { stop: () => rec.stop() }
}
