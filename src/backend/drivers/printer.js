/**
 * printer.js — Работа с принтерами через CUPS
 *
 * Управление принтерами, их алиасами и поиском подключённых устройств.
 */

import { execSync } from 'child_process';
import {
  mkdirSync,
  writeFileSync,
  existsSync,
  unlinkSync,
  readdirSync,
  readFileSync,
} from 'fs';
import { join } from 'path';
import { log, error, warn, success } from '../utils/logger.js';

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

    // Проверяем наличие псевдонимов
    for (const printer of printers) {
      printer.alias = findPrinterAlias(printer.devicePath);
    }

    log('debug', `Found ${printers.length} printers`, { count: printers.length });
    return printers;
  } catch (err) {
    error('Failed to list printers', { error: err.message });
    return [];
  }
}

/**
 * Ищет псевдоним для принтера
 * @param {string} devicePath
 * @returns {string | undefined}
 */
function findPrinterAlias(devicePath) {
  try {
    if (!existsSync(UDEV_RULES_DIR)) return undefined;

    const files = readdirSync(UDEV_RULES_DIR).filter(
      f => f.startsWith(PRINTER_ALIAS_PREFIX) && f.endsWith('.rules')
    );

    for (const file of files) {
      try {
        const content = readFileSync(join(UDEV_RULES_DIR, file), 'utf-8');
        // Проверяем, содержит ли правило путь устройства
        if (content.includes(devicePath)) {
          const alias = file.replace(PRINTER_ALIAS_PREFIX, '').replace('.rules', '');
          return alias;
        }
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
 * @param {string} devicePath — Путь устройства (из device URI)
 * @param {string} aliasName — Имя псевдонима
 * @returns {{ success: boolean, message: string }}
 */
export function createPrinterAlias(devicePath, aliasName) {
  const sanitized = sanitizeAlias(aliasName);
  if (!sanitized) {
    return { success: false, message: 'Недопустимое имя псевдонима' };
  }

  const ruleFile = `${PRINTER_ALIAS_PREFIX}${sanitized}.rules`;
  const rulePath = join(UDEV_RULES_DIR, ruleFile);

  try {
    // Извлекаем VID/PID из devicePath (формат: Canon/DR-M160?serial=XXX&vendor=0xAAAA&product=0xBBBB)
    const vidMatch = devicePath.match(/vendor=0x([0-9a-fA-F]+)/);
    const pidMatch = devicePath.match(/product=0x([0-9a-fA-F]+)/);
    const serialMatch = devicePath.match(/serial=([^&]+)/);

    if (!vidMatch || !pidMatch) {
      return { success: false, message: 'Не удалось извлечь VID/PID из URI устройства' };
    }

    // Создаём udev-правило
    let rule = `# DeviceAlias-Fix: ${sanitized}\n`;
    rule += `# Auto-generated rule for printer ${sanitized}\n`;
    rule += `SUBSYSTEM=="usb", ATTR{idVendor}=="${vidMatch[1]}", ATTR{idProduct}=="${pidMatch[1]}",`;

    if (serialMatch) {
      rule += ` ATTR{serial}=="${serialMatch[1]}",`;
    }

    rule += ` SYML+="printer/${sanitized}"\n`;

    // Создаём директорию если нет
    if (!existsSync(UDEV_RULES_DIR)) {
      mkdirSync(UDEV_RULES_DIR, { recursive: true, mode: 0o755 });
    }

    writeFileSync(rulePath, rule, 'utf-8');

    // Перезагружаем правила udev
    try {
      execSync('udevadm control --reload-rules 2>/dev/null', { stdio: 'pipe' });
      execSync('udevadm trigger --subsystem-match=usb --action=add 2>/dev/null', { stdio: 'pipe' });
    } catch (e) {
      warn('Could not reload/trigger udev rules', { error: e.message });
    }

    success(`Printer alias created: ${sanitized}`, { devicePath, alias: sanitized });
    return { success: true, message: `Псевдоним "${sanitized}" создан` };
  } catch (err) {
    error('Failed to create printer alias', { error: err.message });
    return { success: false, message: `Ошибка: ${err.message}` };
  }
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

  const ruleFile = `${PRINTER_ALIAS_PREFIX}${sanitized}.rules`;
  const rulePath = join(UDEV_RULES_DIR, ruleFile);

  try {
    if (existsSync(rulePath)) {
      unlinkSync(rulePath);
    }

    try {
      execSync('udevadm control --reload-rules 2>/dev/null', { stdio: 'pipe' });
    } catch {
      // Ignore
    }

    success(`Printer alias removed: ${sanitized}`);
    return { success: true, message: `Псевдоним "${sanitized}" удалён` };
  } catch (err) {
    error('Failed to remove printer alias', { error: err.message });
    return { success: false, message: `Ошибка: ${err.message}` };
  }
}

/**
 * Проверяет наличие псевдонима принтера
 * @param {string} aliasName
 * @returns {boolean}
 */
export function hasPrinterAlias(aliasName) {
  const sanitized = sanitizeAlias(aliasName);
  if (!sanitized) return false;

  const rulePath = join(UDEV_RULES_DIR, `${PRINTER_ALIAS_PREFIX}${sanitized}.rules`);
  return existsSync(rulePath);
}

/**
 * Валидирует имя псевдонима
 * @param {string} name
 * @returns {string | null}
 */
export function sanitizeAlias(name) {
  if (!name || typeof name !== 'string') return null;
  const sanitized = name.trim().toUpperCase();
  if (/^[A-Z0-9_]{3,32}$/.test(sanitized)) {
    return sanitized;
  }
  return null;
}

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
