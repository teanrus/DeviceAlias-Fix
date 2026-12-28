/**
 * distro.js — Определение дистрибутива Linux
 *
 * Определяет тип дистрибутива (DEB/RPM), имя и версию.
 * Используется для выбора правильного пакетного менеджера и путей.
 */

const { execSync } = await import('child_process');

/**
 * @typedef {'unknown' | 'astra' | 'redos' | 'rosa' | 'debian' | 'ubuntu' | 'other-rpm' | 'other-deb'} DistroType
 */

/**
 * @typedef {Object} DistroInfo
 * @property {DistroType} type — Тип дистрибутива
 * @property {string} name — Имя дистрибутива
 * @property {string} [version] — Версия дистрибутива
 * @property {'deb' | 'rpm' | 'unknown'} packageType — Тип пакетов
 * @property {string} [codename] — Кодовое имя (для DEB)
 */

/**
 * Определяет информацию о дистрибутиве
 * @returns {DistroInfo}
 */
export function detectDistro() {
  try {
    // Проверяем /etc/os-release (стандартный способ)
    const osRelease = execSync('cat /etc/os-release 2>/dev/null', { encoding: 'utf-8' }) || '';
    const lines = osRelease.split('\n');

    /** @type {Record<string, string>} */
    const info = {};
    for (const line of lines) {
      const [key, ...rest] = line.split('=');
      if (key && rest.length) {
        info[key.trim()] = rest.join('=').trim().replace(/"/g, '');
      }
    }

    const id = (info.ID || '').toLowerCase();
    const idLike = (info.ID_LIKE || '').toLowerCase();
    const version = info.VERSION_ID || '';
    const versionCodename = info.VERSION_CODENAME || info.VERSION || '';
    const name = info.NAME || info.PRETTY_NAME || 'Unknown';

    let type = 'unknown';
    let packageType = 'unknown';

    if (id === 'astra' || idLike.includes('astra')) {
      type = 'astra';
      packageType = 'deb';
    } else if (id === 'redos' || idLike.includes('redos')) {
      type = 'redos';
      packageType = 'rpm';
    } else if (id === 'rosa' || idLike.includes('rosa')) {
      type = 'rosa';
      packageType = 'rpm';
    } else if (id === 'debian' || idLike.includes('debian')) {
      type = 'debian';
      packageType = 'deb';
    } else if (id === 'ubuntu' || idLike.includes('ubuntu')) {
      type = 'ubuntu';
      packageType = 'deb';
    } else if (id === 'centos' || id === 'rhel' || id === 'fedora' || id === 'rocky' || id === 'almalinux') {
      type = 'other-rpm';
      packageType = 'rpm';
    } else if (idLike.includes('debian')) {
      type = 'other-deb';
      packageType = 'deb';
    } else if (idLike.includes('rpm') || idLike.includes('fedora')) {
      type = 'other-rpm';
      packageType = 'rpm';
    }

    return {
      type,
      name,
      version,
      packageType,
      codename: versionCodename || undefined,
    };
  } catch {
    return {
      type: 'unknown',
      name: 'Unknown',
      version: '',
      packageType: 'unknown',
    };
  }
}

/**
 * Проверяет, поддерживает ли дистрибутив DEB-пакеты
 * @returns {boolean}
 */
export function isDebDistro() {
  return detectDistro().packageType === 'deb';
}

/**
 * Проверяет, поддерживает ли дистрибутив RPM-пакеты
 * @returns {boolean}
 */
export function isRpmDistro() {
  return detectDistro().packageType === 'rpm';
}

/**
 * Проверяет, является ли дистрибутив Astra Linux
 * @returns {boolean}
 */
export function isAstraLinux() {
  return detectDistro().type === 'astra';
}
