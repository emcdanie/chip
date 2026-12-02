// Which model runs a plan (27 Nov 2026: when Claude cannot run a job, CHIP offers another model). CHIP picks one by
// the job and it can be changed; under it, what it costs, what it may do and how often it has passed, measured or
// "not measured yet". BELLA Select, TextStack, Marker and Button only.
import { useEffect, useState } from 'react';
import Button from '@bella/components/Button/Button';
import Marker from '@bella/components/Marker/Marker';
import Select from '@bella/components/Select/Select';
import TextStack from '@bella/components/TextStack/TextStack';
import Flow from './Flow.jsx';

const WHERE = { claude: 'your plan', local: 'on this Mac', openrouter: 'OpenRouter' };
const Line = ({ label, mark, children }) => (
  <li>
    <TextStack body={<>{`${label}: `}{mark ? <Marker>{mark}</Marker> : null}{children}</>} />
  </li>
);
// "Free: it runs on this Mac" -> the few words to mark, and the rest
const split = (t) => {
  const i = t.search(/[:;,]/);
  return i < 0 ? [t, ''] : [t.slice(0, i), t.slice(i)];
};

/** after: the model of the run that failed, when the plan offers another one. onChange(id) with CHIP's pick, then hers. */
export default function ModelChoice({ after, value, onChange }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let live = true;
    fetch(`/runs/models${after ? `?after=${encodeURIComponent(after)}` : ''}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('no list'))))
      .then((d) => live && (setData(d), onChange(d.pick ?? 'claude')))
      // no list: the plan still runs on Claude, as before
      .catch(() => live && (setData({ models: [], pick: 'claude' }), onChange('claude')));
    return () => {
      live = false;
    };
  }, [after]); // eslint-disable-line react-hooks/exhaustive-deps
  const models = data?.models ?? [];
  const now = models.find((m) => m.id === value);
  if (!now) return data ? null : <TextStack subtitle="Asking which models are ready…" />;
  const [cost, rest] = split(now.cost);
  const unset = models.some((m) => m.place === 'openrouter' && !m.available);
  return (
    <Flow gap={12}>
      <Select
        label={value === data.pick ? 'Model · CHIP’s pick' : 'Model'}
        value={value}
        onChange={onChange}
        options={models.filter((m) => m.available).map((m) => ({ value: m.id, label: `${m.label} · ${WHERE[m.place]}` }))}
      />
      <Flow as="ul" gap={8} bullets aria-label={`About ${now.label}`}>
        {after && !data.pick ? <Line label="Other models" mark="none ready">. Start Ollama, or set up OpenRouter.</Line> : null}
        <Line label="Cost" mark={cost}>{rest}</Line>
        <Line label="May">{now.can}</Line>
        <Line label="Quality">{now.record}</Line>
      </Flow>
      {unset ? (
        <Flow direction="row" justify="end">
          <Button variant="tertiary" size="sm" onClick={() => (window.location.hash = '#/connectors?setup=openrouter')}>
            Set up OpenRouter
          </Button>
        </Flow>
      ) : null}
    </Flow>
  );
}
