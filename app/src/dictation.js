// On-device speech to text, the one engine for every spoken field in CHIP (Elleta, 25 Nov 2026, batch 1: the Ask panel's
// mic used Chrome's default Web Speech, which sends her voice to Google's servers). Why it is here: her audio stays on
// her Mac, and the Ask mic now, and the Needs you dictation later (docs/reference/screens/2026-11-25-dictation/plan.md),
// share one engine and one set of rules instead of each choosing its own.
// Rules, never relaxed:
//   - Recognition runs with processLocally = true, or it does not run. There is no fallback to cloud recognition.
//   - Where on-device speech is missing the mic is disabled and says UNAVAILABLE_HINT.
//   - A missing language pack is installed only after she says yes (the caller asks; this file never installs by itself).
// Sources: MDN, SpeechRecognition.processLocally, SpeechRecognition.available() and install(); Chromium, Intent to Ship:
// On-device Web Speech API (7 Jan 2025).

export const UNAVAILABLE_HINT = 'Use Mac dictation: press fn twice';
export const LANGS = ['en-GB', 'en-US'];
const toState = (s) => (s === 'available' ? 'available' : s === 'downloadable' || s === 'downloading' ? 'needs-pack' : 'unavailable');

export const speechCtor = (w = typeof window !== 'undefined' ? window : {}) => w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;

/* Which engine can run. Returns { state: 'available' | 'needs-pack' | 'unavailable', lang }. 'unavailable' covers no
   SpeechRecognition, no on-device check (so it cannot be proven local), or no pack to get. Never cloud. */
export async function pickEngine(Speech = speechCtor(), langs = LANGS) {
  // an automated browser (the checks) has no speech engine and Speech.available() hangs or crashes its page there
  if (typeof navigator !== 'undefined' && navigator.webdriver) return { state: 'unavailable', lang: langs[0] };
  if (!Speech || typeof Speech.available !== 'function') return { state: 'unavailable', lang: langs[0] };
  let pack = null;
  for (const lang of langs) {
    let s;
    try {
      s = toState(await Speech.available({ langs: [lang], processLocally: true }));
    } catch {
      s = 'unavailable';
    }
    if (s === 'available') return { state: 'available', lang };
    if (s === 'needs-pack' && !pack) pack = lang;
  }
  return pack ? { state: 'needs-pack', lang: pack } : { state: 'unavailable', lang: langs[0] };
}

/* Download the language pack. Call only after she has said yes. Resolves to the new engine pick. */
export async function installPack(Speech = speechCtor(), lang = LANGS[0]) {
  try {
    await Speech.install({ langs: [lang], processLocally: true });
  } catch {
    return { state: 'unavailable', lang };
  }
  return pickEngine(Speech, [lang]);
}

/* A recogniser that is on-device or nothing: null when the browser did not take processLocally. */
export function startRecognizer(Speech, lang, { onText, onEnd }) {
  const r = new Speech();
  r.processLocally = true;
  if (r.processLocally !== true) return null;
  r.lang = lang;
  r.interimResults = true;
  r.onresult = (e) => onText(Array.from(e.results, (x) => x[0].transcript).join(''));
  r.onend = onEnd;
  r.onerror = onEnd;
  r.start();
  return r;
}
