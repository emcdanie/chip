// A model is shown by its plain name, never its id (26 Nov: "Model claude-opus-5-5" on a session).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modelName } from '../../app/src/templates/modelName.js';

test('Claude ids read as their name and version', () => {
  assert.equal(modelName('claude-opus-5-5'), 'Claude Opus 5.5');
  assert.equal(modelName('claude-sonnet-4-5-20250929'), 'Claude Sonnet 4.5');
  assert.equal(modelName('claude-haiku-4-5'), 'Claude Haiku 4.5');
  assert.equal(modelName('claude-opus-4'), 'Claude Opus 4');
  assert.equal(modelName('claude:sonnet'), 'Claude Sonnet');
  assert.equal(modelName('claude'), 'Claude');
});

test('local models read plainly, unknown ids as they came', () => {
  assert.equal(modelName('qwen3:8b'), 'Qwen3 8B');
  assert.equal(modelName('some-new-model'), 'some-new-model');
  assert.equal(modelName(null), null);
});
