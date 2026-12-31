/**
 * scanner.js — Работа со сканерами через SANE
 *
 * Управление SANE-алиасами, псевдонимами и поиском сканеров.
 */

import { execSync } from 'child_process';
import {
  mkdirSync,
  appendFileSync,
  readFileSync,
  writeFileSync,
  existsSync,
  unlinkSync,
  readdirSync,
} from 'fs';
import { join } from 'path';
import { log, error, warn, success } from '../utils/logger.js';
import { createUdevRule, removeUdevRule } from './udev.js';
import { getUsbIdentityByBusDevice } from './usb.js';

const SANE_ALIASES_DIR = '/etc/sane.d/dll.aliases.d';
const PSEUDONYM_LIST = '/var/lib/mos-scanner-prepare/pseudonym-list';
const ALIAS_PREFIX = '10-da-'; // Device Alias prefix

/**
 * @typedef {Object} ScannerDevice
 * @property {string} uri — URI сканера (например, 'canon_dr:libusb:001:018')
 * @property {string} name — Имя сканера (например, 'CANON DR-M160')
 * @property {string} [alias] — Текущий псевдоним (если назначен)
 * @property {string} [devicePath] — Путь к устройству (например, 'libusb:001:018')
 * @property {string} [driver] — Драйвер SANE (например, 'canon_dr')
 */

/**
 * Извлекает путь устройства из URI сканера (без имени драйвера)
 * @param {string} uri
 * @returns {string}
 */
function getDevicePath(uri) {
  return String(uri || '').split(':').slice(1).join(':');
}

/**
 * Извлекает номер шины и устройства USB из пути SANE
 * @param {string} devicePath
 * @returns {{ bus: string, device: string } | null}
 */
function getBusDevice(devicePath) {
  const match = String(devicePath || '').match(/libusb:(\d+):(\d+)/);
  if (!match) return null;
  return { bus: match[1], device: match[2] };
}

const SCANNERS_CACHE_TTL = 10000;
let scannersCache = null;
let scannersCacheTime = 0;

/**
 * Получает список всех доступных сканеров
 * @param {{ force?: boolean }} [options]
 * @returns {ScannerDevice[]}
 */
