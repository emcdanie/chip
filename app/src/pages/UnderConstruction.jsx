// What Playground and Team show while the Under construction switch is off (templates/underConstruction.js).
import Screen from '../templates/Screen.jsx';
import EmptyState from '@bella/components/EmptyState/EmptyState';
import { markOf } from '../templates/marks.js';
import { NOTICE_TITLE, NOTICE_LINE } from '../templates/underConstruction.js';

export default function UnderConstruction() {
  return (
    <Screen place="under-construction" header={{ title: NOTICE_TITLE }}>
      <EmptyState size="page" {...markOf('⏳')} title={NOTICE_TITLE} line={NOTICE_LINE} />
    </Screen>
  );
}
