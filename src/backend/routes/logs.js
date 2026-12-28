/**
 * logs.js — Роутер для просмотра логов
 *
 * GET /api/logs — последние строки логов
 * GET /api/logs/clear — очистка логов
 */

import { Router } from 'express';
import { readFileSync, existsSync, writeFileSync } from 'fs';
import { join } from 'path';
import { log } from '../utils/logger.js';

const LOG_DIR = '/var/log/devicealias-fix';
const LOG_FILE = join(LOG_DIR, 'devicealias-fix.log');

const router = Router();

/**
 * GET /api/logs
 * Возвращает последние N строк логов
 * Query: ?lines=100
 */
router.get('/', (req, res) => {
  try {
    const lines = parseInt(req.query.lines, 10) || 100;

    if (!existsSync(LOG_FILE)) {
      return res.json({ success: true, logs: '', totalLines: 0 });
    }

    const content = readFileSync(LOG_FILE, 'utf-8');
    const allLines = content.split('\n');
    const recentLines = allLines.slice(-lines);

    res.json({
      success: true,
      logs: recentLines.join('\n'),
      totalLines: allLines.length,
    });
  } catch (err) {
    log('error', 'Failed to read logs', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/logs/clear
 * Очищает лог-файл
 */
router.get('/clear', (req, res) => {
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
