// A part with no colour of its own needs no contrast pair and does not count as missing one (CHIP rules, 26 Nov 2026).
// One source, two ways of knowing, and the count says which: the part's contract records "a11y.contrast": "none", or
// CHIP measures that neither its CSS nor its markup sets a colour. currentColor, none, transparent and inherit are the
// surrounding text's colour or no colour at all. Pure: the server reads the files and hands the text in.

const PROPS = /^(color|background(-color|-image)?|fill|stroke|stop-color|caret-color|accent-color|-webkit-text-fill-color|box-shadow|text-shadow|(border|outline|column-rule|text-decoration)(-(top|right|bottom|left|inline|block|start|end))*(-color)?|--[\w-]*(color|background|foreground|fill|stroke|surface|ink)[\w-]*)$/i;
const NAMED = /(^|[\s,(])(black|white|red|green|blue|yellow|orange|purple|pink|grey|gray|navy|teal|silver|maroon|olive|lime|aqua|fuchsia|canvas|canvastext|linktext|buttonface|buttontext|highlight|highlighttext|graytext)(?=$|[\s,)!])/i;
const COLOUR = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix)\(|var\(\s*--(color|shadow|elevation)[\w-]*|var\(\s*--component-[\w-]*(color|background|foreground|fill|stroke|border|surface|ink|shadow|edge|ring)[\w-]*/i;
// markup that paints: a literal colour or a colour token in fill, stroke, color or background
const IN_MARKUP = /\b(fill|stroke|color|background|backgroundColor|borderColor|stopColor)\s*[=:]\s*\{?\s*['"`](#[0-9a-f]{3,8}\b|rgba?\(|hsla?\()|var\(\s*--color-/i;

/** Does this part set a colour of its own? css: its stylesheets' text; markup: its component source. */
export function ownColour(css = '', markup = '') {
  const bare = String(css).replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of bare.matchAll(/(?:^|[;{])\s*([\w-]+)\s*:\s*([^;{}]+)/g)) {
    const [, prop, value] = m;
    if (PROPS.test(prop) && (COLOUR.test(value) || NAMED.test(value.trim()))) return true;
  }
  // a colour token used by any declaration counts, whatever the property is called
  if (/var\(\s*--color-/.test(bare)) return true;
  const code = String(markup).replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '');
  return IN_MARKUP.test(code);
}

/** The contract's own record that it has none; ext: component.<part>.$extensions.bella. */
export const recordedNone = (ext) => ext?.['a11y.contrast'] === 'none' || ext?.a11y?.contrast === 'none';

/** How CHIP knows a part has no colour of its own: 'contract', 'css', or null when it has one. */
export const noColourBy = ({ ext, css, markup }) => (recordedNone(ext) ? 'contract' : ownColour(css, markup) ? null : 'css');

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
/** What the contrast count is made of, in words. noColour: { Name: 'contract' | 'css' }. */
export function coverSays({ of, missing, noColour = {} }) {
  const by = Object.values(noColour);
  const contract = by.filter((x) => x === 'contract').length;
  const css = by.length - contract;
  const pairs = Math.max(0, of - missing - by.length);
  const how = [contract && `${contract} recorded in their contract`, css && `${css} measured from their CSS`].filter(Boolean).join(', ');
  return `${plural(pairs, 'part declares', 'parts declare')} pairs${by.length ? `; ${plural(by.length, 'part has', 'parts have')} no colour of their own and need none (${how})` : ''}`;
}
