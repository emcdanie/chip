// Foundations · content: the code twin of the Figma slot fill (CHIP Dashboard
// 612:61970, state default 612:60963). Roles (each colour's one job), the
// type ramp, the spacing steps, how much of the parts' CSS reads a token,
// the three token tiers (read live from BELLA's CSS), and the token problems. Real data only: the colours
// are BELLA's live values in the page's theme, read from its CSS, their ratios
// measured against the surface; the rest is data/foundations.json (sync-foundations,
// from BELLA's token files and its parts' CSS). BELLA parts and Flow only.
//
// The control bar (Figma 612:60963 / table 800:79888): filter the colour
// roles by name, All / Used / Used by nothing, and the Cards | Table switch
// (Elleta, 20 Nov: "B, the switch"). The Table lists every colour role BELLA
// ships with its Chip light and dark values, contrast on the surface and the
// parts that use it (data/bella.json palette and tokenUsage).
//
// The Light and Dark columns are DataTable swatch columns: one square of one
// colour per cell, each in its own theme, with the hex in the number face
// (Elleta, 22 Nov: "the swatches are still missing").
// Gaps: Figma's Columns menu. The tier chain (Figma: pick a token, see where it comes from and
// where it goes, drawn with connectors) waits on the connector tile; the
// Figma states sent to Claude / checking / tested / check failed wait on a
// fix route for token problems (CHIP has none yet).
import { planRun } from '../templates/RunPlan.jsx';
import { useEffect, useRef, useState } from 'react';
import Card from '@bella/components/Card/Card';
import SectionHead from '@bella/components/SectionHead/SectionHead';
import TextStack from '@bella/components/TextStack/TextStack';
import Swatch from '@bella/components/Swatch/Swatch';
import TypeSpecimen from '@bella/components/TypeSpecimen/TypeSpecimen';
import Tooltip from '@bella/components/Tooltip/Tooltip';
import SpacingStep from '@bella/components/SpacingStep/SpacingStep';
import RadiusTile from '@bella/components/RadiusTile/RadiusTile';
import EasingCurve, { DurationBar, EASING_POINTS } from '@bella/components/EasingCurve/EasingCurve';
import Progress from '@bella/components/Progress/Progress';
import ListRow from '@bella/components/ListRow/ListRow';
import Button from '@bella/components/Button/Button';
import NoResults from '../templates/NoResults.jsx';
import EmptyState from '@bella/components/EmptyState/EmptyState';
import FilterChip from '@bella/components/FilterChip/FilterChip';
import SegmentedControl from '@bella/components/SegmentedControl/SegmentedControl';
import DataTable from '@bella/components/DataTable/DataTable';
import Tag from '@bella/components/Tag/Tag';
import StatusDot from '@bella/components/StatusDot/StatusDot';
import Link from '@bella/components/Link/Link';
import SearchField from '@bella/components/SearchField/SearchField';
import Marker from '@bella/components/Marker/Marker';
import Notification from '@bella/components/Notification/Notification';
import Step from '@bella/components/Step/Step';
import Flow from '../templates/Flow.jsx';
import Toasts from '../templates/Toasts.jsx';
import Toast from '@bella/components/Toast/Toast';
import useCached from '../templates/useCached.js';
import useNarrow from '../templates/useNarrow.js';
import { markOf } from '../templates/marks.js';
import Loading from '../templates/Loading.jsx';

// Figma's role groups and the Chip token behind each swatch; `fill` marks a
// colour that sits under text (its ratio is not the point), `base` the grounds
const ROLES = [
  { name: 'Surface', job: 'what things sit on', items: [['surface', '--color-background-surface', 'base'], ['ground', '--color-background-default', 'base'], ['subtle', '--color-background-subtle', 'base']] },
  { name: 'Text', job: 'words, strongest to quietest', items: [['default', '--color-content-default'], ['body', '--color-content-body'], ['subtle', '--color-content-subtle']] },
  { name: 'Border', job: 'edges and dividers', items: [['default', '--color-border-default'], ['strong', '--color-border-strong'], ['ink', '--color-border-ink']] },
  { name: 'Action', job: 'only what you can press', items: [['action', '--color-background-brand', 'fill'], ['on action', '--color-content-brand-knockout'], ['selected', '--color-background-brand-subtle-hover', 'fill']] },
  // status words use the text roles (an error message is content-utility-error, 8.8:1, never the 4:1 mark;
  // user test 21 Nov, item 7), named as their tokens so Cards and Table answer "error" the same way
  { name: 'Status', job: 'only for state', items: [['success', '--color-content-utility-success'], ['attention', '--color-background-utility-warning-mark', 'fill'], ['error', '--color-content-utility-error'], ['warning', '--color-content-utility-warning'], ['info', '--color-content-utility-info']] },
  { name: 'Highlight', job: 'annotation, focus and the logo', items: [['wash', '--color-background-utility-warning', 'fill'], ['focus', '--color-border-focus'], ['pin', '--color-background-accent-1'], ['target', '--color-border-brand'], ['logo blue', '--color-background-accent-3'], ['logo red', '--color-background-accent-4']] },
];
// an "on X" colour is measured on X, never on the white surface (data check, 22 Nov: "on action" said 16.2:1 on
// white; on the action fill it is 7.1:1). The ground each one is made for, by its token's name.
const ON = { '--color-content-brand-knockout': ['--color-background-brand', 'action'], '--color-content-on-accent-1': ['--color-background-accent-1', 'pin'] };
// Figma's type ramp: the TypeSpecimen size, the words set in it and the token that sets it. Every step
// the specimen can draw, named by what sets in it in CHIP (body and labels 16, headings 18, titles 20).
const RAMP = [
  ['display-page', 'page', '--typography-font-size-display-page'],
  ['display-section', 'section', '--typography-font-size-display-section'],
  ['subsection', 'subsection', '--typography-font-size-28'],
  ['xl', 'xl', '--typography-font-size-22'],
  ['base', 'title', '--typography-font-size-20'],
  ['sm', 'heading', '--typography-font-size-18'],
  ['tag', 'body', '--typography-font-size-16'],
];
const TIERS = [
  ['definitions', 'Definitions', 'The plain scale: every colour, size and step'],
  ['theme', 'Theme', 'What a value is for: surface, text, action'],
  ['component', 'Component', 'One part’s own token, only when it must differ'],
];

