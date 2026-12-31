import test from 'node:test';
import assert from 'node:assert/strict';

import { sanitizeAlias as sanitizeScanner } from '../src/backend/drivers/scanner.js';
import { sanitizeAlias as sanitizeUdev } from '../src/backend/drivers/udev.js';
import { sanitizeAlias as sanitizePrinter } from '../src/backend/drivers/printer.js';
import { isUsbScanner, isUsbPrinter } from '../src/backend/drivers/usb.js';
import { transliterate, removeAliasByName } from '../src/backend/helpers/alias-manager.js';

test('sanitizeAlias принимает корректные имена', () => {
  for (const fn of [sanitizeScanner, sanitizeUdev, sanitizePrinter]) {
    assert.equal(fn('  scanner_01 '), 'SCANNER_01');
    assert.equal(fn('my-alias'), null);
    assert.equal(fn('кириллица'), null);
    assert.equal(fn('ab'), null);
    assert.equal(fn('a'.repeat(33)), null);
    assert.equal(fn(null), null);
  }
});

test('transliterate переводит кириллицу в латиницу', () => {
  assert.equal(transliterate('Сканер-1'), 'skaner-1');
  assert.equal(transliterate('Принтер №2'), 'printer №2');
});

test('isUsbScanner определяется по классу и VID даже без root-деталей', () => {
  assert.equal(isUsbScanner({ vid: '04a9' }, null), true);
  assert.equal(isUsbScanner({ vid: '1234' }, { interfaceClasses: [0x0b] }), true);
  assert.equal(isUsbScanner({ vid: '1234' }, null), false);
});

test('isUsbPrinter определяется по классу и VID даже без root-деталей', () => {
  assert.equal(isUsbPrinter({ vid: '0e56' }, null), true);
  assert.equal(isUsbPrinter({ vid: '1234' }, { interfaceClasses: [0x07] }), true);
  assert.equal(isUsbPrinter({ vid: '1234' }, null), false);
});

test('removeAliasByName валидирует имя и тип записи', () => {
  assert.equal(removeAliasByName('bad name!').success, false);
  assert.equal(removeAliasByName('').success, false);
  assert.equal(removeAliasByName('VALID_NAME', 'unknown').success, false);
});
