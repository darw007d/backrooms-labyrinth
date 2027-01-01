import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EMOTES, NAME_A, NAME_B, SHAPES, TEDDY_NAMES, THEMES } from '../shared/game.js';
import { PAGE_FR, TEXT, getLang, pickLang, playerName, setLang } from '../shared/lang.js';

test('French says everything English says', () => {
  const shape = (v) => {
    if (Array.isArray(v)) return v.length;
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v;
  };
  assert.deepEqual(shape(TEXT.fr), shape(TEXT.en));
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const used = [...html.matchAll(/data-tl?="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(used)].sort(), Object.keys(PAGE_FR).sort());
});

test('no sentence has a hole in either language, and names stay distinct', () => {
  for (const x of Object.values(TEXT)) {
    const names = NAME_A.flatMap((_, a) => NAME_B.map((__, b) => x.name(a, b)));
    assert.equal(new Set(names).size, names.length);
    assert.equal(new Set(x.teddies).size, TEDDY_NAMES.length);
    assert.equal(x.welcomeTo.length, THEMES.length);
    const said = [...names, ...SHAPES.flatMap((_, s) => [x.foundKey(s), x.locked(s), x.needKey(s), x.keyLabel(s, true), x.keyLabel(s, false)]),
      ...EMOTES.flatMap((_, e) => [x.says(null, e), x.says('Z', e)]), ...TEDDY_NAMES.flatMap((_, n) => [x.foundTeddy(n), x.friendTeddy('Z', n)]),
      ...Array.from({ length: 8 }, (_, d) => x.foundParchment(d))];
    for (const s of said) assert.doesNotMatch(s, /undefined|null|NaN/);
  }
});

test('the language follows the device, and French names agree', () => {
  assert.equal(pickLang(['fr-CA', 'en']), 'fr');
  assert.equal(pickLang(['de-DE', 'en-GB', 'fr']), 'en');
  assert.equal(pickLang(['de']), 'en');
  setLang('fr');
  assert.equal(playerName({ a: 5, b: 0 }), 'Loutre Curieuse');
  assert.equal(playerName({ a: 5, b: 4 }), 'Renard Curieux');
  setLang('constructor');
  assert.equal(getLang(), 'en');
});
