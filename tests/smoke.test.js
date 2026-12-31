import test from 'node:test';
import assert from 'node:assert/strict';

import { sanitizeAlias as sanitizeScanner } from '../src/backend/drivers/scanner.js';
import { sanitizeAlias as sanitizeUdev, buildUdevRuleContent } from '../src/backend/drivers/udev.js';
import { sanitizeAlias as sanitizePrinter } from '../src/backend/drivers/printer.js';
import { isUsbScanner, isUsbPrinter } from '../src/backend/drivers/usb.js';
import { transliterate, removeAliasByName } from '../src/backend/helpers/alias-manager.js';
import { countUniqueAliases } from '../src/backend/routes/diagnose.js';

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

test('countUniqueAliases считает уникальные псевдонимы из всех источников', () => {
  const count = countUniqueAliases(
    [
      { name: '10-da-JETFLASHBAC' },
      { name: '10-da-GIA_SCANNER' },
      { name: '10-da-PRINTER_01' },
    ],
    [
      { alias: 'GIA_SCANNER', name: '10-da-GIA_SCANNER' },
    ],
    [
      { ruleName: '10-da-GIA_SCANNER' },
    ]
  );
  assert.equal(count, 3);
  assert.equal(countUniqueAliases([], [], []), 0);
});

test('buildUdevRuleContent формирует правила для block, tty и usb', () => {
  const storage = buildUdevRuleContent({
    alias: 'FLASH_01',
    vid: 'ab12',
    pid: 'cd34',
    serial: 'SN-1',
    deviceType: 'storage',
    subsystem: 'block',
    parent: true,
    matchExtra: 'ENV{DEVTYPE}=="disk", ENV{ID_BUS}=="usb",',
  });
  assert.match(storage, /# Type: storage/);
  assert.match(storage, /SUBSYSTEM=="block"/);
  assert.match(storage, /ENV\{DEVTYPE\}=="disk"/);
  assert.match(storage, /ATTRS\{idVendor\}=="ab12"/);
  assert.match(storage, /ATTRS\{serial\}=="SN-1"/);
  assert.match(storage, /SYMLINK\+="devicealias\/FLASH_01"/);

  const serial = buildUdevRuleContent({
    alias: 'UART_01',
    vid: '0403',
    pid: '6001',
    deviceType: 'serial',
    subsystem: 'tty',
    parent: true,
    extraOptions: 'MODE="0660", GROUP="dialout"',
  });
  assert.match(serial, /SUBSYSTEM=="tty"/);
  assert.match(serial, /MODE="0660"/);
  assert.match(serial, /GROUP="dialout"/);
  assert.doesNotMatch(serial, /ATTRS\{serial\}/);

  const usb = buildUdevRuleContent({
    alias: 'TOKEN_01',
    vid: '1234',
    pid: '5678',
    serial: 'ABC',
    deviceType: 'usb',
  });
  assert.match(usb, /SUBSYSTEM=="usb"/);
  assert.match(usb, / ATTR\{idVendor\}=="1234"/);
  assert.match(usb, / ATTR\{serial\}=="ABC"/);
});
