// What CHIP needs on this Mac, on the Connectors page (onboarding, 26 Nov): the tools check, and the folders CHIP reads. Each row is the tool, its
// status dot and word, and, when it is missing or not ready, what to do in one line with a button to the maker's own
// page. CHIP never installs anything; Check again asks once more. BELLA parts and the page's Flow only.
import { useCallback, useEffect, useState } from 'react';
import Button from '@bella/components/Button/Button';
import Card from '@bella/components/Card/Card';
import ListRow, { ListRowGroup } from '@bella/components/ListRow/ListRow';
import Notification from '@bella/components/Notification/Notification';
import SectionHead from '@bella/components/SectionHead/SectionHead';
import StatusDot from '@bella/components/StatusDot/StatusDot';
import Flow from '../templates/Flow.jsx';
import ReadingDrawer, { Inset } from '../templates/ReadingDrawer.jsx';

const TONE = { ready: 'success', missing: 'danger', 'signed-out': 'attention', 'not-running': 'attention' };
const getJson = (url) => fetch(url).then(async (r) => {
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `CHIP did not answer (${r.status})`);
  return d;
});

export function ToolsCard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setBusy(true);
    setError(null);
    getJson('/setup/tools').then(setData, (e) => setError(e.message)).finally(() => setBusy(false));
  }, []);
  useEffect(load, [load]);
  const tools = data?.tools ?? [];
  const ready = tools.filter((t) => t.state === 'ready').length;
  return (
    <Card>
      <Flow gap={16}>
        <SectionHead
          icon="Code"
          iconTone="info"
          title="Tools"
          description={data ? `What CHIP needs on this Mac. It never installs one; you do, then Check again` : 'Asking each tool for its version…'}
          showDescription
          number={data ? ready : undefined}
          words={data ? `of ${tools.length} ready` : undefined}
          showNumber={!!data}
          action={<Button variant="secondary" size="sm" busy={busy} onClick={load}>Check again</Button>}
        />
        {error ? <Notification tone="danger" title="The tools check did not run" message={`${error} Press Check again; if it keeps failing, start CHIP again.`} /> : null}
        {tools.length ? (
          <Flow gap={8} as="ul" aria-label="Tools">
            {tools.map((t) => (
              <ListRow
                key={t.id}
                title={t.name}
                description={<StatusDot tone={TONE[t.state] ?? 'neutral'} label={t.says} />}
                helperText={t.state === 'ready' ? undefined : `CHIP needs it: it ${t.why}. ${t.get}`}
                // every row carries the same trailing button (rows in one list are built the same): its maker's page
                actionButton={<Button variant={t.state === 'ready' ? 'tertiary' : 'secondary'} size="sm" href={t.url} ariaLabel={`${t.state === 'ready' ? 'About' : 'How to get'} ${t.name}, on its maker's site`}>{t.state === 'ready' ? 'Its site' : 'How to get it'}</Button>}
              />
            ))}
          </Flow>
        ) : null}
      </Flow>
    </Card>
  );
}

/* Folders (onboarding, 26 Nov): every folder CHIP reads besides its own, from CHIP's folder settings. A folder that is
   not there says "Not connected", why, and offers Connect, which lists the folders in your home folder to pick from (a
   browser cannot hand CHIP a folder's path). A folder read when CHIP starts says so after it is connected. */
const FROM = { env: (f) => `set by ${f.variable} when CHIP starts` };
// a path as she reads it: the home folder as ~
const short = (p) => String(p).replace(/^\/Users\/[^/]+/, '~');
export function FoldersCard() {
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [picking, setPicking] = useState(null); // the folder setting being connected
  const [browse, setBrowse] = useState(null); // { dir, up, folders }
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState(null);
  const load = useCallback(() => getJson('/setup/folders').then((d) => (setList(d.folders), setError(null)), (e) => setError(e.message)), []);
  useEffect(() => {
    load();
  }, [load]);
  const open = (dir) => getJson(`/projects/folders${dir ? `?dir=${encodeURIComponent(dir)}` : ''}`).then((d) => (setBrowse(d), setProblem(null)), (e) => setProblem(e.message));
  const start = (f) => (setPicking(f), setSaid(null), open(''));
  const close = () => (setPicking(null), setBrowse(null), setProblem(null));
  async function use(dir) {
    setBusy(true);
    try {
      const r = await fetch('/setup/folders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: picking.id, path: dir }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message || d.error || 'CHIP did not answer.');
      setSaid({ tone: d.overridden ? 'warning' : 'success', text: d.overridden ? `${picking.name} is saved, but ${d.overridden} still wins. Remove it from server/.env to use this folder.` : d.restart ? `${picking.name} is connected. Start CHIP again to read it.` : `${picking.name} is connected.` });
      close();
      load();
    } catch (e) {
      setProblem(e.message);
    } finally {
      setBusy(false);
    }
  }
  const connected = (list ?? []).filter((f) => f.state === 'connected').length;
  return (
    <Card>
      <Flow gap={16}>
        <SectionHead icon="Folder" iconTone="info" title="Folders" description="The folders CHIP reads besides its own" showDescription number={list ? connected : undefined} words={list ? `of ${list.length} connected` : undefined} showNumber={!!list} />
        {error ? <Notification tone="danger" title="CHIP could not read its folder settings" message={`${error} Reload the page; if it keeps failing, start CHIP again.`} /> : null}
        {said ? <Notification tone={said.tone} message={said.text} /> : null}
        {list ? (
          <Flow gap={8} as="ul" aria-label="Folders">
            {list.map((f) => (
              <ListRow
                key={f.id}
                title={f.name}
                description={<StatusDot tone={f.state === 'connected' ? 'success' : 'attention'} label={f.state === 'connected' ? 'Connected' : 'Not connected'} />}
                helperText={f.state === 'connected' ? `${short(f.path)}${f.from === 'env' ? ` · ${FROM.env(f)}` : ''}` : `${f.what}. ${f.problem.replace(/^\w/, (c) => c.toUpperCase())}. Connect the folder that holds it.`}
                actionButton={<Button variant={f.state === 'connected' ? 'tertiary' : 'secondary'} size="sm" ariaLabel={`${f.state === 'connected' ? 'Change' : 'Connect'} ${f.name}`} onClick={() => start(f)}>{f.state === 'connected' ? 'Change' : 'Connect'}</Button>}
              />
            ))}
          </Flow>
        ) : null}
      </Flow>
      <ReadingDrawer
        open={!!picking}
        onClose={close}
        onBack={browse?.up ? () => open(browse.up) : undefined}
        label={picking ? `Connect ${picking.name}` : 'Connect'}
        subtitle={browse ? short(browse.dir) : 'Your home folder'}
        footerNote={picking ? `For ${picking.what.replace(/^\w/, (c) => c.toLowerCase())}.` : undefined}
        footer={browse ? <Button variant="primary" size="sm" busy={busy} onClick={() => use(browse.dir)}>{`Use ${browse.dir.split('/').pop()}`}</Button> : undefined}
      >
        {problem ? <Inset><Notification tone="danger" title="Not connected" message={problem} /></Inset> : null}
        {browse ? (
          <ListRowGroup ariaLabel="Folders in this folder">
            {browse.folders.map((name) => (
              <ListRow key={name} layout="stacked" title={name} trailing onClick={() => open(`${browse.dir}/${name}`)} />
            ))}
          </ListRowGroup>
        ) : null}
      </ReadingDrawer>
    </Card>
  );
}
