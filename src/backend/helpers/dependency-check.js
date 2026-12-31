/**
 * dependency-check.js — Проверка зависимостей
 *
 * Проверяет наличие и работоспособность необходимых пакетов:
 * sane-backends, cups, udev, rsync, tar и других.
 */

import { execSync } from 'child_process';

/**
 * @typedef {Object} DependencyStatus
 * @property {string} name — Имя зависимости
 * @property {boolean} installed — Установлена
 * @property {string} [version] — Версия
 * @property {string} [message] — Сообщение о статусе
 * @property {boolean} critical — Критическая ли зависимость
 */

/**
 * @typedef {Object} DependencyReport
 * @property {DependencyStatus[]} dependencies — Список проверенных зависимостей
 * @property {boolean} allInstalled — Все ли зависимости установлены
 * @property {number} missing — Количество отсутствующих
 * @property {boolean} rootRequired — Требуются ли права root
 */

/**
 * Проверяет наличие пакета
 * @param {string} name — Имя пакета
 * @returns {{ installed: boolean, version?: string }}
 */
function checkPackage(name) {
  try {
    // Пробуем через dpkg (DEB)
    const output = execSync(`dpkg -s ${name} 2>/dev/null`, { encoding: 'utf-8' });
    const versionMatch = output.match(/Version:\s+(.+)/);
    return {
      installed: true,
      version: versionMatch ? versionMatch[1] : 'unknown',
    };
  } catch {
    // Пробуем через rpm (RPM)
    try {
      const rpmOutput = execSync(`rpm -q ${name} 2>/dev/null`, { encoding: 'utf-8' });
      return {
        installed: true,
        version: rpmOutput.trim(),
      };
    } catch {
      return { installed: false };
    }
  }
}

/**
 * Проверяет наличие команды в PATH
 * @param {string} command — Имя команды
 * @returns {boolean}
 */
function commandExists(command) {
  try {
    execSync(`command -v ${command} 2>/dev/null`, { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Проверяет, есть ли права root
 * @returns {boolean}
 */
function isRoot() {
  try {
    const uid = execSync('id -u', { encoding: 'utf-8' }).trim();
    return uid === '0';
  } catch {
    return false;
  }
}

/**
 * Получает полный отчёт о зависимостях
 * @returns {DependencyReport}
 */
export function checkDependencies() {
  const dependencies = [];

  // Обязательные зависимости
  const required = [
    { name: 'libsane1', critical: true, alternative: 'sane-backends' },
    { name: 'udev', critical: true },
    { name: 'libusb-1.0-0', critical: true },
  ];

  // Для принтеров (опционально)
  const printerDeps = [
    { name: 'cups', critical: false },
    { name: 'lpstat', isCommand: true, critical: false },
  ];

  // Критичные утилиты
  const utils = [
    { name: 'lsusb', isCommand: true, critical: true },
    { name: 'scanimage', isCommand: true, critical: true },
    { name: 'udevadm', isCommand: true, critical: true },
  ];

  // Проверяем пакеты
  for (const dep of required) {
    const result = checkPackage(dep.name);
    let installed = result.installed;
    let version = result.version;

    // Если не найден основной, пробуем альтернативу
    if (!installed && dep.alternative) {
      const altResult = checkPackage(dep.alternative);
      if (altResult.installed) {
        installed = true;
        version = altResult.version;
      }
    }

    dependencies.push({
      name: dep.name,
      installed,
      version,
      critical: dep.critical,
      message: installed ? 'OK' : (dep.critical ? 'Критическая зависимость' : 'Рекомендуется'),
    });
  }

  for (const dep of printerDeps) {
    let installed = false;
    let version = undefined;

    if (dep.isCommand) {
      installed = commandExists(dep.name);
    } else {
      const result = checkPackage(dep.name);
      installed = result.installed;
      version = result.version;
    }

    dependencies.push({
      name: dep.name,
      installed,
      version,
      critical: dep.critical,
      message: installed ? 'OK' : 'Для работы с принтерами',
    });
  }

  // Проверяем утилиты
  for (const dep of utils) {
    const exists = commandExists(dep.name);
    dependencies.push({
      name: dep.name,
      installed: exists,
      critical: dep.critical,
      message: exists ? 'OK' : (dep.critical ? 'Критическая утилита' : 'Дополнительная'),
    });
  }

  const allInstalled = dependencies.every(d => d.installed);
  const missing = dependencies.filter(d => !d.installed).length;

  return {
    dependencies,
    allInstalled,
    missing,
    rootRequired: !isRoot(),
  };
}

/**
 * Проверяет права root
 * @returns {{ required: boolean, granted: boolean, message: string }}
 */
export function checkRootAccess() {
  const granted = isRoot();
  return {
    required: true,
    granted,
    message: granted ? 'Права root получены' : 'Требуется root (sudo)',
  };
}
