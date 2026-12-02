// CHIP / Patterns / Accordion (2 Dec 2026): CHIP's one accordion, BELLA Disclosure, live so it can be tried, not
// only seen (docs/rules/process.md, "Interactive things are shown live"). The header's states are the side menu's
// group row: hover its hover wash, open the turned chevron and no fill, so the only blue inside is the picked row.
// Kept from the 2 Dec Story UI proposal: the groups and the side menu beside it to compare.
import React, { useState } from 'react';
import Disclosure from '@bella/components/Disclosure/Disclosure';
import ListRow, { ListRowGroup } from '@bella/components/ListRow/ListRow';
import TreeItem from '@bella/components/TreeItem/TreeItem';
import StatusDot from '@bella/components/StatusDot/StatusDot';

export default { title: 'CHIP/Patterns/Accordion', parameters: { layout: 'padded' } };

const GROUPS = [
  { name: 'Principles', line: 'Why there is a system', docs: ['Why a design system'] },
  { name: 'Decisions', line: 'What was picked, and why', docs: ['Button colour decision', 'Disclosure decision'] },
  { name: 'Agents', line: 'How sessions are set up', docs: ['Agent setup guide', 'Agent permissions reference', 'Agent workflow'] },
  { name: 'Component specs', line: 'One page per part', docs: ['Disclosure spec', 'ListRow spec', 'SegmentedControl spec'] },
];

/** Try: press a header (one opens, the others close), press a row (the only blue), hover a header, Tab, then Enter or Space. */
export const Accordion = () => {
  const [open, setOpen] = useState('Agents');
  const [picked, setPicked] = useState('Agent permissions reference');
  return (
    <div style={{ maxInlineSize: 'calc(var(--spacing-80) * 6)' }}>
      {GROUPS.map((g) => (
        <Disclosure key={g.name} title={g.name} description={g.line} summary={String(g.docs.length)} open={open === g.name} onToggle={(on) => setOpen(on ? g.name : null)}>
          <ListRowGroup ariaLabel={g.name}>
            {g.docs.map((d) => <ListRow key={d} title={d} selected={picked === d} onClick={() => setPicked(d)} />)}
          </ListRowGroup>
        </Disclosure>
      ))}
    </div>
  );
};

/** The same part in the Components right panel: each section outlined, several open at once. Same hover and open. */
export const Outlined = () => (
  <div style={{ maxInlineSize: 'calc(var(--spacing-80) * 6)', display: 'grid', gap: 'var(--spacing-8)' }}>
    <Disclosure outlined title="Accessibility" summary={<StatusDot tone="success" label="5 of 5 pass" />} defaultOpen>
      <ListRowGroup ariaLabel="Accessibility">
        <ListRow title="Target" selected onClick={() => {}} />
        <ListRow title="Focus" onClick={() => {}} />
      </ListRowGroup>
    </Disclosure>
    <Disclosure outlined title="Tokens" summary="48">
      <ListRowGroup ariaLabel="Tokens">
        <ListRow title="--component-button-min-height" onClick={() => {}} />
      </ListRowGroup>
    </Disclosure>
  </div>
);

/** The side menu it copies: a group opens, its row is the one you are on. Press them to compare. */
export const SideMenu = () => {
  const [open, setOpen] = useState('Agents');
  const [cur, setCur] = useState('Agent permissions reference');
  return (
    <div style={{ maxInlineSize: 'calc(var(--spacing-80) * 4)' }}>
      {GROUPS.map((g) => (
        <React.Fragment key={g.name}>
          <TreeItem kind="group" label={g.name} count={g.docs.length} open={open === g.name} onClick={() => setOpen(open === g.name ? null : g.name)} />
          {open === g.name ? g.docs.map((d) => <TreeItem key={d} kind="item" label={d} current={cur === d} onClick={() => setCur(d)} />) : null}
        </React.Fragment>
      ))}
    </div>
  );
};