/* ---- colour maths: the live value of a token and its contrast on the surface ---- */
// the computed colour's channels: the browser always reports them as numbers (r, g, b, then alpha if any)
function channels(css) {
  const n = String(css).match(/[\d.]+/g)?.map(Number);
  if (!n || n.length < 3) return null;
  return { r: n[0], g: n[1], b: n[2], a: n.length > 3 ? n[3] : 1 };
}
const lum = ({ r, g, b }) => {
  const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const over = (c, bg) => ({ r: c.r * c.a + bg.r * (1 - c.a), g: c.g * c.a + bg.g * (1 - c.a), b: c.b * c.a + bg.b * (1 - c.a), a: 1 });
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const hex = ({ r, g, b }) => `#${[r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('').toUpperCase()}`;

/** Each role's live colour in the page's theme, read through a probe so var() chains
    resolve; read again when the theme changes, so a swatch's hex and ratio name the
    colour it shows (audit 11: dark swatches named their light values). */
function useRoles() {
  const [roles, setRoles] = useState(null);
  const [theme, setTheme] = useState(() => document.documentElement.getAttribute('data-theme') || 'chip-light');
  useEffect(() => {
    const root = document.documentElement;
    const watch = new MutationObserver(() => setTheme(root.getAttribute('data-theme') || 'chip-light'));
    watch.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    const probe = document.createElement('span');
    probe.setAttribute('data-theme', theme);
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    document.body.appendChild(probe);
    const read = (v) => {
      probe.style.color = `var(${v})`;
      return channels(getComputedStyle(probe).color);
    };
    const surface = read('--color-background-surface');
    setRoles(
      ROLES.map((g) => ({
        ...g,
        items: g.items
          .map(([name, token, kind]) => {
            const c = read(token);
            if (!c || !surface) return null;
            const ground = ON[token] ? read(ON[token][0]) : null;
            const bg = ground ? over(ground, surface) : surface;
            const solid = over(c, bg);
            const words = c.a < 1 ? `${hex(c)} at ${Math.round(c.a * 100)}%` : hex(c);
            // a translucent line shows its colour and strength, no ratio (Figma: "its hex at 20%"), so the swatch keeps one line
            return { name, token, color: `var(${token})`, hex: words, ratio: kind ?? (c.a < 1 ? undefined : `${ratio(solid, bg).toFixed(1)}:1${ground ? ` on ${ON[token][1]}` : ''}`) };
          })
          .filter(Boolean),
      })),
    );
    probe.remove();
  }, [theme]);
  return roles;
}

function Roles({ roles, empty, onOpen }) {
  // two groups to a row from a 1440 window, as Figma draws it (audit 10); below, one group a row,
  // so swatches in a row share one height (rule 15); three swatches a row, two below 768 and one below 480, so a name never breaks mid-word (audit 9 at 320)
  const narrow = useNarrow(1440);
  const two = useNarrow(768);
  const one = useNarrow(480);
  const per = one ? 1 : two ? 2 : 3;
  const count = roles.reduce((n, g) => n + g.items.length, 0);
  return (
    <Card>
      <Flow gap={24}>
        <SectionHead icon="Palette" iconTone="info" title="Roles" description="What each colour is for, one job each" />
        {count ? null : empty}
        {/* Figma pairs the groups two to a row: Surface | Text, Border | Action, Status | Highlight */}
        <Flow gap={24}>
          {[0, 2, 4].map((i) => (
            <Flow key={i} direction={narrow ? 'column' : 'row'} gap={24} equal>
              {roles.slice(i, i + 2).filter((g) => g.items.length).map((g) => (
                <Flow key={g.name} gap={12} aria-label={g.name}>
                  {/* a section description is in the reading face (Fonts rule) */}
                  {/* the group's head ends in ↗, opening its colours in the table (Figma Flow 4, screen 1) */}
                  <ListRow as="div" layout="stacked" title={g.name} description={g.job} trailing="ArrowUpRight" onClick={() => onOpen(g.name)} />
                  {/* equal columns, as Figma; a short last row keeps the column widths */}
                  {/* each row is its own list, so every <li> sits in a <ul> (audit 21 Nov) */}
                  <Flow gap={8} role="group" aria-label={`${g.name} colours`}>
                    {g.items.map((x, i) => i).filter((i) => i % per === 0).map((i) => (
                      <Flow key={i} as="ul" direction="row" gap={8} equal>
                        {Array.from({ length: per }, (_, k) => k).map((k) => {
                          const sw = g.items[i + k];
                          return sw ? (
                            <li key={sw.token}>
                              <Swatch color={sw.color} name={sw.name} hex={sw.hex} ratio={sw.ratio} />
                            </li>
                          ) : (
                            <li key={`gap-${k}`} aria-hidden="true" />
                          );
                        })}
                      </Flow>
                    ))}
                  </Flow>
                </Flow>
              ))}
            </Flow>
          ))}
        </Flow>
      </Flow>
    </Card>
  );
}

/* What the app's own CSS asks for: every var(--…) it references, read from the loaded stylesheets,
   with the value it resolves to here. Foundations states only this (audit 3, item 9: "form" and a
   five-size ramp described things the app doesn't do). */
function useInUse(prefix) {
  const [used, setUsed] = useState(null);
  useEffect(() => {
    const names = new Set();
    for (const sheet of document.styleSheets) {
      let rules;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const r of rules) for (const m of r.cssText.matchAll(/var\((--[a-z0-9-]+)/g)) if (m[1].startsWith(prefix)) names.add(m[1]);
    }
    const root = getComputedStyle(document.documentElement);
    setUsed([...names].map((n) => ({ name: n, value: root.getPropertyValue(n).trim() })));
  }, [prefix]);
  return used;
}

/* What each size is for, and where BELLA sets it (CHIP Fix plans rule, 23 Nov: "Type sizes show on hover what each is used
   for and where"). "For" is the step's job in CHIP's ramp (body and labels 16, headings 18, titles 20, display above);
   "Where" is read from BELLA's own part styles: every part whose CSS sets that size token. Loaded on first hover. */
const FOR = {
  page: 'The page title',
  section: 'Section titles',
  subsection: 'Big numbers, subsections',
  xl: 'Titles that lead a list',
  title: 'Titles in cards, drawers',
  heading: 'Group and card headings',
  body: 'Reading text; the floor',
};
const PART_CSS = import.meta.glob('@bella/components/*/*.module.css', { query: '?raw', import: 'default' });
let partsBySize = null;
async function whereSet() {
  if (partsBySize) return partsBySize;
  const out = {};
  await Promise.all(
    Object.entries(PART_CSS).map(async ([path, load]) => {
      const css = await load();
      const part = path.split('/').at(-2);
      for (const m of css.matchAll(/font-size:\s*var\((--typography-font-size-[\w-]+)\)/g)) (out[m[1]] ??= new Set()).add(part);
    }),
  );
  partsBySize = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].sort()]));
  return partsBySize;
}
function TypeStep({ size, name, token, px }) {
  const [where, setWhere] = useState(null);
  const read = () => where ?? whereSet().then((w) => setWhere(w[token] ?? [])).catch(() => setWhere([]));
  // short lines: BELLA's rich tooltip keeps each line whole, so each must fit a 320 screen
  const rows = where == null ? ['Reading BELLA’s parts'] : where.length ? [`Set by ${where.length} BELLA ${where.length === 1 ? 'part' : 'parts'}`, `such as ${where.slice(0, 2).join(', ')}`] : ['No BELLA part sets it'];
  return (
    <Tooltip kind="rich" placement="top" label={`${px || '—'} · ${name}`} rows={[`For: ${FOR[name] ?? 'not named yet'}`, ...rows]}>
      <Flow tabIndex={0} aria-label={`${name}, ${px}`} onPointerEnter={read} onFocus={read} style={{ flex: '1 1 auto', minInlineSize: 0 }}>
        <TypeSpecimen size={size} name={name} sizeLabel={px || '—'} />
      </Flow>
    </Tooltip>
  );
}

