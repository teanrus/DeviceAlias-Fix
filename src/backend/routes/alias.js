/**
 * alias.js — Роутер для управления псевдонимами
 *
 * POST /api/alias/assign     — назначить псевдоним
 * POST /api/alias/remove     — удалить псевдоним устройства
 * POST /api/alias/manual     — ручной ввод псевдонима
 * POST /api/alias/delete     — удалить псевдоним по имени (в т.ч. устаревший)
 * GET  /api/alias/list       — список всех псевдонимов
 * GET  /api/alias/stale      — список устаревших/недействительных псевдонимов
 * POST /api/alias/cleanup    — удалить все устаревшие псевдонимы
 */

import { Router } from 'express';
import {
  assignAlias,
  renameAlias,
  removeAlias,
  removeAliasByName,
  getStaleAliases,
  cleanupStaleAliases,
} from '../helpers/alias-manager.js';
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
 * POST /api/alias/rename
 * Меняет псевдоним устройства на новый (переименование)
 * Body: { deviceId, aliasName } — aliasName может быть 'auto'
 */
router.post('/rename', (req, res) => {
  const { deviceId, aliasName } = req.body || {};

  if (!deviceId || !aliasName) {
    return res.status(400).json({
      success: false,
      message: 'Необходимы deviceId и aliasName',
    });
  }

  const isAuto = String(aliasName).trim().toLowerCase() === 'auto';
  const validated = isAuto ? 'auto' : sanitizeAlias(aliasName);

  if (!validated) {
    return res.status(400).json({
      success: false,
      message: 'Недопустимое имя: только латиница, цифры, подчёркивание (3-32 символа)',
    });
  }

  const result = renameAlias(deviceId, validated);
  if (result.success) {
    log('info', 'Alias renamed', { deviceId, alias: validated });
    res.json({ success: true, message: result.message, alias: result.alias });
  } else {
    res.status(400).json({ success: false, message: result.message });
  }
});

/**
 * POST /api/alias/delete
 * Удаляет псевдоним по имени (работает и для отсутствующего/устаревшего устройства)
 * Body: { alias, kind? } — kind: 'udev' | 'sane' | 'pseudonym'
 */
router.post('/delete', (req, res) => {
  const { alias, kind } = req.body || {};

  if (!alias) {
    return res.status(400).json({ success: false, message: 'Необходимо имя псевдонима (alias)' });
  }

  const result = removeAliasByName(alias, kind);
  if (result.success) {
    log('info', 'Alias deleted by name', { alias, kind });
    res.json({ success: true, message: result.message });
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

/**
 * GET /api/alias/stale
 * Возвращает список устаревших/недействительных псевдонимов
 */
router.get('/stale', (req, res) => {
  try {
    const stale = getStaleAliases();
    res.json({ success: true, stale });
  } catch (err) {
    log('error', 'Failed to list stale aliases', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * POST /api/alias/cleanup
 * Удаляет все устаревшие псевдонимы
 */
router.post('/cleanup', (req, res) => {
  try {
    const result = cleanupStaleAliases();
    log('info', 'Stale aliases cleanup', {
      removed: result.removed.length,
      errors: result.errors.length,
    });
    res.json({
      success: result.errors.length === 0,
      removed: result.removed,
      errors: result.errors,
      remaining: result.remaining,
    });
  } catch (err) {
    log('error', 'Failed to cleanup stale aliases', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
