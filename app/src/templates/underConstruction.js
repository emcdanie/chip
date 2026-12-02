// Under construction (Elleta, 2 Dec 2026: "Playground should be under construction, and the Team part should be under
// construction where only I can see it ... once I'm happy that it's working, then it should be pushed"). Two pages stay
// out of sight until she turns the switch on, on her own Mac only: CHIP_UNDER_CONSTRUCTION=1 when the server starts, or
// "underConstruction": true in the git-ignored chip.config.local.json. The server tells the app (GET /under-construction)
// before the first page draws; any failure reads as off. Off hides them from the side menu, the phone menu sheet, Find
// and every link, and their addresses show a short notice. Why: a half-built page never reaches anyone but her.
export const UNDER_CONSTRUCTION_PAGES = ['playground', 'team'];
export const NOTICE_TITLE = 'Under construction';
// the word beside the name in the menu: the full words do not fit the 232-wide side menu beside Playground, and a longer word ('Building') ran into it
export const MENU_TAG = 'Draft';
export const NOTICE_LINE = 'This page is not ready yet, so it is switched off for now.';

let on = false;
export const setUnderConstruction = (v) => {
  on = v === true;
};
export const underConstructionOn = () => on;

const idOf = (href) => String(href ?? '').replace(/^#?\/?/, '').split('?')[0].replace(/\/$/, '');

/** True when the page named by an id or a hash address is one of the two. */
export const isUnderConstruction = (idOrHref) => UNDER_CONSTRUCTION_PAGES.includes(idOf(idOrHref));

/** A page address while the switch is off: 'notice' for the two pages, null for every other address. */
export function routeGate(hash, isOn = on) {
  return !isOn && isUnderConstruction(hash) ? 'notice' : null;
}

/** Entries with an id or href (menu rows, Find pages): off drops the two, on keeps them and tags them in the menu. */
export function visibleEntries(entries, isOn = on) {
  return entries
    .filter((e) => isOn || !isUnderConstruction(e.id ?? e.href))
    .map((e) => (isOn && isUnderConstruction(e.id ?? e.href) && e.href ? { ...e, badge: MENU_TAG } : e));
}
