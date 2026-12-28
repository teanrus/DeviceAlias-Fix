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

const SANE_ALIASES_DIR = '/etc/sane.d/dll.aliases.d';
const PSEUDONYM_LIST = '/var/lib/mos-scanner-prepare/pseudonym-list';
const ALIAS_PREFIX = '10-da-'; // Device Alias prefix (вместо 10-msp-)

/**
 * @typedef {Object} ScannerDevice
 * @property {string} uri — URI сканера (например, 'canon_dr:libusb:001:018')
 * @property {string} name — Имя сканера (например, 'CANON DR-M160')
 * @property {string} [alias] — Текущий псевдоним (если назначен)
 * @property {string} [devicePath] — Путь к устройству (например, 'libusb:001:018')
 * @property {string} [driver] — Драйвер SANE (например, 'canon_dr')
 */

/**
 * Получает список всех доступных сканеров
 * @returns {ScannerDevice[]}
 */
export function getScanners() {
  try {
    const output = execSync('scanimage -L 2>/dev/null', { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] });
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
          scanner.devicePath = uriParts.slice(1).join(':');
        }

        // Проверяем, есть ли псевдоним
        const alias = findScannerAlias(uri);
        if (alias) {
          scanner.alias = alias;
        }

        scanners.push(scanner);
      }
    }

    log('debug', `Found ${scanners.length} scanners`, { count: scanners.length });
    return scanners;
  } catch (err) {
    error('Failed to list scanners', { error: err.message });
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
    // Ищем в pseudonym-list
    if (existsSync(PSEUDONYM_LIST)) {
      const content = readFileSync(PSEUDONYM_LIST, 'utf-8');
      const lines = content.split('\n');
      for (const line of lines) {
        if (line.includes(uri.split(':')[1])) { // matching by device path
          const parts = line.split(/\s+/);
          // Extract alias from filename prefix 10-da-ALIAS
          const filename = parts[0] || '';
          if (filename.startsWith(ALIAS_PREFIX)) {
            return filename.slice(ALIAS_PREFIX.length);
          }
        }
      }
    }

    // Ищем в алиасах SANE
    if (existsSync(SANE_ALIASES_DIR)) {
      const files = readdirSync(SANE_ALIASES_DIR).filter(f => f.endsWith('.alias'));
      for (const file of files) {
        try {
          const content = readFileSync(join(SANE_ALIASES_DIR, file), 'utf-8');
          const aliasMatch = content.match(/alias\s+(\S+)\s+/);
          if (aliasMatch && content.includes(uri)) {
            const filename = file.replace('.alias', '');
            if (filename.startsWith(ALIAS_PREFIX)) {
              return filename.slice(ALIAS_PREFIX.length);
            }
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
  const devicePath = uri.split(':').slice(1).join(':');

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

    // Удаляем из pseudonym-list
    if (existsSync(PSEUDONYM_LIST)) {
      let content = readFileSync(PSEUDONYM_LIST, 'utf-8');
      const lines = content.split('\n').filter(line => !line.includes(ALIAS_PREFIX + sanitized));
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
