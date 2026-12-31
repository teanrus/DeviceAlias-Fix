/**
 * logs.js — Роутер для просмотра логов
 *
 * GET  /api/logs       — последние строки логов
 * POST /api/logs/clear — очистка логов
 */

import { Router } from 'express';
import {
  existsSync,
  writeFileSync,
  openSync,
  fstatSync,
  readSync,
  closeSync,
} from 'fs';
import { join } from 'path';
import { log } from '../utils/logger.js';

const LOG_DIR = '/var/log/devicealias-fix';
const LOG_FILE = join(LOG_DIR, 'devicealias-fix.log');
const CHUNK_SIZE = 64 * 1024;

const router = Router();

/**
 * Читает последние N строк файла чанками (без загрузки всего файла в память)
 * и подсчитывает общее число строк.
 * @param {string} filePath
 * @param {number} maxLines
 * @returns {{ content: string, totalLines: number }}
 */
function readLastLines(filePath, maxLines) {
  const fd = openSync(filePath, 'r');
  try {
    const { size } = fstatSync(fd);
    if (size === 0) return { content: '', totalLines: 0 };

    // Подсчёт общего числа строк потоково, чанками
    let totalLines = 0;
    let position = 0;
    const countBuffer = Buffer.alloc(CHUNK_SIZE);
    while (position < size) {
      const readSize = Math.min(CHUNK_SIZE, size - position);
      const bytes = readSync(fd, countBuffer, 0, readSize, position);
      if (bytes <= 0) break;
      for (let i = 0; i < bytes; i++) {
        if (countBuffer[i] === 0x0a) totalLines++;
      }
      position += bytes;
    }
    if (size > 0 && countBuffer[0] !== undefined) {
      // Если файл не оканчивается переводом строки — последняя строка тоже считается
      const lastByte = Buffer.alloc(1);
      readSync(fd, lastByte, 0, 1, size - 1);
      if (lastByte[0] !== 0x0a) totalLines++;
    }

    // Чтение хвоста файла с конца
    let tail = '';
    position = size;
    while (position > 0) {
      const readSize = Math.min(CHUNK_SIZE, position);
      position -= readSize;
      const buffer = Buffer.alloc(readSize);
      readSync(fd, buffer, 0, readSize, position);
      tail = buffer.toString('utf-8') + tail;
      const lineCount = tail.split('\n').length - 1;
      if (lineCount >= maxLines) break;
    }

    const allLines = tail.split('\n');
    const content = allLines.slice(-maxLines).join('\n');
    return { content, totalLines };
  } finally {
    closeSync(fd);
  }
}

/**
 * GET /api/logs
 * Возвращает последние N строк логов
 * Query: ?lines=100
 */
router.get('/', (req, res) => {
  try {
    const parsed = parseInt(req.query.lines, 10) || 100;
    const lines = Math.min(Math.max(parsed, 1), 2000);

    if (!existsSync(LOG_FILE)) {
      return res.json({ success: true, logs: '', totalLines: 0 });
    }

    const { content, totalLines } = readLastLines(LOG_FILE, lines);

    res.json({
      success: true,
      logs: content,
      totalLines,
    });
  } catch (err) {
    log('error', 'Failed to read logs', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * POST /api/logs/clear
 * Очищает лог-файл
 */
router.post('/clear', (req, res) => {
  try {
    if (existsSync(LOG_FILE)) {
      writeFileSync(LOG_FILE, '', 'utf-8');
    }
    log('info', 'Logs cleared');
    res.json({ success: true, message: 'Логи очищены' });
  } catch (err) {
    log('error', 'Failed to clear logs', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
