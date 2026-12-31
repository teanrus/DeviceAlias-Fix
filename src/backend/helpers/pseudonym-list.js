/**
 * pseudonym-list.js — Управление списком псевдонимов
 *
 * Работает с /var/lib/mos-scanner-prepare/pseudonym-list
 * (и аналогичными файлами для принтеров).
 */

import {
  readFileSync,
  writeFileSync,
  appendFileSync,
  existsSync,
  mkdirSync,
} from 'fs';
import { join } from 'path';
import { error } from '../utils/logger.js';

const PSEUDONYM_LIST = '/var/lib/mos-scanner-prepare/pseudonym-list';

/**
 * @typedef {Object} PseudonymEntry
 * @property {string} ruleName — Имя правила (например, '10-da-GIA_SCANNER')
 * @property {string} devicePath — Путь к устройству
 */

/**
 * Получает список всех псевдонимов
 * @returns {PseudonymEntry[]}
 */
export function getPseudonymList() {
  try {
    if (!existsSync(PSEUDONYM_LIST)) return [];

    const content = readFileSync(PSEUDONYM_LIST, 'utf-8');
    const lines = content.trim().split('\n').filter(Boolean);
    const entries = [];

    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 2) {
        entries.push({
          ruleName: parts[0],
          devicePath: parts.slice(1).join(' '),
        });
      }
    }

    return entries;
  } catch (err) {
    error('Failed to read pseudonym list', { error: err.message });
    return [];
  }
}

/**
 * Добавляет запись в список псевдонимов
 * @param {string} ruleName — Имя правила
 * @param {string} devicePath — Путь к устройству
 * @returns {boolean}
 */
export function addPseudonymEntry(ruleName, devicePath) {
  try {
    ensurePseudonymList();
    const line = `${ruleName} ${devicePath}\n`;
    appendFileSync(PSEUDONYM_LIST, line, 'utf-8');
    return true;
  } catch (err) {
    error('Failed to add pseudonym entry', { error: err.message });
    return false;
  }
}

/**
 * Удаляет запись из списка псевдонимов
 * @param {string} ruleName — Имя правила
 * @returns {boolean}
 */
export function removePseudonymEntry(ruleName) {
  try {
    if (!existsSync(PSEUDONYM_LIST)) return false;

    const content = readFileSync(PSEUDONYM_LIST, 'utf-8');
    const lines = content.split('\n').filter(line => {
      const parts = line.trim().split(/\s+/);
      return parts[0] !== ruleName;
    });
    writeFileSync(PSEUDONYM_LIST, lines.join('\n') + '\n', 'utf-8');
    return true;
  } catch (err) {
    error('Failed to remove pseudonym entry', { error: err.message });
    return false;
  }
}

/**
 * Проверяет, существует ли запись
 * @param {string} ruleName
 * @returns {boolean}
 */
export function hasPseudonymEntry(ruleName) {
  try {
    if (!existsSync(PSEUDONYM_LIST)) return false;
    const content = readFileSync(PSEUDONYM_LIST, 'utf-8');
    return content
      .split('\n')
      .some(line => line.trim().split(/\s+/)[0] === ruleName);
  } catch {
    return false;
  }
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