function TypeRamp() {
  const [sizes, setSizes] = useState({});
  useEffect(() => {
    const root = getComputedStyle(document.documentElement);
    setSizes(Object.fromEntries(RAMP.map(([, , v]) => [v, root.getPropertyValue(v).trim()])));
  }, []);
  // the distinct sizes the app's CSS sets, whatever token names them
  const used = useInUse('--typography-');
  const inUse = used ? new Set(used.filter((u) => /font-size/.test(u.name) && u.value).map((u) => u.value)).size : null;
  return (
    // fills its row beside Tokenized, the steps spread down the card, each step's size at the right edge (approved
    // Foundations, 15 Nov; her 24 Nov review: the card hugged its content and stood shorter than Tokenized)
    <Card>
      <Flow gap={16} grow="last" style={{ flex: '1 1 auto' }}>
        <SectionHead size="card" icon="Page" iconTone="info" title="Type ramp" description={inUse ? `${RAMP.length} of the ${inUse} sizes in use` : 'Reading the sizes in use'} showDescription />
        <Flow gap={8} justify="between">
          {RAMP.map(([size, name, v]) => (
            <TypeStep key={size} size={size} name={name} token={v} px={sizes[v]} />
          ))}
        </Flow>
      </Flow>
    </Card>
  );
}

/* Tokenized (her 24 Nov review: the alert stays, the big Token problems card goes, and the alert opens this view
   where the problems are, with an action there). Each kind of value as a bar; the values that aren't tokens yet are
   named under the bars, and one plan covers them all (batches, not rows: one Send, a plan to read first). */
function Tokenized({ rows, source }) {
  // the snapshot's commit and day, so a stale count shows its age (data check, 22 Nov)
  const from = source?.commit ? ` · BELLA @ ${source.commit}, ${new Date(source.committedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : '';
  const open = rows.filter((r) => r.not.length);
  const raw = open.reduce((n, r) => n + r.not.length, 0);
  const parts = [...new Set(open.flatMap((r) => r.not.map((n) => n.component)))];
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState(null);
  const plan = async () => {
    setBusy(true);
    try {
      const brief = [
        `Replace the ${raw} raw values in BELLA's parts with tokens. Each line is file:line and the declaration:`,
        ...open.flatMap((r) => [`${r.p} (${r.tokens}):`, ...r.not.map((n) => `- ${n.file}:${n.line} ${n.decl}`)]),
        'Use an existing token only; ask before adding or changing one.',
      ].join('\n');
      // the plan opens first (templates/RunPlan.jsx); its Approve sends it and says so
      await planRun({ brief, title: `Tokens for ${raw} raw values in ${parts.length} parts`, from: 'Foundations', steps: open.flatMap((r) => r.not.map((n, i) => ({ id: `${r.p}-${i}`, title: `${n.component}: ${n.decl}`, line: `${n.file}:${n.line}` }))) });
    } catch (e) {
      if (!e.shown) setSaid({ tone: 'danger', text: `Not sent: ${e.message}.` });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <Flow gap={16} id="tokenized" aria-label="Tokenized">
        <SectionHead size="card" icon="Code" iconTone="info" title="Tokenized" description={`Values that use a token${from}`} showDescription />
        <Flow gap={12}>
          {rows.map((r) => (
            <Progress drawIn key={r.p} label={r.p} value={`${r.ok} of ${r.decl} values`} fill={r.decl ? (100 * r.ok) / r.decl : 0} tone={r.ok === r.decl ? 'success' : 'attention'} />
          ))}
        </Flow>
        {open.length ? (
          <Flow gap={16}>
            <TextStack body={<><Marker>{`${raw} values`}</Marker>{` in ${parts.length} ${parts.length === 1 ? 'part' : 'parts'} aren’t tokens yet: ${open.map((r) => `${r.not.length} ${r.p.toLowerCase()}`).join(', ')}.`}</>} />
            <Flow direction="row" justify="end">
            <Button variant="secondary" size="sm" disabled={busy} onClick={plan}>
              {busy ? 'Opening the plan…' : `Plan the fix for all ${raw}`}
            </Button>
            </Flow>
          </Flow>
        ) : null}
        {said ? (
          <Toasts>
            <Toast tone={said.tone} onClose={() => setSaid(null)}>
              {said.text}
            </Toast>
          </Toasts>
        ) : null}
      </Flow>
    </Card>
  );
}

/* BELLA's colour tokens in the page's theme, read from its own CSS (CSSOM keeps var() as
   written), sorted into Figma's three tiers: definitions (ramps), theme (background,
   content, border roles) and component (a part's own token pointing at a role). */