export function getScanners(options = {}) {
  const force = Boolean(options && options.force);
  if (!force && scannersCache && (Date.now() - scannersCacheTime) < SCANNERS_CACHE_TTL) {
    return scannersCache;
  }

  try {
    const output = execSync('scanimage -L 2>/dev/null', {
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'pipe'],
      // scanimage может долго перебирать сетевые бэкенды — ограничиваем ожидание
      timeout: 2000,
      killSignal: 'SIGKILL',
    });
    const lines = output.trim().split('\n').filter(Boolean);
    const scanners = [];

    for (const line of lines) {
      // Формат: device `URI' is a NAME
      const match = line.match(/device\s+`([^']+)'\s+is\s+(.+)/);
      if (match) {
        const [, uri, name] = match;
        const scanner = {
          uri,
          name: name.trim(),
        };

        // Извлекаем devicePath и driver
        const uriParts = uri.split(':');
        if (uriParts.length >= 2) {
          scanner.driver = uriParts[0];
          scanner.devicePath = getDevicePath(uri);
        }

        // Определяем USB-идентификаторы (VID/PID/serial) для стабильной идентификации
        const busDevice = getBusDevice(scanner.devicePath);
        if (busDevice) {
          const identity = getUsbIdentityByBusDevice(busDevice.bus, busDevice.device);
          if (identity) {
            scanner.vid = identity.vid;
            scanner.pid = identity.pid;
            scanner.serial = identity.serial;
          }
        }

        // Проверяем, есть ли псевдоним
        const alias = findScannerAlias(uri);
        if (alias) {
          scanner.alias = alias;
        }

        scanners.push(scanner);
      }
    }

    scannersCache = scanners;
    scannersCacheTime = Date.now();
    log('debug', `Found ${scanners.length} scanners`, { count: scanners.length });
    return scanners;
  } catch (err) {
    const isTimeout = err.signal === 'SIGKILL'
      || err.code === 'ETIMEDOUT'
      || /ETIMEDOUT|timed out/i.test(err.message || '');
    if (isTimeout) {
      // scanimage при отсутствии сканеров может долго перебирать бэкенды
      log('debug', 'scanimage -L timed out', { timeoutMs: 2000 });
    } else {
      error('Failed to list scanners', { error: err.message });
    }
    scannersCache = [];
    scannersCacheTime = Date.now();
    return [];
  }
}

/**
 * Ищет псевдоним для URI сканера
 * @param {string} uri
 * @returns {string | undefined}
 */
function findScannerAlias(uri) {
  try {
    const devicePath = getDevicePath(uri);

    // Ищем в pseudonym-list по точному совпадению пути устройства
    if (devicePath && existsSync(PSEUDONYM_LIST)) {
      const content = readFileSync(PSEUDONYM_LIST, 'utf-8');
      const lines = content.split('\n').filter(Boolean);
      for (const line of lines) {
        const parts = line.trim().split(/\s+/);
        if (parts.length < 2) continue;
        const ruleName = parts[0];
        const entryPath = parts.slice(1).join(' ');
        if (entryPath === devicePath && ruleName.startsWith(ALIAS_PREFIX)) {
          return ruleName.slice(ALIAS_PREFIX.length);
        }
      }
    }

    // Ищем в алиасах SANE по точному вхождению URI
    if (existsSync(SANE_ALIASES_DIR)) {
      const files = readdirSync(SANE_ALIASES_DIR).filter(f => f.endsWith('.alias'));
      for (const file of files) {
        if (!file.startsWith(ALIAS_PREFIX)) continue;
        try {
          const content = readFileSync(join(SANE_ALIASES_DIR, file), 'utf-8');
          if (content.includes(uri)) {
            return file.replace('.alias', '').slice(ALIAS_PREFIX.length);
          }
        } catch {
          // Skip unreadable files
        }
      }
    }

    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Получает список всех SANE-алиасов DeviceAlias-Fix
 * @returns {{ name: string, alias: string, path: string, content: string }[]}
 */
export function getScannerAliases() {
  try {
    if (!existsSync(SANE_ALIASES_DIR)) return [];
    const files = readdirSync(SANE_ALIASES_DIR)
      .filter(f => f.startsWith(ALIAS_PREFIX) && f.endsWith('.alias'))
      .sort();

    return files.map(file => {
      const path = join(SANE_ALIASES_DIR, file);
      let content = '';
      try {
        content = readFileSync(path, 'utf-8');
      } catch {
        // Skip unreadable files
      }
      return {
        name: file.replace('.alias', ''),
        alias: file.replace('.alias', '').slice(ALIAS_PREFIX.length),
        path,
        content,
      };
    });
  } catch (err) {
    error('Failed to list scanner aliases', { error: err.message });
    return [];
  }
}

/**
 * Создаёт псевдоним для сканера
 * @param {string} uri — URI сканера
 * @param {string} aliasName — Имя псевдонима
 * @returns {{ success: boolean, message: string }}
 */
export function createScannerAlias(uri, aliasName) {
  const sanitized = sanitizeAlias(aliasName);
  if (!sanitized) {
    return { success: false, message: 'Недопустимое имя псевдонима' };
  }

  const aliasFile = `${ALIAS_PREFIX}${sanitized}.alias`;
  const aliasPath = join(SANE_ALIASES_DIR, aliasFile);
  const devicePath = getDevicePath(uri);

  try {
    // Создаём директорию если нет
    if (!existsSync(SANE_ALIASES_DIR)) {
      mkdirSync(SANE_ALIASES_DIR, { recursive: true, mode: 0o755 });
    }

    // Создаём SANE-алиас
    const aliasContent = `10-da-${sanitized} ${uri}\nalias ${sanitized} ${uri}\n`;
    writeFileSync(aliasPath, aliasContent, 'utf-8');

    // Обновляем pseudonym-list
    ensurePseudonymList();
    appendFileSync(PSEUDONYM_LIST, `${ALIAS_PREFIX}${sanitized} ${devicePath}\n`, 'utf-8');

    // Создаём udev-правило для стабильной символической ссылки /dev/devicealias/<ALIAS>
    const busDevice = getBusDevice(devicePath);
    const identity = busDevice
      ? getUsbIdentityByBusDevice(busDevice.bus, busDevice.device)
      : null;
    if (identity) {
      const udevResult = createUdevRule({
        alias: sanitized,
        vid: identity.vid,
        pid: identity.pid,
        serial: identity.serial,
        deviceType: 'scanner',
      });
      if (!udevResult.success) {
        warn('Could not create udev rule for scanner', { alias: sanitized, message: udevResult.message });
      }
    } else {
      warn('Could not determine USB identity for scanner', { uri, alias: sanitized });
    }

    // Перезагружаем правила udev
    try {
      execSync('udevadm control --reload-rules 2>/dev/null', { stdio: 'pipe' });
    } catch {
      warn('Could not reload udev rules', { alias: sanitized });
    }

    success(`Scanner alias created: ${sanitized}`, { uri, alias: sanitized });
    return { success: true, message: `Псевдоним "${sanitized}" создан` };
  } catch (err) {
    error('Failed to create scanner alias', { error: err.message, alias: sanitized });
    return { success: false, message: `Ошибка: ${err.message}` };
  }
}

/**
 * Удаляет псевдоним сканера
 * @param {string} aliasName — Имя псевдонима
 * @returns {{ success: boolean, message: string }}
 */
export function removeScannerAlias(aliasName) {
  const sanitized = sanitizeAlias(aliasName);
  if (!sanitized) {
    return { success: false, message: 'Недопустимое имя псевдонима' };
  }

  const aliasFile = `${ALIAS_PREFIX}${sanitized}.alias`;
  const aliasPath = join(SANE_ALIASES_DIR, aliasFile);

  try {
    // Удаляем файл алиаса
    if (existsSync(aliasPath)) {
      unlinkSync(aliasPath);
    }

    // Удаляем udev-правило (если создавалось)
    removeUdevRule(sanitized);

    // Удаляем из pseudonym-list по точному имени правила
    if (existsSync(PSEUDONYM_LIST)) {
      const content = readFileSync(PSEUDONYM_LIST, 'utf-8');
      const lines = content.split('\n').filter(line => {
        const parts = line.trim().split(/\s+/);
        return parts[0] !== `${ALIAS_PREFIX}${sanitized}`;
      });
      writeFileSync(PSEUDONYM_LIST, lines.join('\n') + '\n', 'utf-8');
    }

    try {
      execSync('udevadm control --reload-rules 2>/dev/null', { stdio: 'pipe' });
    } catch {
      // Ignore
    }

    success(`Scanner alias removed: ${sanitized}`);
    return { success: true, message: `Псевдоним "${sanitized}" удалён` };
  } catch (err) {
    error('Failed to remove scanner alias', { error: err.message });
    return { success: false, message: `Ошибка: ${err.message}` };
  }
}

/**
 * Проверяет наличие псевдонима
 * @param {string} aliasName
 * @returns {boolean}
 */
export function hasScannerAlias(aliasName) {
  const sanitized = sanitizeAlias(aliasName);
  if (!sanitized) return false;

  const aliasPath = join(SANE_ALIASES_DIR, `${ALIAS_PREFIX}${sanitized}.alias`);
  return existsSync(aliasPath);
}

/**
 * Обеспечивает существование pseudonym-list
 */
function ensurePseudonymList() {
  const dir = join(PSEUDONYM_LIST, '..');
  if (!existsSync(dir)) {
    try {
      mkdirSync(dir, { recursive: true, mode: 0o755 });
    } catch {
      // Ignore
    }
  }
  if (!existsSync(PSEUDONYM_LIST)) {
    try {
      writeFileSync(PSEUDONYM_LIST, '', 'utf-8');
    } catch {
      // Ignore
    }
  }
}

/**
 * Валидирует имя псевдонима
 * @param {string} name
 * @returns {string | null}
 */
export function sanitizeAlias(name) {
  if (!name || typeof name !== 'string') return null;
  const sanitized = name.trim().toUpperCase();
  // Только латиница, цифры, подчёркивания; 3-32 символа
  if (/^[A-Z0-9_]{3,32}$/.test(sanitized)) {
    return sanitized;
  }
  return null;
}
