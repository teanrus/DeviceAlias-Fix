/**
 * logger.js — Журналирование действий
 *
 * Записывает логи в файл и консоль.
 * Логи хранятся в /var/log/devicealias-fix/
 */

import { mkdirSync, appendFileSync, existsSync, readFileSync, statSync, renameSync } from 'fs';
import { join } from 'path';

const LOG_DIR = '/var/log/devicealias-fix';
const LOG_FILE = join(LOG_DIR, 'devicealias-fix.log');
const LOG_MAX_BYTES = 5 * 1024 * 1024; // 5 МиБ

// Создаём директорию для логов при первом импорте
if (!existsSync(LOG_DIR)) {
  try {
    mkdirSync(LOG_DIR, { recursive: true, mode: 0o755 });
  } catch {
    // Не критично — логи будут только в консоль
  }
}

/**
 * @typedef {'info' | 'warn' | 'error' | 'debug' | 'success'} LogLevel
 */

/**
 * Форматирует временную метку
 * @returns {string}
 */
function timestamp() {
  return new Date().toISOString();
}

/**
 * Ротация файла лога при превышении лимита
 */
function rotateLogIfNeeded() {
  try {
    if (!existsSync(LOG_FILE)) return;
    const { size } = statSync(LOG_FILE);
    if (size >= LOG_MAX_BYTES) {
      renameSync(LOG_FILE, `${LOG_FILE}.1`);
    }
  } catch {
    // Игнорируем ошибки ротации
  }
}

/**
 * Записывает лог
 * @param {LogLevel} level — Уровень логирования
 * @param {string} message — Сообщение
 * @param {object} [meta] — Дополнительные данные
 */
export function log(level, message, meta = {}) {
  const entry = {
    time: timestamp(),
    level,
    message,
    ...meta,
  };

  const line = `[${entry.time}] [${level.toUpperCase()}] ${message}${
    Object.keys(meta).length ? ` | ${JSON.stringify(meta)}` : ''
  }\n`;

  // В консоль
  switch (level) {
    case 'error':
      console.error(line.trim());
      break;
    case 'warn':
      console.warn(line.trim());
      break;
    case 'success':
      console.log(`\x1b[32m${line.trim()}\x1b[0m`);
      break;
    default:
      console.log(line.trim());
  }

  // В файл (если директория доступна)
  try {
    if (existsSync(LOG_DIR)) {
      rotateLogIfNeeded();
      appendFileSync(LOG_FILE, line, 'utf-8');
    }
  } catch {
    // Игнорируем ошибки записи файлов
  }
}

/**
 * Получает содержимое логов (последние N строк)
 * @param {number} [lines=100] — Количество строк
 * @returns {string}
 */
export function getLogs(lines = 100) {
  try {
    if (!existsSync(LOG_FILE)) return '';
    const content = readFileSync(LOG_FILE, 'utf-8');
    const allLines = content.split('\n');
    return allLines.slice(-lines).join('\n');
  } catch {
    return '';
  }
}

// Экспортируем все уровни отдельно
export const info = (msg, meta) => log('info', msg, meta);
export const warn = (msg, meta) => log('warn', msg, meta);
export const error = (msg, meta) => log('error', msg, meta);
export const debug = (msg, meta) => log('debug', msg, meta);
export const success = (msg, meta) => log('success', msg, meta);