const THEME_ROLE = /^--color-(background|content|border)-/;
function useTokenTiers() {
  const [state, setState] = useState(null);
  useEffect(() => {
    const read = () => {
      const theme = document.documentElement.getAttribute('data-theme') || 'chip-light';
      const val = new Map();
      for (const sheet of [...document.styleSheets]) {
        let rules;
        try {
          rules = sheet.cssRules;
        } catch {
          continue;
        }
        for (const r of [...rules]) {
          // ':root, [data-theme=bella-light]' holds the ramps; the theme's own block overrides it after
          const sels = (r.selectorText ?? '').split(',').map((x) => x.trim().replace(/"/g, ''));
          if (!sels.includes(':root') && !sels.includes(`[data-theme=${theme}]`)) continue;
          for (const name of [...r.style]) if (name.startsWith('--')) val.set(name, r.style.getPropertyValue(name).trim());
        }
      }
      const ref = (v) => v?.match(/^var\((--[\w-]+)\)$/)?.[1] ?? null;
      const tierOf = (n) => (THEME_ROLE.test(n) ? 'theme' : n.startsWith('--color-') ? 'definitions' : ref(val.get(n)) && THEME_ROLE.test(ref(val.get(n))) ? 'component' : null);
      const tokens = [...val.keys()].filter((n) => tierOf(n)).map((n) => ({ name: n, tier: tierOf(n), to: ref(val.get(n)) }));
      setState({ tokens, byName: new Map(tokens.map((t) => [t.name, t])) });
    };
    read();
    const watch = new MutationObserver(read);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => watch.disconnect();
  }, []);
  return state;
}

/* Figma's row words: the last step as the name, the rest as its group ("color/brand/blue"). */
function words(t) {
  const bits = t.name.replace(/^--/, '').split('-');
  if (t.tier === 'component') {
    const part = bits.slice(0, 2).join('-');
    return { title: bits.slice(2).join('-') || part, sub: part };
  }
  if (t.tier === 'theme') return { title: bits.slice(2).join('-'), sub: `color/${bits[1]}` };
  return { title: bits[bits.length - 1], sub: bits.slice(0, -1).join('/') };
}

const START = '--nav-list-current-background'; // Figma's picked token
// a group path may break after its slashes, never mid-word: a <wbr>, which a screen reader skips
const slashBreaks = (t) => t.split('/').flatMap((w, i) => (i ? ['/', <wbr key={i} />, w] : [w]));
const PART_ROWS = 5;

/* A token's live colour as hex in the page's theme, read through a probe so var() chains resolve. */
function liveHex(name) {
  const probe = document.createElement('span');
  probe.setAttribute('data-theme', document.documentElement.getAttribute('data-theme') || 'chip-light');
  probe.style.position = 'absolute';
  probe.style.visibility = 'hidden';
  document.body.appendChild(probe);
  probe.style.color = `var(${name})`;
  const c = channels(getComputedStyle(probe).color);
  probe.remove();
  return c ? (c.a < 1 ? `${hex(c)} ${Math.round(c.a * 100)}%` : hex(c)) : null;
}

/* Tiers (Figma 612:62034, rebuilt 23 Nov after "i dont understand the tiers thing at all"): the three Figma
   columns of four tokens become a picker (search and the three tier names as FilterChips, as History does)
   and the picked token's chain: plain colour, what it is for, where it is used, in three numbered steps.
   Rows keep Figma's look: the colour sample, the token's name, its group underneath, the light-blue selected row.
   Gap (named for the library): Figma draws a curved blue line from row to row across columns; the picker has
   one list, so the chain's steps stand in for it, and Step draws a line, not an arrow, between them. */
/* A change to the picked colour: the plan opens first (templates/RunPlan.jsx); Approve sends it. */
function sendChange(pick, role, parts) {
  const brief = [`Change ${role ? role.name : pick.name} (picked on Foundations). It reaches ${parts.length} parts, listed here:`, ...parts.map((n) => `- ${n}`), 'Say which parts change and what each looks like before editing. Ask before changing a public token.'].join('\n');
  planRun({ brief, title: `Change ${(role ?? pick).name.replace(/^--/, '')}`, from: 'Foundations', steps: parts.slice(0, 8).map((n, i) => ({ id: `p${i}`, title: `Check ${n}` })) }).catch(() => {});
}

function Tiers({ bella }) {
  // picker beside the chain only where each keeps a readable width (1200 and up); below, they stack
  const narrow = useNarrow(1200);
  const phone = useNarrow(480); // the chain's tags move into their line below this
  const data = useTokenTiers();
  const [picked, setPicked] = useState(START);
  const [tier, setTier] = useState('component');
  const [q, setQ] = useState('');
  const [allParts, setAllParts] = useState(false);
  // where the six rows start; set by the first click and cleared when the search or the tier changes
  const [win, setWin] = useState(null);
  useEffect(() => setWin(null), [q, tier]);
  if (!data) return null;
  const { tokens, byName } = data;
  const pick = byName.get(picked) ?? tokens.find((t) => t.tier === 'component');
  const count = (k) => tokens.filter((t) => t.tier === k).length;
  const total = TIERS.reduce((n, [k]) => n + count(k), 0);
  const plain = (t) => t.name.replace(/^--color-/, '').replace(/-/g, ' ');
  const roleName = (t) => `color/${t.name.replace(/^--color-/, '').replace('-', '/')}`;

  // the chain, up through what the token points at and down to the first token that points at it
  let def = null;
  let role = null;
  let comps = [];
  if (pick.tier === 'component') {
    role = byName.get(pick.to) ?? null;
    comps = [pick];
  } else if (pick.tier === 'theme') {
    role = pick;
    comps = tokens.filter((t) => t.tier === 'component' && t.to === pick.name);
  } else {
    def = pick;
    role = tokens.find((t) => t.tier === 'theme' && t.to === pick.name) ?? null;
    comps = role ? tokens.filter((t) => t.tier === 'component' && t.to === role.name) : [];
  }
  if (!def && role) def = byName.get(role.to) ?? null;
  const rolesOfDef = def ? tokens.filter((t) => t.tier === 'theme' && t.to === def.name).length : 0;
  // parts: those whose CSS reaches the role (measured by sync-bella), or the one part that owns a component token
  const owner = pick.tier === 'component' ? (bella.components ?? []).filter((c) => pick.name.startsWith(`--${c.id}-`)).sort((a, b) => b.id.length - a.id.length)[0] : null;
  const parts = role ? (bella.tokenUsage?.[role.name] ?? []) : [];
  const partList = owner && !parts.includes(owner.name) ? [owner.name, ...parts] : parts;
  const also = role ? (bella.tokenUsageOther?.[role.name] ?? []) : [];
  const idOf = (n) => (bella.components ?? []).find((c) => c.name === n)?.id;
  const shown = allParts ? partList : partList.slice(0, PART_ROWS);
  const list = (items, max = 3) => (items.length > max ? `${items.slice(0, max).join(', ')} and ${items.length - max} more` : items.join(', '));

  // the picker: search and tier, six rows at most
  const words1 = q.trim().toLowerCase().replace(/[\s/]+/g, '-');
  // the list keeps its order and stays put: a click only highlights (her 24 Nov review: clicking moved the list up). Six
  // rows at most; the first window shows the picked token, and picking inside it never moves it
  const matches = tokens.filter((t) => t.tier === tier && (!words1 || t.name.includes(words1)));
  const at = matches.findIndex((t) => t.name === pick.name);
  const from = win ?? (at >= 6 ? at - 5 : 0);
  const rows = matches.slice(from, from + 6);
  const tierJob = TIERS.find(([k]) => k === tier)?.[2];

  return (
    <Card>
      <Flow gap={24}>
        <SectionHead icon="ViewGrid" iconTone="info" title="Tiers" description="Where does this colour come from, and what breaks if I change it?" number={total} words="colour tokens · 3 tiers" />
        {/* the answer for the picked token: how many parts a change reaches, and the next step (her 23 Nov, "what value is it adding") */}
        <Flow direction={narrow ? 'column' : 'row'} gap={12} justify="between" align={narrow ? undefined : 'center'} grow={narrow ? undefined : 'first'}>
          <TextStack body={role ? <>{`Changing ${words(pick).title} reaches `}<Marker>{`${partList.length} ${partList.length === 1 ? 'part' : 'parts'}`}</Marker>{`${also.length ? ` and ${also.length} more ${also.length === 1 ? 'reader' : 'readers'}` : ''}.`}</> : 'Pick a token to see how many parts a change would reach.'} />
          <Flow direction="row" gap={8} wrap justify="end">
            {partList[0] && idOf(partList[0]) ? <Button variant="secondary" size="sm" onClick={() => { window.location.hash = `#/system/components/${idOf(partList[0])}`; }}>Open the parts</Button> : null}
            {partList.length ? <Button variant="secondary" size="sm" onClick={() => sendChange(pick, role, partList)}>Send a change</Button> : null}
          </Flow>
        </Flow>
        <Flow direction={narrow ? 'column' : 'row'} gap={24} equal align={narrow ? undefined : 'start'}>
          <Flow gap={16}>
            <SearchField label="Find a colour token" placeholder="Find a colour token…" showShortcut={false} value={q} onChange={setQ} />
            <Flow direction="row" gap={8} wrap align="center" aria-label="Which tier">
              {TIERS.map(([k, name]) => (
                <FilterChip key={k} selected={tier === k} onClick={() => setTier(k)}>{`${name} ${count(k)}`}</FilterChip>
              ))}
            </Flow>
            <TextStack body={tierJob} />
            {rows.length ? (
              <Flow as="ul" gap={4} aria-label={`${tier} tokens`}>
                {rows.map((t) => (
                  // a long group may break after a slash, never mid-word (320); no ↗: picking selects here, it doesn't go anywhere
                  <ListRow key={t.name} layout="stacked" swatch={`var(${t.name})`} title={words(t).title} description={slashBreaks(words(t).sub)} selected={t.name === pick.name} onClick={() => (setWin(from), setPicked(t.name))} />
                ))}
              </Flow>
            ) : (
              <NoResults noun="tokens" what={`“${q.trim()}” in this tier`} on={q.trim() ? [{ key: 'q', label: `search “${q.trim()}”`, onRemove: () => setQ('') }] : []} />
            )}
            {matches.length > rows.length ? <TextStack body={`Showing ${from + 1} to ${from + rows.length} of ${matches.length}. Type to narrow it down.`} /> : null}
          </Flow>
          {/* the picked token's chain reads as the secondary half: behind a visible line, under a small label */}
          <Flow gap={16} style={narrow ? { borderBlockStart: 'var(--border-width-1) solid var(--color-border-default)', paddingBlockStart: 'var(--spacing-24)' } : { borderInlineStart: 'var(--border-width-1) solid var(--color-border-default)', paddingInlineStart: 'var(--spacing-24)' }}>
            <TextStack overline="Its chain" title={words(pick).title} subtitle={pick.name.replace(/^--/, '')} />
            <Flow as="ol" gap={0} aria-label="Where this token comes from and where it goes">
              <Step
                state="pending" showConnector={false}
                icon="Palette"
                title={def ? `Plain colour: ${plain(def)}` : 'Plain colour: none found'}
                // under 480 the tag beside the title left it two letters a line (25 Nov): the value goes into the line instead
                detail={`The plain scale every colour starts from${phone && def && liveHex(def.name) ? ` · ${liveHex(def.name)}` : ''}`}
                tag={!phone && def && liveHex(def.name) ? <Tag tone="neutral" count={liveHex(def.name)} /> : undefined}
              />
              <Step
                state="pending" showConnector={false}
                icon="ViewGrid"
                title={role ? `What it is for: ${roleName(role)}` : 'What it is for: nothing yet'}
                detail={role ? `A job: where this colour goes${rolesOfDef > 1 ? `. ${rolesOfDef} roles share this colour` : ''}` : 'No role points at this colour yet'}
              />
              <Step
                state="pending" showConnector={false}
                icon="Code"
                title={partList.length ? `Where it is used: ${list(partList)}` : 'Where it is used: no part yet'}
                detail={partList.length ? phone ? `${partList.length} ${partList.length === 1 ? 'part reads' : 'parts read'} it in CSS, directly or through the part's own token` : "Parts whose CSS reads it, directly or through the part's own token" : `Defined, no part uses it yet${also.length ? '' : '.'}`}
                tag={!phone && partList.length ? <Tag tone="info" count={`${partList.length} ${partList.length === 1 ? 'part' : 'parts'}`} /> : undefined}
              />
            </Flow>
            {shown.length ? (
              <Flow as="ul" gap={4} aria-label="Parts that use it">
                {shown.map((n) => (
                  <ListRow key={n} layout="stacked" title={n} trailing href={idOf(n) ? `#/system/components/${idOf(n)}` : undefined} />
                ))}
              </Flow>
            ) : null}
            {partList.length > PART_ROWS ? (
              <Flow direction="row" justify="end">
                <Button variant="tertiary" size="sm" onClick={() => setAllParts(!allParts)}>{allParts ? 'Show fewer' : `Show all ${partList.length}`}</Button>
              </Flow>
            ) : null}
            {also.length ? <TextStack body={`Also read by ${also.map((u) => (u.kind === 'foundation' ? `${u.name} (a BELLA foundation)` : u.name)).join(', ')}.`} /> : null}
          </Flow>
        </Flow>
        <TextStack body={`Read from BELLA's CSS in the ${document.documentElement.getAttribute('data-theme') === 'chip-dark' ? 'dark' : 'light'} Chip theme; parts from each part's own CSS.`} />
      </Flow>
    </Card>
  );
}


/** Every colour role BELLA ships, with its live Chip light and dark value, contrast on the light surface and the parts that use it. */
function useAllRoles(bella) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    if (!bella) return undefined;
    const probe = (theme) => {
      const el = document.createElement('span');
      el.setAttribute('data-theme', theme);
      el.style.position = 'absolute';
      el.style.visibility = 'hidden';
      document.body.appendChild(el);
      return el;
    };
    const light = probe('chip-light');
    const dark = probe('chip-dark');
    const read = (el, v) => {
      if (!getComputedStyle(el).getPropertyValue(v).trim()) return null;
      el.style.color = `var(${v})`;
      return channels(getComputedStyle(el).color);
    };
    const surface = read(light, '--color-background-surface');
    // an "on X" role is measured on X (ON above), the rest on the light surface
    const groundOf = (t) => (ON[t] && read(light, ON[t][0]) ? over(read(light, ON[t][0]), surface) : surface);
    const nameOf = Object.fromEntries((bella.components ?? []).map((c) => [c.name, c.id]));
    const words = (c) => (c.a < 1 ? `${hex(c)} ${Math.round(c.a * 100)}%` : hex(c));
    const out = Object.keys(bella.palette ?? {})
      .filter((t) => t.startsWith('--color-'))
      .map((t) => {
        const l = read(light, t);
        const d = read(dark, t);
        if (!l || !d || !surface) return null;
        const used = bella.tokenUsage?.[t] ?? [];
        // readers that are not parts (a BELLA foundation, CHIP's own app): measured by sync-bella
        const other = bella.tokenUsageOther?.[t] ?? [];
        return {
          token: t,
          role: t.replace(/^--color-/, ''),
          light: words(l),
          dark: words(d),
          contrast: /^--color-background-/.test(t) ? 'Base' : `${ratio(over(l, groundOf(t)), groundOf(t)).toFixed(1)}:1${ON[t] ? ` on ${ON[t][1]}` : ''}`,
          ratio: /^--color-background-/.test(t) ? 0 : ratio(over(l, groundOf(t)), groundOf(t)),
          used: used.length,
          other,
          inUse: used.length + other.length,
          firstPart: used[0] ? nameOf[used[0]] ?? null : null,
        };
      })
      .filter(Boolean);
    light.remove();
    dark.remove();
    setRows(out);
  }, [bella]);
  return rows;
}

