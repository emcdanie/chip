// A model's plain name wherever CHIP shows one (26 Nov: "Model claude-opus-5-5" on a session read as a slug). Ids from
// sessions, the Ask panel and runs come in several spellings (claude-opus-5-5, claude-sonnet-4-5-20250929,
// claude:sonnet, qwen3:8b); each is shown by its name and version (Claude Opus 5.5, Claude Sonnet 4.5, Claude Sonnet,
// Qwen3 8B). An id it does not know is shown as it came, never hidden.
const FAMILY = /^(?:anthropic[./:])?claude[-:_ ]?(opus|sonnet|haiku|fable)(?:[-_ ](\d+)(?:[-_.](\d{1,2}))?)?(?:[-_]\d{8})?(?:\[1m\])?$/i;
const cap = (s) => s[0].toUpperCase() + s.slice(1).toLowerCase();

/** The plain name of a model id ("claude-opus-5-5" -> "Claude Opus 5.5"); null and empty stay as they are. */
export function modelName(id) {
  if (id == null || id === '') return id;
  const raw = String(id).trim();
  if (/^claude$/i.test(raw)) return 'Claude';
  const m = raw.match(FAMILY);
  if (m) return [`Claude ${cap(m[1])}`, m[2] ? `${m[2]}${m[3] ? `.${m[3]}` : ''}` : null].filter(Boolean).join(' ');
  // local models: qwen3:8b -> Qwen3 8B, llama3.1:70b -> Llama3.1 70B
  const local = raw.match(/^([a-z][\w.]*?):(\d+(?:\.\d+)?)b$/i);
  if (local) return `${cap(local[1])} ${local[2]}B`;
  return raw;
}
