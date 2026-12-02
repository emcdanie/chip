// Components: the CHIP / Screen template plus Components · content (her design,
// CHIP · Dashboard 690:492657), on CHIP's own data. #/system/components/<id>/<section> opens one part with that section open in its right panel (Accessibility when none). The old
// Atlas stays at #/atlas until Elleta has seen what it has that Figma
// doesn't ("Nothing made is lost").
import { useEffect, useState } from 'react';
import Screen from '../templates/Screen.jsx';
import { projectTabs } from '../templates/projectViews.js';
import ComponentsContent from './ComponentsContent.jsx';
import { useComponents } from './componentsModel.js';
import { partFromHash, partHash } from '../templates/routes.js';

const fromHash = () => partFromHash();
// #/components?filter=needs opens on Needs work (Health's "See all N fixes")
const filterFromHash = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('filter');

/** model, filter, partId: for stories; the page reads CHIP's data when no model is given. */
export default function Components({ model: given, filter: startFilter = 'all', partId: startPart }) {
  const live = useComponents();
  const [filter, setFilter] = useState(() => (given ? startFilter : filterFromHash() ?? startFilter));
  const [partId, setPartId] = useState(() => startPart ?? fromHash());
  // the address can change while the page is open (top-bar search, a link, Back): follow it.
  // A part picked from outside shows even when the filter on screen would hide it.
  useEffect(() => {
    if (given) return undefined;
    const on = () => {
      const id = fromHash();
      if (!id) return;
      setPartId(id);
      setFilter(filterFromHash() ?? 'all');
    };
    // Back and Forward between parts and tabs (pushState addresses) arrive as popstate
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    return () => {
      window.removeEventListener('hashchange', on);
      window.removeEventListener('popstate', on);
    };
  }, [given]);
  // picking a part is a step Back undoes, and it opens with the panel's first section, Accessibility (26 Nov)
  const pick = (id) => {
    setPartId(id);
    if (!given && window.location.hash.split('?')[0] !== partHash(id)) window.history.pushState(null, '', partHash(id));
  };
  return (
    <Screen place="projects" header={{ title: 'System' }} tabs={projectTabs('components')}>
      <ComponentsContent model={given ?? live.model} filter={filter} onFilter={setFilter} partId={partId} onPart={pick} onCheckAgain={live.reload} />
    </Screen>
  );
}
