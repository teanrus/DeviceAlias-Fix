/**
 * alias.js — Роутер для управления псевдонимами
 *
 * POST /api/alias/assign     — назначить псевдоним
 * POST /api/alias/remove     — удалить псевдоним
 * POST /api/alias/manual     — ручной ввод псевдонима
 * GET  /api/alias/list       — список всех псевдонимов
 */

import { Router } from 'express';
import { assignAlias, removeAlias } from '../helpers/alias-manager.js';
import { getUdevRules } from '../drivers/udev.js';
import { sanitizeAlias, getScannerAliases } from '../drivers/scanner.js';
import { log } from '../utils/logger.js';

const router = Router();

/**
 * POST /api/alias/assign
 * Назначает псевдоним устройству
 * Body: { deviceId, aliasName }
 */
router.post('/assign', (req, res) => {
  const { deviceId, aliasName } = req.body;

  if (!deviceId || !aliasName) {
    return res.status(400).json({
      success: false,
      message: 'Необходимы deviceId и aliasName',
    });
  }

  const result = assignAlias(deviceId, aliasName);
  if (result.success) {
    log('info', 'Alias assigned', { deviceId, alias: aliasName });
    res.json({ success: true, message: result.message });
  } else {
    res.status(400).json({ success: false, message: result.message });
  }
});

/**
 * POST /api/alias/remove
 * Удаляет псевдоним устройства
 * Body: { deviceId }
 */
router.post('/remove', (req, res) => {
  const { deviceId } = req.body;

  if (!deviceId) {
    return res.status(400).json({
      success: false,
      message: 'Необходим deviceId',
    });
  }

  const result = removeAlias(deviceId);
  if (result.success) {
    log('info', 'Alias removed', { deviceId });
    res.json({ success: true, message: result.message });
  } else {
    res.status(400).json({ success: false, message: result.message });
  }
});

/**
 * POST /api/alias/manual
 * Ручное назначение псевдонима (валидация на бэкенде)
 * Body: { deviceId, aliasName } — aliasName может быть 'auto'
 */
router.post('/manual', (req, res) => {
  const { deviceId, aliasName } = req.body;

  if (!deviceId || !aliasName) {
    return res.status(400).json({
      success: false,
      message: 'Необходимы deviceId и aliasName',
    });
  }

  // Специальное значение 'auto' (без учёта регистра) — автогенерация имени
  const isAuto = String(aliasName).trim().toLowerCase() === 'auto';
  const validated = isAuto ? 'auto' : sanitizeAlias(aliasName);

  if (!validated) {
    return res.status(400).json({
      success: false,
      message: 'Недопустимое имя: только латиница, цифры, подчёркивание (3-32 символа)',
    });
  }

  const result = assignAlias(deviceId, validated);
  if (result.success) {
    log('info', 'Manual alias assigned', { deviceId, alias: validated });
    res.json({ success: true, message: result.message, alias: validated });
  } else {
    res.status(400).json({ success: false, message: result.message });
  }
});

/**
 * GET /api/alias/list
 * Возвращает список всех назначенных псевдонимов (udev-правила и SANE-алиасы)
 */
router.get('/list', (req, res) => {
  try {
    const rules = getUdevRules();
    const scannerAliases = getScannerAliases();
    res.json({ success: true, rules, scannerAliases });
  } catch (err) {
    log('error', 'Failed to list aliases', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
