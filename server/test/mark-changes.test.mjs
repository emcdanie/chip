// Every change is marked on the picture (25 Nov 2026): scripts/mark-changes.py measures what changed between a before
// and an after picture and outlines it. Checked here on small made-up pictures: a box drawn in is found where it is, a
// picture with nothing changed says "No visible change", content that only moved down is not marked, and rows added
// at the foot are marked as added.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'mark-changes.py');
const dir = mkdtempSync(join(tmpdir(), 'mark-changes-'));
const py = (code) => execFileSync('python3', ['-c', code], { cwd: dir });
const mark = (...args) => execFileSync('python3', [SCRIPT, ...args], { cwd: dir, encoding: 'utf8' });
const side = (name) => JSON.parse(readFileSync(join(dir, name), 'utf8'));

// the pictures: a grey page with a title bar and two text-like lines; the after variants change one thing each
py(`
from PIL import Image, ImageDraw
def page(h=160):
    im = Image.new('RGB', (240, h), (245, 245, 243))
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 239, 24), fill=(255, 255, 255))
    d.rectangle((12, 40, 150, 46), fill=(40, 40, 50))
    d.rectangle((12, 60, 120, 66), fill=(40, 40, 50))
    return im, d
im, d = page(); im.save('before.png'); im.save('same.png')
im, d = page(); d.rectangle((160, 90, 199, 119), fill=(43, 143, 208)); im.save('box.png')
moved = Image.new('RGB', (240, 190), (245, 245, 243)); b = Image.open('before.png')
moved.paste(b.crop((0, 0, 240, 30)), (0, 0)); moved.paste(b.crop((0, 30, 240, 160)), (0, 60)); moved.save('moved.png')
tall, d = page(200); d.rectangle((12, 170, 90, 185), fill=(40, 40, 50)); tall.save('tall.png')
`);

test('a box drawn in is outlined where it is, with its note', () => {
  const out = mark('before.png', 'box.png', '--note', 'new blue button');
  assert.match(out, /1 change marked/);
  const s = side('box-marked.json');
  assert.equal(s.marks.length, 1);
  assert.deepEqual(s.marks[0].box, [160, 90, 200, 120]);
  assert.equal(s.marks[0].note, 'new blue button');
  // the live-marks contract the Needs you card reads
  assert.equal(s.contract, 'chip-marks/1');
  assert.deepEqual(s.image, { width: 240, height: 160 });
  assert.equal(s.marks[0].n, 1);
  assert.equal(s.picture, 'box-marked.png');
  assert.ok(existsSync(join(dir, 'box-marked.png')));
});

test('a picture with nothing changed says No visible change and draws nothing', () => {
  const out = mark('before.png', 'same.png');
  assert.match(out, /No visible change/);
  const s = side('same-marked.json');
  assert.equal(s.line, 'No visible change');
  assert.equal(s.marks.length, 0);
  assert.ok(!existsSync(join(dir, 'same-marked.png')));
});

test('content that only moved down is not marked', () => {
  mark('before.png', 'moved.png');
  assert.equal(side('moved-marked.json').marks.length, 0);
});

test('rows added at the foot are marked as added, a mark with no note says so for the card', () => {
  mark('before.png', 'tall.png');
  const s = side('tall-marked.json');
  assert.equal(s.marks.length, 1);
  assert.equal(s.marks[0].kind, 'added');
  assert.equal(s.marks[0].note, 'added');
  assert.equal(s.marks[0].noteGiven, false);
  const [x0, y0, x1, y1] = s.marks[0].box;
  assert.ok(x0 >= 10 && y0 >= 168 && x1 <= 92 && y1 <= 187, `box ${s.marks[0].box}`);
});

test.after(() => rmSync(dir, { recursive: true, force: true }));
