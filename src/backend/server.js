/**
 * server.js — Основной сервер DeviceAlias-Fix
 *
 * Express-сервер с REST API для управления псевдонимами USB-устройств.
 * Работает локально на 127.0.0.1:18080
 */

import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { join } from 'path';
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
import { log, info, warn, error } from './utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = join(__filename, '..');

const pkg = JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8'));
const APP_VERSION = pkg.version;

const app = express();
// Читаем из переменных окружения (которые передал systemd), 
// либо используем значения по умолчанию, если файл конфига отсутствует или пуст.
const PORT = process.env.PORT || 18080;
const HOST = process.env.HOST || '127.0.0.1';
const LOG_LEVEL = process.env.LOG_LEVEL || 'info';
// const PORT = 18080;
// const HOST = '127.0.0.1';

// Middleware
app.use(cors());
app.use(express.json());

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 минут
  max: 100, // максимум 100 запросов
  message: { success: false, message: 'Слишком много запросов' },
});
app.use('/api/', limiter);

// Статика (фронтенд после сборки)
const frontendDist = join(__dirname, '..', '..', 'frontend', 'dist');
if (existsSync(frontendDist)) {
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
  if (existsSync(join(frontendDist, 'index.html'))) {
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
