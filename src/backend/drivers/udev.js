/**
 * udev.js — Управление правилами udev
 *
 * Создание, удаление и проверка правил udev для USB-устройств.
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
const DEVICE_ALIAS_PREFIX = '10-da-';

/**
 * @typedef {Object} UdevRule
 * @property {string} name — Имя правила (без .rules)
 * @property {string} content — Содержимое правила
 * @property {string} path — Полный путь к файлу
 */

/**
 * Экранирует строковое значение для подстановки в udev-правило
 * @param {string} value
 * @returns {string}
 */
function escapeUdevValue(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n]/g, '');
}

/**
 * Получает список всех правил DeviceAlias-Fix
 * @returns {UdevRule[]}
 */
export function getUdevRules() {
  try {
    if (!existsSync(UDEV_RULES_DIR)) return [];

    const files = readdirSync(UDEV_RULES_DIR)
      .filter(f => f.startsWith(DEVICE_ALIAS_PREFIX) && f.endsWith('.rules'))
      .sort();

    const rules = [];
    for (const file of files) {
      try {
        const content = readFileSync(join(UDEV_RULES_DIR, file), 'utf-8');
        rules.push({
          name: file.replace('.rules', ''),
          content,
          path: join(UDEV_RULES_DIR, file),
        });
      } catch {
        // Skip unreadable files
      }
    }

    log('debug', `Found ${rules.length} udev rules`, { count: rules.length });
    return rules;
  } catch (err) {
    error('Failed to list udev rules', { error: err.message });
    return [];
  }
}

/**
 * Создаёт udev-правило для USB-устройства
 * @param {Object} params
 * @param {string} params.alias — Имя псевдонима
 * @param {string} params.vid — Vendor ID (4 hex-символа)
 * @param {string} params.pid — Product ID (4 hex-символа)
 * @param {string} [params.serial] — Serial number (опционально)
 * @param {string} [params.symlink] — Полный путь симлинка (по умолчанию `devicealias/<alias>`)
 * @param {string} [params.deviceType] — Тип устройства: 'scanner' | 'printer' | 'generic'
 * @returns {{ success: boolean, message: string, path?: string }}
 */
export function createUdevRule({ alias, vid, pid, serial, symlink, deviceType = 'generic' }) {
  const sanitized = sanitizeAlias(alias);
  if (!sanitized) {
    return { success: false, message: 'Недопустимое имя псевдонима' };
  }

  const normalizedVid = String(vid || '').toLowerCase();
  const normalizedPid = String(pid || '').toLowerCase();
  if (!/^[0-9a-f]{4}$/.test(normalizedVid) || !/^[0-9a-f]{4}$/.test(normalizedPid)) {
    return { success: false, message: 'Некорректные VID/PID устройства' };
  }

  const ruleFile = `${DEVICE_ALIAS_PREFIX}${sanitized}.rules`;
  const rulePath = join(UDEV_RULES_DIR, ruleFile);
  const linkName = symlink || `devicealias/${sanitized}`;

  try {
    // Создаём директорию если нет
    if (!existsSync(UDEV_RULES_DIR)) {
      mkdirSync(UDEV_RULES_DIR, { recursive: true, mode: 0o755 });
    }

    // Формируем правило
    let rule = `# DeviceAlias-Fix: ${sanitized}\n`;
    rule += `# Type: ${deviceType}\n`;
    rule += `# Generated: ${new Date().toISOString()}\n`;
    rule += `SUBSYSTEM=="usb", ATTR{idVendor}=="${normalizedVid}", ATTR{idProduct}=="${normalizedPid}",`;

    if (serial) {
      rule += ` ATTR{serial}=="${escapeUdevValue(serial)}",`;
    }

    rule += ` SYMLINK+="${escapeUdevValue(linkName)}"\n`;

    writeFileSync(rulePath, rule, 'utf-8');

    // Применяем правила
    reloadUdevRules();

    success(`udev rule created: ${sanitized}`, { vid: normalizedVid, pid: normalizedPid, serial, deviceType });
    return { success: true, message: `Правило udev создано`, path: rulePath };
  } catch (err) {
    error('Failed to create udev rule', { error: err.message });
    return { success: false, message: `Ошибка: ${err.message}` };
  }
}

/**
 * Удаляет udev-правило
 * @param {string} aliasName — Имя псевдонима
 * @returns {{ success: boolean, message: string }}
 */
export function removeUdevRule(aliasName) {
  const sanitized = sanitizeAlias(aliasName);
  if (!sanitized) {
    return { success: false, message: 'Недопустимое имя псевдонима' };
  }

  const ruleFile = `${DEVICE_ALIAS_PREFIX}${sanitized}.rules`;
  const rulePath = join(UDEV_RULES_DIR, ruleFile);

  try {
    if (existsSync(rulePath)) {
      unlinkSync(rulePath);
    }

    reloadUdevRules();

    success(`udev rule removed: ${sanitized}`);
    return { success: true, message: `Правило udev удалено` };
  } catch (err) {
    error('Failed to remove udev rule', { error: err.message });
    return { success: false, message: `Ошибка: ${err.message}` };
  }
}

/**
 * Перезагружает правила udev
 */
export function reloadUdevRules() {
  try {
    execSync('udevadm control --reload-rules 2>/dev/null', { stdio: 'pipe' });
    execSync('udevadm trigger --subsystem-match=usb --action=add 2>/dev/null', { stdio: 'pipe' });
    log('debug', 'udev rules reloaded');
  } catch (err) {
    warn('Failed to reload udev rules', { error: err.message });
  }
}

/**
 * Проверяет наличие псевдонима
 * @param {string} aliasName
 * @returns {boolean}
 */
export function hasUdevRule(aliasName) {
  const sanitized = sanitizeAlias(aliasName);
  if (!sanitized) return false;

  const rulePath = join(UDEV_RULES_DIR, `${DEVICE_ALIAS_PREFIX}${sanitized}.rules`);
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
