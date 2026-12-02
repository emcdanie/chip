// The code rails (rails F, 25 Nov): rules file, the new guard checks and the edit hook that blocks new off-system code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, loadRules, scanRails, liveFiles } from '../../scripts/lib/on-system-rules.mjs';

const rules = loadRules();
const cats = (src, opts) => scanRails(src, rules, opts).map(([c]) => c);
const BTN = "import Button from '@bella/components/Button/Button';\n";

test('rules.json carries the shared sources', () => {
  assert.ok(rules.bella.components.includes('Button'));
  assert.ok(rules.bella.tokens.includes('--spacing-16'));
  assert.deepEqual(rules.display.modes.map((m) => m.width), [1440, 768, 320]);
  assert.equal(rules.floors.targetPx, 44);
  assert.ok(rules.retired.parts.includes('PatternField'));
  assert.ok(rules.chip.templateSlots.includes('place'));
  assert.ok(rules.chip.routes.current.includes('work'));
});

test('className or style on a BELLA part is counted, on a plain element it is not', () => {
  assert.deepEqual(cats(`${BTN}const a = <Button className="x" />;`), ['className on a BELLA part', 'invented class family']);
  assert.ok(cats(`${BTN}const a = <Button style={{ margin: 0 }} />;`).includes('style on a BELLA part'));
  assert.deepEqual(cats(`${BTN}const a = <Button label="x" />; const b = <div className="chip-screen" />;`), []);
});

test('a class family the CSS never defined is invented; one it defines is not', () => {
  assert.ok(cats('const a = <div className="zz-made-up__row" />;').includes('invented class family'));
  assert.deepEqual(cats('const a = <div className={`chip-screen ${on ? "chip-screen--collapsed" : ""}`} />;'), []);
  assert.ok(cats('.zz-made-up { color: var(--color-semantic-text-primary); }', { css: true }).includes('invented class family'));
});

test('style from a variable, unknown token, retired part, kit copy of a BELLA part', () => {
  assert.ok(cats('const a = <div style={s} />;').includes('style from a variable'));
  assert.deepEqual(cats('const a = <div style={{ top: 0 }} />;'), []);
  assert.ok(cats('a { margin: var(--made-up-gap); }', { css: true }).includes('unknown token'));
  assert.deepEqual(cats('a { margin: var(--spacing-16); }', { css: true }), []);
  assert.ok(cats('const a = <PatternField />;').includes('retired part'));
  assert.ok(cats("import { Avatar } from './kit';").includes('kit Avatar'));
});

test('the live files start at main.jsx and leave retired pages out', () => {
  const live = liveFiles(ROOT);
  assert.ok(live.has(join(ROOT, 'app/src/main.jsx')));
  assert.ok(live.has(join(ROOT, 'app/src/templates/Screen.jsx')));
  assert.ok(!live.has(join(ROOT, 'app/src/Atlas.jsx')));
});

const hook = (file) => spawnSync(process.execPath, [join(ROOT, 'scripts/rails-hook.mjs')], { input: JSON.stringify({ tool_input: { file_path: file } }), encoding: 'utf8' });

test('the edit hook blocks new off-system code and names the gap rule', () => {
  const f = join(ROOT, 'app/src/templates/zz-hook-test.jsx');
  try {
    writeFileSync(f, `${BTN}export const A = () => <Button className="zz-new" />;\n`);
    const r = hook(f);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /className on a BELLA part/);
    assert.match(r.stderr, /name the gap, add it to BELLA first/);
    writeFileSync(f, `${BTN}export const A = () => <Button label="ok" />;\n`);
    assert.equal(hook(f).status, 0);
  } finally {
    if (existsSync(f)) unlinkSync(f);
  }
});

test('the edit hook ignores files outside app/src and bad input', () => {
  assert.equal(hook(join(ROOT, 'scripts/rules-build.mjs')).status, 0);
  assert.equal(spawnSync(process.execPath, [join(ROOT, 'scripts/rails-hook.mjs')], { input: 'not json', encoding: 'utf8' }).status, 0);
});