const VIEWS = [
  { value: 'cards', label: 'Cards' },
  { value: 'table', label: 'Table' },
];

/* A colour no part reads: the plan opens first (templates/RunPlan.jsx); Approve sends it. */
function wireIt(r) {
  const brief = [`${r.token} is defined in BELLA's tokens and no part, foundation or CHIP page reads it (measured by sync-bella across src/components, src/foundations and CHIP's app).`, 'Either remove the token from BELLA, or wire it into the part that should use it. Ask before removing a public token.', `- ${r.token}: light ${r.light}, dark ${r.dark}`].join('\n');
  planRun({ brief, title: `Remove or wire ${r.role}`, from: 'Foundations', steps: [{ id: 'a', title: `Find who should use ${r.role}`, line: r.token }, { id: 'b', title: 'Remove it, or wire it into that part' }] }).catch(() => {});
}

function RolesTable({ rows, total, q = '', onClear }) {
  const onWire = (r) => wireIt(r);
  const columns = [
    // role names in Geist Mono (TextStack's subtext face), as Figma and the type rule
    { key: 'role', label: 'Role', sortable: true, render: (r) => <TextStack subtitle={r.role} /> },
    // a swatch square per cell, the role's colour in that column's theme, its hex beside it in the number face
    { key: 'light', label: 'Light', sortable: true, kind: 'swatch', swatch: (r) => `var(${r.token})`, swatchTheme: 'chip-light' },
    { key: 'dark', label: 'Dark', sortable: true, kind: 'swatch', swatch: (r) => `var(${r.token})`, swatchTheme: 'chip-dark' },
    // the contrast pill (her table pick, 22 Nov: "build it with our components"): a Tag with the ratio as its count
    // (number face, the tone's ink), success when it clears 7:1 for a text role or 3:1 for any other, attention when
    // not, and then the line under it says "below 7:1" in words, never colour alone. Grounds are the base, no ratio.
    {
      key: 'contrast',
      label: 'Contrast',
      sortable: true,
      sortValue: (r) => r.ratio,
      render: (r) => {
        if (!r.ratio) return r.contrast;
        const bar = /^--color-content-/.test(r.token) ? 7 : 3;
        const ok = r.ratio >= bar;
        // the pill holds the ratio alone; the ground it was measured on, or how far short it falls, sits under it
        // in the subtext face, so the column stays the width of its head
        const note = [ON[r.token] ? `on ${ON[r.token][1]}` : null, ok ? null : `below ${bar}:1`].filter(Boolean).join(', ');
        return (
          <Flow gap={4}>
            <Flow direction="row" gap={8} wrap align="center">
              {/* the state as the dot and its word, the number beside it in the number face (25 Nov) */}
              <StatusDot tone={ok ? 'success' : 'attention'} label={ok ? 'Passes' : 'Too low'} />
              <Tag tone="count">{`${r.ratio.toFixed(1)}:1`}</Tag>
            </Flow>
            {note ? <TextStack subtitle={note} /> : null}
          </Flow>
        );
      },
    },
    {
      key: 'used',
      label: 'Used by',
      numeric: true,
      sortable: true,
      // "parts", not Figma's "components": the shorter word keeps the cell on one line at 1100
      // sortValue counts every reader, so Used by sorts the way the chips count
      sortValue: (r) => r.inUse,
      render: (r) => {
        if (r.used) return <Link href={r.firstPart ? `#/system/components/${r.firstPart}` : '#/system/components'}>{`${r.used} ${r.used === 1 ? 'part' : 'parts'}`}</Link>;
        // no part reads it, but BELLA's own foundations or CHIP's app do (measured, not typed)
        if (r.other.length) return r.other.map((u) => (u.kind === 'foundation' ? `${u.name} (foundation)` : u.name)).join(', ');
        return (
          <Flow gap={4}>
            <TextStack body="Defined, no part uses it yet" />
            <Button variant="tertiary" size="sm" onClick={() => onWire(r)}>Remove or wire it</Button>
          </Flow>
        );
      },
    },
  ];
  return (
    <Card>
      <Flow gap={16}>
        <SectionHead icon="Palette" iconTone="info" title="Roles" description="What each colour is for, one job each" />
        {rows.length ? (
          <DataTable caption="Colour roles in the Chip theme" columns={columns} rows={rows} rowKey="token" defaultSort={{ key: 'used', direction: 'descending' }} freezeFirst />
        ) : (
          <NoResults noun="roles" what={`“${q.trim()}”`} on={q.trim() ? [{ key: 'q', label: `search “${q.trim()}”`, onRemove: onClear }] : []} />
        )}
        <TextStack body={`Read from BELLA's tokens and each component's CSS · ${rows.length} of ${total} shown.`} />
      </Flow>
    </Card>
  );
}

