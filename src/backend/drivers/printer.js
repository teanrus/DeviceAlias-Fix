/**
 * printer.js — Работа с принтерами через CUPS
 *
 * Управление принтерами, их алиасами и поиском подключённых устройств.
 */

import { execSync } from 'child_process';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { log, success } from '../utils/logger.js';
import { createUdevRule, removeUdevRule, hasUdevRule, sanitizeAlias } from './udev.js';
import { getPrinterUsbIdentity } from './usb.js';

const UDEV_RULES_DIR = '/etc/udev/rules.d';
const PRINTER_ALIAS_PREFIX = '10-da-';

/**
 * @typedef {Object} PrinterDevice
 * @property {string} name — Имя принтера в CUPS
 * @property {string} uri — Device URI (например, 'usb://Canon/DR-M160?serial=...')
 * @property {string} [state] — Состояние (idle, processing, stopped)
 * @property {string} [description] — Описание
 * @property {string} [location] — Расположение
 * @property {string} [devicePath] — Путь к устройству
 * @property {string} [alias] — Текущий псевдоним
 */

/**
 * Получает список всех принтеров в CUPS
 * @returns {PrinterDevice[]}
 */
export function getPrinters() {
  try {
    const output = execSync('lpstat -p -l 2>/dev/null', { encoding: 'utf-8' });
    const lines = output.trim().split('\n').filter(Boolean);
    const printers = [];

    let currentPrinter = null;

    for (const line of lines) {
      // Строка: "printer NAME is idle.  enabled since DATE TIME"
      // Или:    "printer NAME is not available"
      const idleMatch = line.match(/printer\s+(\S+)\s+is\s+(.+)\./);
      if (idleMatch) {
        if (currentPrinter) printers.push(currentPrinter);
        const [, name, stateRaw] = idleMatch;
        currentPrinter = {
          name,
          state: stateRaw.trim().toLowerCase(),
        };
        continue;
      }

      // Строка: "  device URI = usb://..."
      const uriMatch = line.match(/device\s+URI\s+=\s+(.+)/);
      if (uriMatch && currentPrinter) {
        currentPrinter.uri = uriMatch[1].trim();
        currentPrinter.devicePath = currentPrinter.uri.replace(/^usb:\/\//, '');
        continue;
      }

      // Строка: "  description = ..."
      const descMatch = line.match(/description\s+=\s+(.+)/);
      if (descMatch && currentPrinter) {
        currentPrinter.description = descMatch[1].trim();
        continue;
      }

      // Строка: "  location = ..."
      const locMatch = line.match(/location\s+=\s+(.+)/);
      if (locMatch && currentPrinter) {
        currentPrinter.location = locMatch[1].trim();
        continue;
      }
    }

    if (currentPrinter) printers.push(currentPrinter);

    // Проверяем наличие псевдонимов и определяем USB-идентификаторы
    for (const printer of printers) {
      if (printer.uri) {
        printer.usbIdentity = getPrinterUsbIdentity(printer.uri);
        if (printer.usbIdentity) {
          printer.vid = printer.usbIdentity.vid;
          printer.pid = printer.usbIdentity.pid;
        }
      }
      printer.alias = findPrinterAlias(printer);
    }

    log('debug', `Found ${printers.length} printers`, { count: printers.length });
    return printers;
  } catch (err) {
    // CUPS — необязательная зависимость: без него принтеров просто нет
    log('debug', 'CUPS printer discovery failed', { error: err.message });
    return [];
  }
}

/**
 * Извлекает идентификаторы устройства из содержимого udev-правила
 * @param {string} content
 * @returns {{ vid?: string, pid?: string, serial?: string }}
 */
function parseRuleIdentity(content) {
  const vidMatch = content.match(/ATTR\{idVendor\}=="([0-9a-fA-F]{4})"/);
  const pidMatch = content.match(/ATTR\{idProduct\}=="([0-9a-fA-F]{4})"/);
  const serialMatch = content.match(/ATTR\{serial\}=="((?:\\.|[^"])*)"/);

  return {
    vid: vidMatch ? vidMatch[1].toLowerCase() : undefined,
    pid: pidMatch ? pidMatch[1].toLowerCase() : undefined,
    serial: serialMatch ? serialMatch[1].replace(/\\(.)/g, '$1') : undefined,
  };
}

/**
 * Ищет псевдоним для принтера по его USB-идентификаторам
 * @param {PrinterDevice} printer
 * @returns {string | undefined}
 */
function findPrinterAlias(printer) {
  try {
    if (!existsSync(UDEV_RULES_DIR)) return undefined;
    const identity = printer.usbIdentity || (printer.uri ? getPrinterUsbIdentity(printer.uri) : null);
    if (!identity || !identity.vid || !identity.pid) return undefined;

    const files = readdirSync(UDEV_RULES_DIR).filter(
      f => f.startsWith(PRINTER_ALIAS_PREFIX) && f.endsWith('.rules')
    );

    for (const file of files) {
      try {
        const content = readFileSync(join(UDEV_RULES_DIR, file), 'utf-8');
        if (!content.includes('printer/')) continue;

        const rule = parseRuleIdentity(content);
        if (rule.vid !== identity.vid || rule.pid !== identity.pid) continue;

        // Если правило привязано к serial, требуем совпадения serial
        if (rule.serial) {
          if (!identity.serial || rule.serial !== identity.serial) continue;
        }

        const alias = file.replace(PRINTER_ALIAS_PREFIX, '').replace('.rules', '');
        return alias;
      } catch {
        // Skip
      }
    }

    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Создаёт udev-правило для принтера
 * @param {string} devicePath — Device URI принтера (например, 'usb://Canon/DR-M160?serial=...')
 * @param {string} aliasName — Имя псевдонима
 * @returns {{ success: boolean, message: string }}
 */
export function createPrinterAlias(devicePath, aliasName) {
  const sanitized = sanitizeAlias(aliasName);
  if (!sanitized) {
    return { success: false, message: 'Недопустимое имя псевдонима' };
  }

  const identity = getPrinterUsbIdentity(devicePath);
  if (!identity || !identity.vid || !identity.pid) {
    return { success: false, message: 'Не удалось определить VID/PID устройства по URI принтера' };
  }

  const result = createUdevRule({
    alias: sanitized,
    vid: identity.vid,
    pid: identity.pid,
    serial: identity.serial,
    symlink: `printer/${sanitized}`,
    deviceType: 'printer',
  });

  if (result.success) {
    success(`Printer alias created: ${sanitized}`, { devicePath, alias: sanitized });
    return { success: true, message: `Псевдоним "${sanitized}" создан` };
  }

  return { success: false, message: result.message };
}

/**
 * Удаляет udev-правило принтера
 * @param {string} aliasName — Имя псевдонима
 * @returns {{ success: boolean, message: string }}
 */
export function removePrinterAlias(aliasName) {
  const sanitized = sanitizeAlias(aliasName);
  if (!sanitized) {
    return { success: false, message: 'Недопустимое имя псевдонима' };
  }

  const result = removeUdevRule(sanitized);
  if (!result.success) {
    return result;
  }

  success(`Printer alias removed: ${sanitized}`);
  return { success: true, message: `Псевдоним "${sanitized}" удалён` };
}

/**
 * Проверяет наличие псевдонима принтера
 * @param {string} aliasName
 * @returns {boolean}
 */
export function hasPrinterAlias(aliasName) {
  return hasUdevRule(aliasName);
}

export { sanitizeAlias };

/**
 * Проверяет, работает ли CUPS
 * @returns {boolean}
 */
export function isCupsRunning() {
  try {
    execSync('cupsctl 2>/dev/null', { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}
