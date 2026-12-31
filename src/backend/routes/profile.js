/**
 * profile.js — Роутер для управления профилями устройств
 *
 * GET    /api/profiles          — список профилей
 * GET    /api/profiles/:id      — профиль по ID
 * POST   /api/profiles          — создать профиль
 * PUT    /api/profiles/:id      — обновить профиль
 * DELETE /api/profiles/:id      — удалить профиль
 * POST   /api/profiles/:id/apply — применить профиль
 */

import { Router } from 'express';
import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
} from 'fs';
import { join } from 'path';
import { assignAlias } from '../helpers/alias-manager.js';
import { log } from '../utils/logger.js';

const PROFILES_DIR = '/etc/devicealias-fix/profiles';
const PROFILES_FILE = join(PROFILES_DIR, 'profiles.json');

// Инициализируем файл профилей если нет
function ensureProfilesFile() {
  if (!existsSync(PROFILES_DIR)) {
    mkdirSync(PROFILES_DIR, { recursive: true, mode: 0o755 });
  }
  if (!existsSync(PROFILES_FILE)) {
    writeFileSync(PROFILES_FILE, '[]', 'utf-8');
  }
}

/**
 * Загружает профили
 * @returns {object[]}
 */
function loadProfiles() {
  ensureProfilesFile();
  try {
    const content = readFileSync(PROFILES_FILE, 'utf-8');
    return JSON.parse(content);
  } catch {
    return [];
  }
}

/**
 * Сохраняет профили
 * @param {object[]} profiles
 */
function saveProfiles(profiles) {
  ensureProfilesFile();
  writeFileSync(PROFILES_FILE, JSON.stringify(profiles, null, 2), 'utf-8');
}

const router = Router();

/**
 * GET /api/profiles
 */
router.get('/', (req, res) => {
  try {
    const profiles = loadProfiles();
    res.json({ success: true, profiles });
  } catch (err) {
    log('error', 'Failed to list profiles', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/profiles/:id
 */
router.get('/:id', (req, res) => {
  try {
    const profiles = loadProfiles();
    const profile = profiles.find(p => p.id === req.params.id);

    if (!profile) {
      return res.status(404).json({ success: false, message: 'Профиль не найден' });
    }

    res.json({ success: true, profile });
  } catch (err) {
    log('error', 'Failed to get profile', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * POST /api/profiles
 */
router.post('/', (req, res) => {
  try {
    const profiles = loadProfiles();
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const devices = Array.isArray(body.devices) ? body.devices : [];

    const now = new Date().toISOString();
    const newProfile = {
      name: typeof body.name === 'string' ? body.name : '',
      description: typeof body.description === 'string' ? body.description : '',
      devices,
      id: `profile_${Date.now()}`,
      createdAt: now,
      updatedAt: now,
    };

    profiles.push(newProfile);
    saveProfiles(profiles);

    log('info', 'Profile created', { id: newProfile.id });
    res.json({ success: true, profile: newProfile });
  } catch (err) {
    log('error', 'Failed to create profile', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * PUT /api/profiles/:id
 */
router.put('/:id', (req, res) => {
  try {
    const profiles = loadProfiles();
    const index = profiles.findIndex(p => p.id === req.params.id);

    if (index === -1) {
      return res.status(404).json({ success: false, message: 'Профиль не найден' });
    }

    const body = req.body && typeof req.body === 'object' ? { ...req.body } : {};
    delete body.id;
    delete body.createdAt;

    profiles[index] = {
      ...profiles[index],
      ...body,
      updatedAt: new Date().toISOString(),
    };

    saveProfiles(profiles);
    log('info', 'Profile updated', { id: req.params.id });
    res.json({ success: true, profile: profiles[index] });
  } catch (err) {
    log('error', 'Failed to update profile', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * DELETE /api/profiles/:id
 */
router.delete('/:id', (req, res) => {
  try {
    const profiles = loadProfiles();
    const filtered = profiles.filter(p => p.id !== req.params.id);

    if (filtered.length === profiles.length) {
      return res.status(404).json({ success: false, message: 'Профиль не найден' });
    }

    saveProfiles(filtered);
    log('info', 'Profile deleted', { id: req.params.id });
    res.json({ success: true });
  } catch (err) {
    log('error', 'Failed to delete profile', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * POST /api/profiles/:id/apply
 * Применяет профиль к устройствам
 */
router.post('/:id/apply', (req, res) => {
  try {
    const profiles = loadProfiles();
    const profile = profiles.find(p => p.id === req.params.id);

    if (!profile) {
      return res.status(404).json({ success: false, message: 'Профиль не найден' });
    }

    const results = [];
    for (const device of profile.devices || []) {
      const result = assignAlias(device.deviceId, device.aliasName || 'auto');
      results.push({ deviceId: device.deviceId, ...result });
    }

    res.json({ success: true, results });
  } catch (err) {
    log('error', 'Failed to apply profile', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