/* Shape and space (Figma 808:82396): every corner token and every spacing step. */
// small to large, as the names read ("md, lg")
const SIZE_WORDS = ['none', 'sm', 'md', 'lg', 'lg-focus', 'form', 'card'];
function ShapeAndSpace({ radius }) {
  const narrow = useNarrow(1024);
  // each corner's names: the Chip names the app's CSS really uses at that size, else the size alone
  const used = useInUse('--border-radius-');
  const useOf = (step) => {
    if (!used) return undefined;
    const px = step === 'round' ? '999px' : `${step}px`;
    const names = used.filter((u) => u.value === px && !/^--border-radius-(\d+|round)$/.test(u.name)).map((u) => u.name.replace('--border-radius-', ''))
      .sort((a, b) => SIZE_WORDS.indexOf(a) - SIZE_WORDS.indexOf(b));
    return names.length ? `${names.join(', ')} · ${px}` : px;
  };
  // Radius and Spacing side by side on the grid, two halves of one card (her 24 Nov review: far too much empty space);
  // below 1024 the halves stack
  return (
    <Card>
      <Flow gap={16}>
        <SectionHead icon="ViewGrid" iconTone="warning" title="Shape and space" description="Every corner token and every spacing step" />
        <Flow grid gap={24}>
          <Flow gap={16} style={{ gridColumn: narrow ? '1 / -1' : 'span 7' }}>
            <TextStack title="Radius" />
            {/* each corner token on BELLA's RadiusTile (bd87f14): the tile, its token and Chip's names for it */}
            <Flow as="ul" direction="row" gap={24} wrap aria-label="Corner tokens">
              {radius.map((r) => (
                <li key={r.token}>
                  <RadiusTile radius={r.name} use={useOf(r.name)} animated />
                </li>
              ))}
            </Flow>
          </Flow>
          <Flow gap={16} style={{ gridColumn: narrow ? '1 / -1' : 'span 5' }}>
            <TextStack title="Spacing" />
            <Flow gap={8}>
              {[1, 2, 3, 4, 5, 6, 8, 10, 'touch', 12, 16, 20].map((s) => (
                <SpacingStep key={s} step={s} animated />
              ))}
            </Flow>
          </Flow>
        </Flow>
        <TextStack body="Read from the Foundations variables: border radius (Chip light) and spacing. Each corner names what CHIP's CSS uses at that size." />
      </Flow>
    </Card>
  );
}

/* A duration's job in a word or two, from its token description ("Hover lift on interactive cards (ms)" → "hover lift"); none for a bare value. */
const jobOf = (d) => (/^Value:/.test(d ?? '') ? null : String(d ?? '').replace(/\s*\(ms\)\.?$/, '').split(/ on | of /)[0].replace(/\.$/, '').toLowerCase() || null);

/* The states a part moves through (her 23 Nov: "its not even showing any state hover etc"): a real BELLA Button
   and a real Card in rest, hover, pressed, focus and disabled, the Button's and the Card's own transition read
   from the browser (computed style), named by the token that matches. Hover and pressed are the real thing: point
   at it, press it. Gap (named for the library): Button and Card have no forced-state prop, so a state cannot be
   frozen next to the others; "Show focus" moves the real focus ring onto the Button. */
