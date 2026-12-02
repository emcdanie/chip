// OpenRouter on the Connectors page (27 Nov 2026): the row, and its Set up drawer in the one set up template
// (SetupSteps.jsx): a key with a spending cap, no training or keeping of data, the key pasted here, Test it. The key
// is kept in a file on this Mac and never sent back to the page. Gap named: BELLA Icon has no OpenRouter mark, so the
// row keeps the plain plug tile.
import { useCallback, useEffect, useState } from 'react';
import AppTile from '@bella/components/AppTile/AppTile';
import Button from '@bella/components/Button/Button';
import Card from '@bella/components/Card/Card';
import ListRow from '@bella/components/ListRow/ListRow';
import SectionHead from '@bella/components/SectionHead/SectionHead';
import StatusDot from '@bella/components/StatusDot/StatusDot';
import Flow from './Flow.jsx';
import ReadingDrawer from './ReadingDrawer.jsx';
import { Connected, OpenPage, PasteField, SetupList, SetupPicture, SetupStep, TestIt, clock, day } from './SetupSteps.jsx';

const post = async (url, body) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, ...j };
};

function Setup({ state, read }) {
  const save = async (key) => {
    const r = await post('/openrouter/key', { key });
    read();
    return r;
  };
  const test = async () => {
    const r = await post('/openrouter/test');
    read();
    return { ok: Boolean(r.ok && r.ready), text: r.says ?? 'CHIP could not test it.' };
  };
  const steps = (
    <SetupList label="Set up OpenRouter">
      <SetupStep n={1} title="Make a key with a cap" body="At OpenRouter choose Create key and give it a credit limit." picture={<SetupPicture where="openrouter.ai, Keys" target="Create key" tags={['Credit limit']} />}>
        <OpenPage label="Open OpenRouter keys" href="https://openrouter.ai/settings/keys" />
      </SetupStep>
      <SetupStep n={2} title="Keep data private" body="Turn off training and logging. CHIP also asks for this on every request." picture={<SetupPicture n={2} where="openrouter.ai, Privacy" target="Training off" tags={['Logging off']} />}>
        <OpenPage label="Open privacy settings" href="https://openrouter.ai/settings/privacy" />
      </SetupStep>
      <SetupStep n={3} title="Paste the key here" body="CHIP keeps it on this Mac and never shows it again." done={state.key}>
        <PasteField label="OpenRouter key" type="password" name="openrouter-key" saveLabel="Save key" hint={state.key ? 'A key is saved. Paste a new one to replace it.' : undefined} onSave={save} savedWords="Saved on this Mac. Now Test it." />
      </SetupStep>
      <SetupStep n={4} title="Test it" body="CHIP asks OpenRouter for the key’s cap. No model is called.">
        <TestIt run={test} disabled={!state.key} />
      </SetupStep>
    </SetupList>
  );
  if (!state.ready) return <Flow gap={16} inset>{steps}</Flow>;
  return (
    <Flow gap={16} inset>
      <Connected name="OpenRouter" facts={[`key saved ${day(state.savedAt)}`, `cap $${state.cap}`, `last test ${day(state.testedAt)} ${clock(state.testedAt)}`]} secret="OpenRouter key" steps={steps}>
        <TestIt run={test} />
        <Flow direction="row" justify="end">
          <Button variant="tertiary" size="sm" onClick={() => post('/openrouter/remove').then(read)}>Remove the key</Button>
        </Flow>
      </Connected>
    </Flow>
  );
}

export function OtherModelsCard() {
  const [state, setState] = useState(null);
  const [open, setOpen] = useState(() => window.location.hash.includes('setup=openrouter'));
  const read = useCallback(() => fetch('/openrouter').then((r) => r.json()).then(setState).catch(() => {}), []);
  useEffect(() => {
    read();
  }, [read]);
  if (!state) return null;
  const word = state.ready ? 'Connected' : state.key ? 'Not tested' : 'Not set up yet';
  return (
    <Card>
      <Flow gap={16}>
        <SectionHead icon="EvPlug" iconTone="info" title="Other models" description="For a job Claude cannot run" showDescription />
        <Flow gap={8} as="ul" aria-label="Other models">
          <ListRow
            iconWell={<AppTile tone="outline" size="sm" icon="EvPlug" />}
            title="OpenRouter"
            description={<StatusDot tone={state.ready ? 'success' : 'attention'} label={word} />}
            actionButton={<Button variant="secondary" size="sm" ariaLabel={`${state.ready ? 'Open' : 'Set up'} OpenRouter`} onClick={() => setOpen(true)}>{state.ready ? 'Open' : 'Set up'}</Button>}
          />
        </Flow>
      </Flow>
      <ReadingDrawer open={open} onClose={() => setOpen(false)} label={state.ready ? 'OpenRouter' : 'Set up OpenRouter'} size="lg">
        <Setup state={state} read={read} />
      </ReadingDrawer>
    </Card>
  );
}
