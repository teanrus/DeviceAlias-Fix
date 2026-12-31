/**
 * server.js — Основной сервер DeviceAlias-Fix
 *
 * Express-сервер с REST API для управления псевдонимами USB-устройств.
 * Работает локально на 127.0.0.1:18080
 */

import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { mkdirSync, existsSync, readFileSync } from 'fs';

// Роуты
import devicesRouter from './routes/devices.js';
import aliasRouter from './routes/alias.js';
import profileRouter from './routes/profile.js';
import diagnoseRouter from './routes/diagnose.js';
import logsRouter from './routes/logs.js';

// Утилиты
import { detectDistro } from './utils/distro.js';
import { info, error } from './utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const pkg = JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8'));
const APP_VERSION = pkg.version;

const app = express();
// Читаем из переменных окружения (которые передал systemd),
// либо используем значения по умолчанию.
const PORT = process.env.PORT || 18080;
const HOST = process.env.HOST || '127.0.0.1';
const LOG_LEVEL = process.env.LOG_LEVEL || 'info';
void LOG_LEVEL;

// Middleware
// CORS: разрешаем только локальные origin'ы (для dev-режима Vite).
// Публичный доступ с любых сайтов к локальному root-API запрещён.
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true); // same-origin / curl
    const allowed = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
    return callback(null, allowed);
  },
}));
app.use(express.json({ limit: '100kb' }));

// Rate limiting: применяем только к изменяющим запросам,
// чтобы опрос устройств/логов не упирался в лимит
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 минут
  max: 200, // максимум 200 изменяющих запросов
  skip: (req) => req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS',
  message: { success: false, message: 'Слишком много запросов' },
});
app.use('/api/', limiter);

// Статика (фронтенд после сборки):
// в пакете — <root>/frontend/dist, при запуске из исходников — <root>/dist/frontend
const frontendCandidates = [
  join(__dirname, '..', '..', 'frontend', 'dist'),
  join(__dirname, '..', '..', 'dist', 'frontend'),
];
const frontendDist = frontendCandidates.find(p => existsSync(join(p, 'index.html')));
if (frontendDist) {
  app.use(express.static(frontendDist));
}

// API роуты
app.use('/api/devices', devicesRouter);
app.use('/api/alias', aliasRouter);
app.use('/api/profiles', profileRouter);
app.use('/api/diagnose', diagnoseRouter);
app.use('/api/logs', logsRouter);

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: APP_VERSION,
  });
});

// Корневой маршрут (редирект на фронтенд)
app.get('/', (req, res) => {
  if (frontendDist && existsSync(join(frontendDist, 'index.html'))) {
    res.sendFile(join(frontendDist, 'index.html'));
  } else {
    res.json({
      success: true,
      message: 'DeviceAlias-Fix API',
      version: APP_VERSION,
      endpoints: {
        devices: '/api/devices',
        alias: '/api/alias',
        profiles: '/api/profiles',
        diagnose: '/api/diagnose',
        logs: '/api/logs',
      },
    });
  }
});

// Обработка ошибок
app.use((err, req, res, _next) => {
  error('Unhandled error', { error: err.message, stack: err.stack });
  res.status(500).json({
    success: false,
    message: 'Внутренняя ошибка сервера',
  });
});

// Запуск сервера
async function start() {
  const distro = detectDistro();

  info('='.repeat(50));
  info(`DeviceAlias-Fix v${APP_VERSION}`);
  info('='.repeat(50));
  info(`Distro: ${distro.name} ${distro.version || ''}`);
  info(`Package type: ${distro.packageType}`);
  info(`Listening on http://${HOST}:${PORT}`);
  info('='.repeat(50));

  // Создаём директорию логов
  try {
    const LOG_DIR = '/var/log/devicealias-fix';
    if (!existsSync(LOG_DIR)) {
      mkdirSync(LOG_DIR, { recursive: true, mode: 0o755 });
    }
  } catch {
    // Ignore
  }

  app.listen(PORT, HOST, () => {
    info(`Server started: http://${HOST}:${PORT}`);
  });
}

start().catch(err => {
  error('Failed to start server', { error: err.message });
  process.exit(1);
});

export default app;