const msOf = (t) => Math.round(parseFloat(t) * (/ms$/.test(t) ? 1 : 1000));
const easeName = (css) => {
  const m = String(css).match(/cubic-bezier\(([^)]+)\)/);
  if (!m) return String(css).split(',')[0].trim() || 'linear';
  const n = m[1].split(',').map(Number);
  return Object.entries(EASING_POINTS).find(([, pts]) => pts.every((v, i) => Math.abs(v - n[i]) < 0.01))?.[0] ?? `cubic-bezier(${m[1]})`;
};
/* States (her 23 Nov: "its not even showing any state hover etc"; 24 Nov review: good idea, poor execution). One real
   Button and one real Card to try, each with a line under it that says, live, which state it is in and what moves: point
   at it, press it, tab to it. The timing is read from the part's own CSS (computed style) and named by its token.
   A disabled Button beside them. Gap, named for the library: Button and Card have no forced-state prop, so a state
   cannot be frozen next to the others; this shows them one at a time, on the real thing. */
function useLiveState() {
  const [state, setState] = useState('rest');
  const handlers = {
    onPointerEnter: () => setState('hover'),
    onPointerLeave: () => setState('rest'),
    onPointerDown: () => setState('pressed'),
    onPointerUp: () => setState('hover'),
    onFocus: (e) => e.target.matches(':focus-visible') && setState('focus'),
    onBlur: () => setState('rest'),
  };
  return [state, handlers];
}
function MotionStates() {
  // three across from 800, one under the other on a phone
  const phone = useNarrow();
  const col = { gridColumn: phone ? '1 / -1' : 'span 4' };
  const wrap = useRef(null);
  const [read, setRead] = useState(null);
  const [btn, onBtn] = useLiveState();
  const [card, onCard] = useLiveState();
  useEffect(() => {
    const first = (el) => {
      const cs = getComputedStyle(el);
      return `${msOf(cs.transitionDuration.split(',')[0].trim())}ms, ${easeName(cs.transitionTimingFunction.split(/,(?![^(]*\))/)[0])}`;
    };
    const b = wrap.current?.querySelector('[data-spec="button"] button');
    const c = wrap.current?.querySelector('[data-spec="card"] button, [data-spec="card"] a');
    if (b && c) setRead({ button: first(b), card: first(c) });
  }, []);
  const say = (st, part) => {
    const t = read ? read[part] : '…';
    return { rest: 'Rest: nothing moves', hover: `Hover: the fill changes over ${t}`, pressed: `Pressed: the fill changes over ${t}`, focus: 'Focus: the blue ring shows at once, nothing moves' }[st];
  };
  return (
    <Card>
      <Flow gap={16}>
        <SectionHead icon="Activity" iconTone="info" title="States" description="Try a real Button and a real Card: point at one, press it, tab to it" />
        <div ref={wrap}>
          <Flow grid gap={24}>
            <Flow gap={8} style={col} data-spec="button">
              <Flow direction="row">
                <span style={{ display: 'inline-flex' }} {...onBtn}>
                  <Button variant="secondary">Button</Button>
                </span>
              </Flow>
              <TextStack body={<><Marker>{btn[0].toUpperCase() + btn.slice(1)}</Marker>{say(btn, 'button').replace(/^\w+/, '')}</>} aria-live="polite" />
            </Flow>
            <Flow gap={8} style={col} data-spec="card">
              <div {...onCard}>
                <Card onClick={() => {}}>
                  <TextStack title="Card" />
                </Card>
              </div>
              <TextStack body={<><Marker>{card[0].toUpperCase() + card.slice(1)}</Marker>{say(card, 'card').replace(/^\w+/, '')}</>} aria-live="polite" />
            </Flow>
            <Flow gap={8} style={col}>
              <Flow direction="row">
                <Button variant="secondary" disabled>Button</Button>
              </Flow>
              <TextStack body={<><Marker>Disabled</Marker>: no response, no motion</>} />
            </Flow>
          </Flow>
        </div>
      </Flow>
    </Card>
  );
}

/* Motion (Figma 810:82446): how long things take, to scale, and how they ease. Each time the card scrolls into view the
   durations and easings play once, each on its own token (her 24 Nov review: it didn't run; less of it); select one to
   play it again. Her reduced-motion setting, or Still, shows the finished frame and nothing plays. */
function Motion({ motion }) {
  // durations beside easings only where a DurationBar keeps about 480 (a 1440 window); narrower, its token runs under its bar, so they stack
  const narrow = useNarrow(1440);
  const longest = Math.max(...motion.durations.map((d) => d.ms));
  // her own setting decides first; the switch shows the still version (the dot sits at its end) without changing the system
  const [still, setStill] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  const box = useRef(null);
  useEffect(() => {
    if (still || !box.current || !('IntersectionObserver' in window)) return undefined;
    // play once on the way in (BELLA's own play: each row is a button that plays when selected), again only after leaving
    let shown = false;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !shown) {
        shown = true;
        box.current?.querySelectorAll('[data-bella-component="duration-bar"], [data-bella-component="easing-curve"]').forEach((b) => b.click());
      } else if (!e.isIntersecting) shown = false;
    }, { threshold: 0.4 });
    io.observe(box.current);
    return () => io.disconnect();
  }, [still]);
  return (
    <Card>
      <Flow gap={16}>
        <SectionHead icon="Clock" iconTone="warning" title="Motion" description="How long things take and how they ease; they play as you scroll here" />
        <Flow direction="row" justify="end">
          <SegmentedControl options={[{ value: 'live', label: 'Live' }, { value: 'still', label: 'Still (reduced motion)' }]} value={still ? 'still' : 'live'} onChange={(v) => setStill(v === 'still')} label="Show motion as" />
        </Flow>
        <div ref={box}>
          <Flow direction={narrow ? 'column' : 'row'} gap={24} equal>
            <Flow gap={12}>
              <TextStack title="Duration" />
              {/* BELLA's DurationBar (bd87f14): the token, its job where the token names one, to scale */}
              {motion.durations.map((d) => (
                <DurationBar key={d.token} duration={d.ms} use={jobOf(d.description) ?? undefined} animated={!still} />
              ))}
            </Flow>
            <Flow gap={12}>
              <TextStack title="Easing" />
              {/* BELLA's EasingCurve (bd87f14): the curve, its token and its cubic-bezier */}
              {motion.easings.map((e) => (
                <EasingCurve key={e.token} easing={e.name} animated={!still} />
              ))}
            </Flow>
          </Flow>
        </div>
        <TextStack body={`Read from the Foundations variables. Bars are to scale, ${longest}ms full.`} />
      </Flow>
    </Card>
  );
}

