import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  KEYBOARD_LAYOUTS,
  getLayoutRows,
  buildKeyIndex
} from '../../public/lib/layout.mjs';

const RU_LETTERS = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя';
const EN_LETTERS = 'abcdefghijklmnopqrstuvwxyz';

test('both layouts are defined with non-empty rows', () => {
  for (const lang of ['ru', 'en']) {
    assert.ok(Array.isArray(KEYBOARD_LAYOUTS[lang]));
    assert.ok(KEYBOARD_LAYOUTS[lang].length >= 5);
    for (const row of KEYBOARD_LAYOUTS[lang]) {
      assert.ok(row.length > 0);
      for (const key of row) assert.equal(typeof key.id, 'string');
    }
  }
});

test('getLayoutRows falls back to English for unknown languages', () => {
  assert.equal(getLayoutRows('ru'), KEYBOARD_LAYOUTS.ru);
  assert.equal(getLayoutRows('en'), KEYBOARD_LAYOUTS.en);
  assert.equal(getLayoutRows('de'), KEYBOARD_LAYOUTS.en);
  assert.equal(getLayoutRows(undefined), KEYBOARD_LAYOUTS.en);
});

test('buildKeyIndex("en") maps base chars without Shift and shifted chars with Shift', () => {
  const index = buildKeyIndex('en');
  assert.deepEqual(index.a, { id: 'KeyA', shift: false });
  assert.deepEqual(index.A, { id: 'KeyA', shift: true });
  assert.deepEqual(index.q, { id: 'KeyQ', shift: false });
  assert.deepEqual(index.Q, { id: 'KeyQ', shift: true });
  assert.deepEqual(index['!'], { id: 'Digit1', shift: true });
  assert.deepEqual(index['1'], { id: 'Digit1', shift: false });
  assert.deepEqual(index['/'], { id: 'Slash', shift: false });
  assert.deepEqual(index['?'], { id: 'Slash', shift: true });
  assert.deepEqual(index['\\'], { id: 'Backslash', shift: false });
  assert.deepEqual(index['|'], { id: 'Backslash', shift: true });
});

test('buildKeyIndex("ru") maps Cyrillic letters and punctuation', () => {
  const index = buildKeyIndex('ru');
  assert.deepEqual(index['й'], { id: 'KeyQ', shift: false });
  assert.deepEqual(index['Й'], { id: 'KeyQ', shift: true });
  assert.deepEqual(index['а'], { id: 'KeyF', shift: false });
  assert.deepEqual(index['А'], { id: 'KeyF', shift: true });
  assert.deepEqual(index['я'], { id: 'KeyZ', shift: false });
  assert.deepEqual(index['Я'], { id: 'KeyZ', shift: true });
  assert.deepEqual(index['ё'], { id: 'Backquote', shift: false });
  assert.deepEqual(index['Ё'], { id: 'Backquote', shift: true });
  assert.deepEqual(index['.'], { id: 'Slash', shift: false });
  assert.deepEqual(index[','], { id: 'Slash', shift: true });
  // In the ru layout the "/" sign is Shift+Backslash (first registration wins)
  assert.deepEqual(index['/'], { id: 'Backslash', shift: true });
  assert.deepEqual(index['№'], { id: 'Digit3', shift: true });
});

test('every alphabet letter is mapped in its layout', () => {
  const en = buildKeyIndex('en');
  for (const ch of EN_LETTERS) {
    assert.ok(en[ch], `en lowercase ${ch} missing`);
    assert.ok(en[ch.toUpperCase()], `en uppercase ${ch.toUpperCase()} missing`);
  }

  const ru = buildKeyIndex('ru');
  for (const ch of RU_LETTERS) {
    assert.ok(ru[ch], `ru lowercase ${ch} missing`);
    assert.ok(ru[ch.toUpperCase()], `ru uppercase ${ch.toUpperCase()} missing`);
  }
});

test('digits, space and newline are mapped in both layouts', () => {
  for (const lang of ['ru', 'en']) {
    const index = buildKeyIndex(lang);
    for (const digit of '0123456789') {
      assert.deepEqual(index[digit], { id: `Digit${digit}`, shift: false });
    }
    assert.deepEqual(index[' '], { id: 'Space', shift: false });
    assert.deepEqual(index['\n'], { id: 'Enter', shift: false });
  }
});

test('an unknown language falls back to the English layout', () => {
  assert.deepEqual(buildKeyIndex('xx'), buildKeyIndex('en'));
});
