// The Ask mic never sends her voice off the Mac (Elleta, 25 Nov 2026): the engine choice with a stubbed SpeechRecognition.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installPack, pickEngine, startRecognizer, UNAVAILABLE_HINT } from '../../app/src/dictation.js';

const stub = (answers, extra = {}) => {
  const calls = { available: [], install: [] };
  class S {
    start() { this.started = true; }
  }
  S.available = async (o) => { calls.available.push(o); const a = answers[o.langs[0]]; if (a instanceof Error) throw a; return a ?? 'unavailable'; };
  S.install = async (o) => { calls.install.push(o); if (extra.installFails) throw new Error('no'); answers[o.langs[0]] = 'available'; return true; };
  return Object.assign(S, { calls });
};

test('on-device available: ready, checked with processLocally', async () => {
  const S = stub({ 'en-GB': 'available' });
  assert.deepEqual(await pickEngine(S), { state: 'available', lang: 'en-GB' });
  assert.equal(S.calls.available[0].processLocally, true);
});

test('en-GB has no pack but en-US does: uses en-US', async () => {
  assert.deepEqual(await pickEngine(stub({ 'en-US': 'available' })), { state: 'available', lang: 'en-US' });
});

test('unavailable: no on-device speech, never cloud', async () => {
  assert.equal((await pickEngine(stub({}))).state, 'unavailable');
  assert.equal((await pickEngine(null)).state, 'unavailable');
  class NoCheck {} // a browser that cannot prove on-device is refused
  assert.equal((await pickEngine(NoCheck)).state, 'unavailable');
  assert.equal((await pickEngine(stub({ 'en-GB': new Error('x') }))).state, 'unavailable');
  assert.match(UNAVAILABLE_HINT, /fn twice/);
});

test('pack missing: asks (needs-pack), installs only when installPack is called', async () => {
  const S = stub({ 'en-GB': 'downloadable' });
  const e = await pickEngine(S);
  assert.deepEqual(e, { state: 'needs-pack', lang: 'en-GB' });
  assert.equal(S.calls.install.length, 0);
  assert.deepEqual(await installPack(S, e.lang), { state: 'available', lang: 'en-GB' });
  assert.equal(S.calls.install[0].processLocally, true);
});

test('failed install ends unavailable', async () => {
  const S = stub({ 'en-GB': 'downloadable' }, { installFails: true });
  assert.equal((await installPack(S, 'en-GB')).state, 'unavailable');
});

test('recogniser is on-device or nothing', () => {
  const ok = startRecognizer(stub({}), 'en-GB', { onText() {}, onEnd() {} });
  assert.equal(ok.processLocally, true);
  assert.equal(ok.started, true);
  class Ignores { set processLocally(_) {} get processLocally() { return false; } start() { throw new Error('must not start'); } }
  assert.equal(startRecognizer(Ignores, 'en-GB', { onText() {}, onEnd() {} }), null);
});