/* Who uses what (Figma 807:82398): every colour role a part's CSS reads, most used first, with the parts that read it. */
function WhoUsesWhat({ bella }) {
  const usage = bella.tokenUsage ?? {};
  const roles = Object.keys(bella.palette ?? {}).filter((t) => t.startsWith('--color-'));
  const otherOf = bella.tokenUsageOther ?? {};
  const rows = roles
    .map((t) => ({ token: t, role: t.replace(/^--color-/, ''), used: (usage[t] ?? []).length + (otherOf[t] ?? []).length, parts: [...(usage[t] ?? []).slice().sort(), ...(otherOf[t] ?? []).map((u) => (u.kind === 'foundation' ? `${u.name} (foundation)` : u.name))].join(', ') }))
    .filter((r) => r.used)
    .sort((a, b) => b.used - a.used || a.role.localeCompare(b.role));
  const unused = roles.length - rows.length;
  const columns = [
    { key: 'role', label: 'Role', sortable: true, render: (r) => <TextStack subtitle={r.role} /> },
    // numeric: DataTable sets it in the number face (parts-dev 4372bee)
    { key: 'used', label: 'Used by', numeric: true, sortable: true },
    { key: 'parts', label: 'Components', sortable: true },
  ];
  return (
    <Card>
      <Flow gap={16}>
        <SectionHead icon="Table" iconTone="warning" title="Who uses what" description="Which components use each colour role, most used first" />
        <DataTable caption="Colour roles and the components that use them" columns={columns} rows={rows} rowKey="token" defaultSort={{ key: 'used', direction: 'descending' }} maxHeight="calc(var(--spacing-80) * 6)" />
        <TextStack body={`Read from each component's CSS · ${rows.length} roles in use, scroll for the rest; ${unused} ${unused === 1 ? 'role is' : 'roles are'} used by nothing.`} />
      </Flow>
    </Card>
  );
}

export default function FoundationsContent({ view: startView = 'cards' }) {
  const roles = useRoles();
  const { data, error } = useCached(['/data/foundations.json', '/data/bella.json'], { live: true });
  const all = useAllRoles(data?.[1] ?? null);
  const [view, setView] = useState(startView);
  // below 800 the bar stacks: the filter and chips, then the switch on its own row at the right
  const phone = useNarrow();
  const [q, setQ] = useState('');
  const [used, setUsed] = useState('all');
  if (error) return <EmptyState size="page" title="Foundations isn't answering" line="CHIP couldn't read BELLA's token files. Run the sync and refresh." />;
  if (!data || !roles || !all) return <Loading size="page" title="Reading BELLA's tokens" sources={[{ url: '/data/foundations.json', label: 'the tokens' }, { url: '/data/bella.json', label: 'the parts that use them' }]} />;
  const f = data[0];
  const openProblems = f.tokenized.rows.filter((r) => r.not.length).length;
  const usage = data[1].tokenUsage ?? {};
  const otherUse = data[1].tokenUsageOther ?? {};
  const words = q.trim().toLowerCase();
  const keep = (token, name = '') => (!words || token.includes(words) || name.toLowerCase().includes(words)) && (used === 'all' || (used === 'used') === ((usage[token]?.length ?? 0) + (otherUse[token]?.length ?? 0) > 0));
  // a role's name finds its colours in the table too (the ↗ on each role group opens them there)
  const groupOf = Object.fromEntries(roles.flatMap((g) => g.items.map((i) => [i.token, g.name])));
  const tableRows = all.filter((r) => keep(r.token, groupOf[r.token] ?? ''));
  const cardRoles = roles.map((g) => ({ ...g, items: g.items.filter((i) => keep(i.token, `${g.name} ${i.name}`)) }));
  const usedN = all.filter((r) => r.inUse).length;
  return (
    <>
      {/* Token problems first (her 23 Nov: "if there are problems we should be notified?? that is the point no"): a one-line notice under
          the tabs; See them opens Tokenized, where the problems are and the plan to fix them (24 Nov review: no second card) */}
      {openProblems ? (
        <Notification tone="attention" message={`Foundations: ${openProblems} token ${openProblems === 1 ? 'problem' : 'problems'}`} action={{ label: 'See them', onClick: () => { const t = document.getElementById('tokenized'); t?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); [...(t?.querySelectorAll('button') ?? [])].pop()?.focus({ preventScroll: true }); } }} />
      ) : (
        <TextStack body="No token problems." />
      )}
      {/* Control bar on the page ground: what you look at on the left (filter, chips), the view switch on the right */}
      {/* the switch keeps the right end at every width: the left group wraps (filter, then chips), never the bar (audit 9 at 1024 and 1100) */}
      <Flow direction={phone ? 'column' : 'row'} gap={16} justify="between" align="start" grow={phone ? undefined : 'first'}>
        <Flow direction="row" gap={12} wrap align="center">
          {/* Figma: the field with its search mark and placeholder, no label row above it (audit 11) */}
          <SearchField label="Filter colour roles" placeholder="Filter colour roles…" showShortcut={false} value={q} onChange={setQ} />
          <Flow direction="row" gap={8} wrap align="center" aria-label="Which roles">
            <FilterChip selected={used === 'all'} onClick={() => setUsed('all')}>{`All ${all.length}`}</FilterChip>
            <FilterChip selected={used === 'used'} onClick={() => setUsed('used')}>{`Used ${usedN}`}</FilterChip>
            <FilterChip selected={used === 'unused'} onClick={() => setUsed('unused')}>{`Used by nothing ${all.length - usedN}`}</FilterChip>
          </Flow>
        </Flow>
        <Flow direction="row" justify="end" stretch={phone}>
          <SegmentedControl options={VIEWS} value={view} onChange={setView} label="Show the roles as" />
        </Flow>
      </Flow>
      {view === 'table' ? (
        <RolesTable rows={tableRows} total={all.length} q={q} onClear={() => setQ('')} />
      ) : (
        <Roles
          roles={cardRoles}
          onOpen={(name) => (setQ(name), setView('table'))}
          empty={
            // the cards hold the role colours, and every one of them is used; the unused ones are other tokens,
            // listed in the Table (click test 22 Nov: "No role matches" under a chip that says 25)
            used === 'unused' && !words ? (
              <EmptyState size="lane" {...markOf('🧹')} title="Every colour on these cards is in use" line={`The ${all.length - usedN} used by nothing are other colour tokens, listed in the Table.`} actions={<Button variant="secondary" onClick={() => setView('table')}>Show them in the Table</Button>} />
            ) : (
              <NoResults
                noun="roles"
                what={`${words ? `“${q.trim()}”` : ''}${words && used !== 'all' ? ' among ' : ''}${used === 'all' ? '' : used === 'used' ? 'used roles' : 'roles used by nothing'}`}
                on={[
                  words && { key: 'q', label: `search “${q.trim()}”`, onRemove: () => setQ('') },
                  used !== 'all' && { key: 'u', label: used === 'used' ? 'Used' : 'Used by nothing', onRemove: () => setUsed('all') },
                ].filter(Boolean)}
                onClearAll={() => (setQ(''), setUsed('all'))}
              />
            )
          }
        />
      )}
      {/* Figma's Foundations sections (decided 18 Nov): who uses what after the roles */}
      <WhoUsesWhat bella={data[1]} />
      {/* the scales row: type ramp and tokenized fill it (Figma 21 Nov: the 7-step Spacing card gives way to the full scale below) */}
      {/* list cards hug their rows (rule 15), so Card's centring (0bc08b6) never pushes a header down */}
      <Flow span={6} fill>
        <TypeRamp />
      </Flow>
      <Flow span={6} fill>
        <Tokenized rows={f.tokenized.rows} source={f.source} />
      </Flow>
      <ShapeAndSpace radius={f.radius} />
      {f.motion ? <Motion motion={f.motion} /> : null}
      <MotionStates />
      <Tiers bella={data[1]} />
    </>
  );
}
