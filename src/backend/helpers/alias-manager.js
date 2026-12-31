/**
 * alias-manager.js — Единый менеджер псевдонимов
 *
 * Абстракция поверх SANE (сканеры) и CUPS/udev (принтеры).
 * Определяет тип устройства и делегирует соответствующему драйверу.
 */

import {
  getScanners,
  getScannerAliases,
  createScannerAlias,
  removeScannerAlias as removeScannerAliasDriver,
  hasScannerAlias,
} from '../drivers/scanner.js';
import {
  getPrinters,
  createPrinterAlias,
  removePrinterAlias as removePrinterAliasDriver,
  hasPrinterAlias,
} from '../drivers/printer.js';
import {
  getUsbDevices,
  getUsbDeviceDetails,
  isUsbScanner,
  isUsbPrinter,
  getPrinterUsbIdentity,
} from '../drivers/usb.js';
import {
  getGenericDevices,
  findGenericAlias,
  createGenericAlias,
  removeGenericAlias,
} from '../drivers/generic.js';
import { getUdevRules, removeUdevRule, sanitizeAlias } from '../drivers/udev.js';
import { getPseudonymList, removePseudonymEntry } from './pseudonym-list.js';

const ALIAS_PREFIX = '10-da-';
const DEVICES_CACHE_TTL = 3000;
let devicesCache = null;
let devicesCacheTime = 0;

/**
 * Сбрасывает кэш списка устройств (после изменения псевдонимов)
 */
export function invalidateDevicesCache() {
  devicesCache = null;
  devicesCacheTime = 0;
}

/**
 * @typedef {'scanner' | 'printer' | 'storage' | 'serial' | 'usb'} DeviceType
 */

/**
 * @typedef {Object} Device
 * @property {string} id — Уникальный идентификатор
 * @property {DeviceType} type — Тип устройства
 * @property {string} name — Имя/описание устройства
 * @property {string} uri — URI устройства
 * @property {string} [devicePath] — Путь к устройству
 * @property {string} [alias] — Назначенный псевдоним
 * @property {string} [vid] — Vendor ID
 * @property {string} [pid] — Product ID
 * @property {boolean} hasAlias — Есть ли псевдоним
 */

// Транслитерация кириллицы для автогенерации имён
const TRANSLIT = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

/**
 * Транслитерирует кириллицу в латиницу
 * @param {string} value
 * @returns {string}
 */
export function transliterate(value) {
  return String(value || '')
    .toLowerCase()
    .split('')
    .map(ch => (Object.prototype.hasOwnProperty.call(TRANSLIT, ch) ? TRANSLIT[ch] : ch))
    .join('');
}

/**
 * Извлекает ключ USB bus:device из пути SANE-устройства
 * @param {string} devicePath
 * @returns {string | null}
 */
function getUsbKeyFromSanePath(devicePath) {
  const match = String(devicePath || '').match(/libusb:(\d+):(\d+)/);
  if (!match) return null;
  return `${match[1].padStart(3, '0')}:${match[2].padStart(3, '0')}`;
}

/**
 * Формирует стабильный идентификатор устройства на основе
 * VID/PID/серийного номера (а если их нет — резервного признака)
 * @param {string} prefix
 * @param {{ vid?: string, pid?: string, serial?: string } | null} identity
 * @param {string} fallback
 * @returns {string}
 */
function buildStableId(prefix, identity, fallback) {
  const clean = (value) => String(value || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  if (identity && identity.vid && identity.pid) {
    const tail = identity.serial || fallback;
    return clean(`${prefix}_${identity.vid}_${identity.pid}_${tail}`);
  }
  return clean(`${prefix}_${fallback}`);
}

/**
 * Получает полный список всех устройств (сканеры, принтеры, USB)
 * @param {{ force?: boolean }} [options]
 * @returns {Device[]}
 */
export function getAllDevices(options = {}) {
  const force = Boolean(options && options.force);
  if (!force && devicesCache && (Date.now() - devicesCacheTime) < DEVICES_CACHE_TTL) {
    return devicesCache;
  }

  const devices = [];
  let idCounter = 1;
  const usedIds = new Set();

  const seenUsbKeys = new Set();
  const seenPrinterIdentities = new Set();

  const pushDevice = (device) => {
    let id = device.id;
    if (usedIds.has(id)) {
      id = `${id}_${idCounter}`;
    }
    while (usedIds.has(id)) {
      id = `${id}_${idCounter++}`;
    }
    usedIds.add(id);
    devices.push({ ...device, id });
  };

  // Сканеры
  const scanners = getScanners({ force });
  for (const scanner of scanners) {
    const usbKey = getUsbKeyFromSanePath(scanner.devicePath);
    if (usbKey) seenUsbKeys.add(usbKey);

    const identity = scanner.vid && scanner.pid
      ? { vid: scanner.vid, pid: scanner.pid, serial: scanner.serial }
      : null;

    pushDevice({
      id: buildStableId('scanner', identity, scanner.devicePath || scanner.uri),
      type: 'scanner',
      name: scanner.name,
      uri: scanner.uri,
      devicePath: scanner.devicePath,
      alias: scanner.alias,
      vid: scanner.vid,
      pid: scanner.pid,
      serial: scanner.serial,
      hasAlias: !!scanner.alias,
    });
  }

  // Принтеры
  const printers = getPrinters();
  for (const printer of printers) {
    const identity = printer.usbIdentity || (printer.uri ? getPrinterUsbIdentity(printer.uri) : null);
    if (identity) {
      seenPrinterIdentities.add(
        `${identity.vid}:${identity.pid}:${identity.serial || ''}`
      );
      seenPrinterIdentities.add(`${identity.vid}:${identity.pid}:`);
    }

    pushDevice({
      id: buildStableId('printer', identity, printer.name || printer.devicePath || printer.uri),
      type: 'printer',
      name: printer.description || printer.name,
      uri: printer.uri,
      devicePath: printer.devicePath,
      alias: printer.alias,
      vid: printer.vid || identity?.vid,
      pid: printer.pid || identity?.pid,
      serial: identity?.serial,
      hasAlias: !!printer.alias,
    });
  }

  // Прочие USB-устройства: накопители, UART-адаптеры и прочие устройства
  const genericDevices = getGenericDevices();
  for (const g of genericDevices) {
    if (g.usbKey && seenUsbKeys.has(g.usbKey)) continue;

    const identity = g.vid && g.pid
      ? { vid: g.vid, pid: g.pid, serial: g.serial }
      : null;

    if (identity) {
      const serialKey = `${identity.vid}:${identity.pid}:${identity.serial || ''}`;
      const broadKey = `${identity.vid}:${identity.pid}:`;
      if (seenPrinterIdentities.has(serialKey) || seenPrinterIdentities.has(broadKey)) {
        continue;
      }
    }

    if (g.usbKey) seenUsbKeys.add(g.usbKey);

    const alias = findGenericAlias(g);
    pushDevice({
      id: buildStableId(g.type, identity, g.devicePath || g.name),
      type: g.type,
      name: g.name,
      uri: g.uri || g.devicePath,
      devicePath: g.devicePath,
      alias,
      vid: g.vid,
      pid: g.pid,
      serial: g.serial,
      hasAlias: !!alias,
    });
  }

  // USB-устройства, которые не представлены в SANE/CUPS
  const usbDevices = getUsbDevices();
  for (const usb of usbDevices) {
    // Корневые USB-хабы не являются целевыми устройствами
    if (String(usb.vid).toLowerCase() === '1d6b' && /root hub/i.test(usb.model || '')) continue;

    const usbKey = `${String(usb.bus).padStart(3, '0')}:${String(usb.device).padStart(3, '0')}`;
    if (seenUsbKeys.has(usbKey)) continue;

    const details = getUsbDeviceDetails(usb.bus, usb.device);
    const isScanner = isUsbScanner(usb, details);
    const isPrinter = isUsbPrinter(usb, details);

    if (!isScanner && !isPrinter) continue;
    // Неоднозначное устройство (подходит и под сканер, и под принтер)
    // не назначаем автоматически — оно должно определяться через SANE/CUPS
    if (isScanner && isPrinter) continue;

    if (isPrinter) {
      const serialKey = `${usb.vid}:${usb.pid}:${details?.serial || ''}`;
      const broadKey = `${usb.vid}:${usb.pid}:`;
      if (seenPrinterIdentities.has(serialKey) || seenPrinterIdentities.has(broadKey)) {
        continue;
      }
      seenPrinterIdentities.add(serialKey);
    }

    const type = isScanner ? 'scanner' : 'printer';
    pushDevice({
      id: buildStableId(type, { vid: usb.vid, pid: usb.pid, serial: details?.serial }, `${usbKey}`),
      type,
      name: usb.manufacturer ? `${usb.manufacturer} ${usb.product || ''}`.trim() : usb.product || `${usb.vid}:${usb.pid}`,
      uri: usb.device,
      devicePath: usb.device,
      vid: usb.vid,
      pid: usb.pid,
      serial: details?.serial,
      alias: undefined,
      hasAlias: false,
    });
  }

  devicesCache = devices;
  devicesCacheTime = Date.now();
  return devices;
}

/**
 * Проверяет, занято ли имя псевдонима
 * @param {string} aliasName
 * @param {string} [excludeAlias] — имя, которое не считается занятым (при переименовании)
 * @returns {boolean}
 */
function isAliasTaken(aliasName, excludeAlias = null) {
  if (excludeAlias && aliasName === excludeAlias) return false;
  if (hasScannerAlias(aliasName) || hasPrinterAlias(aliasName)) return true;
  return getUdevRules().some(rule => rule.name === `10-da-${aliasName}`);
}

/**
 * Назначает псевдоним устройству
 * @param {string} deviceId — ID устройства
 * @param {string} aliasName — Имя псевдонима (или 'auto')
 * @returns {{ success: boolean, message: string }}
 */
export function assignAlias(deviceId, aliasName) {
  const device = findDeviceById(deviceId);
  if (!device) {
    return { success: false, message: 'Устройство не найдено' };
  }

  if (device.hasAlias) {
    return { success: false, message: `Устройство уже имеет псевдоним: ${device.alias}` };
  }

  const requested = String(aliasName ?? '').trim();
  if (requested.toLowerCase() === 'auto') {
    const result = autoAssignAlias(device);
    if (result.success) invalidateDevicesCache();
    return result;
  }

  const normalized = requested.toUpperCase();
  if (!/^[A-Z0-9_]{3,32}$/.test(normalized)) {
    return { success: false, message: 'Недопустимое имя: только латиница, цифры, подчёркивание (3-32 символа)' };
  }

  if (isAliasTaken(normalized)) {
    return { success: false, message: `Псевдоним "${normalized}" уже используется` };
  }

  const result = createAliasForDevice(device, normalized);
  if (result.success) invalidateDevicesCache();
  return result;
}

/**
 * Создаёт псевдоним для устройства через соответствующий драйвер
 * @param {Device} device
 * @param {string} aliasName
 * @returns {{ success: boolean, message: string }}
 */
function createAliasForDevice(device, aliasName) {
  switch (device.type) {
    case 'scanner':
      return createScannerAlias(device.uri, aliasName);
    case 'printer':
      return createPrinterAlias(device.uri || device.devicePath, aliasName);
    case 'storage':
    case 'serial':
    case 'usb':
      return createGenericAlias(device, aliasName);
    default:
      return { success: false, message: 'Неизвестный тип устройства' };
  }
}

/**
 * Удаляет псевдоним устройства через соответствующий драйвер
 * @param {Device} device
 * @param {string} aliasName
 * @returns {{ success: boolean, message: string }}
 */
function removeAliasForDevice(device, aliasName) {
  switch (device.type) {
    case 'scanner':
      return removeScannerAliasDriver(aliasName);
    case 'printer':
      return removePrinterAliasDriver(aliasName);
    case 'storage':
    case 'serial':
    case 'usb':
      return removeGenericAlias(aliasName);
    default:
      return { success: false, message: 'Неизвестный тип устройства' };
  }
}

/**
 * Формирует базовое имя псевдонима из названия устройства
 * @param {Device} device
 * @returns {string}
 */
function buildAutoAliasBase(device) {
  // Транслитерируем кириллицу, убираем спецсимволы, переводим в UPPER
  let autoAlias = transliterate(device.name)
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .toUpperCase();

  // Если имя слишком длинное, обрезаем
  if (autoAlias.length > 32) {
    autoAlias = autoAlias.slice(0, 32).replace(/_+$/g, '');
  }

  // Если имя слишком короткое или пустое — используем VID/PID или тип
  if (autoAlias.length < 3) {
    const suffix = device.vid && device.pid
      ? `${device.vid}_${device.pid}`
      : device.type.toUpperCase();
    autoAlias = `DEV_${suffix}`;
  }

  if (autoAlias.length > 32) {
    autoAlias = autoAlias.slice(0, 32);
  }

  return autoAlias;
}

/**
 * Подбирает свободное автоматическое имя псевдонима
 * @param {Device} device
 * @param {string} [excludeAlias] — текущее имя при переименовании
 * @returns {string}
 */
function buildAutoAliasName(device, excludeAlias = null) {
  const base = buildAutoAliasBase(device);
  let candidate = makeUniqueAlias(base, excludeAlias);
  if (excludeAlias && candidate === excludeAlias) {
    candidate = makeUniqueAlias(base, null);
  }
  return candidate;
}

/**
 * Автоматически назначает псевдоним на основе имени устройства
 * @param {Device} device
 * @returns {{ success: boolean, message: string }}
 */
function autoAssignAlias(device) {
  const uniqueAlias = buildAutoAliasName(device);
  return assignAlias(device.id, uniqueAlias);
}

/**
 * Подбирает свободное имя псевдонима, добавляя числовой суффикс
 * @param {string} base
 * @param {string} [excludeAlias] — имя, которое не считается занятым
 * @returns {string}
 */
function makeUniqueAlias(base, excludeAlias = null) {
  if (!isAliasTaken(base, excludeAlias)) return base;

  for (let i = 2; i < 1000; i++) {
    const suffix = `_${i}`;
    const candidate = base.slice(0, 32 - suffix.length) + suffix;
    if (!isAliasTaken(candidate, excludeAlias)) return candidate;
  }

  return base.slice(0, 28) + '_X';
}

/**
 * Удаляет псевдоним устройства
 * @param {string} deviceId
 * @returns {{ success: boolean, message: string }}
 */
export function removeAlias(deviceId) {
  const device = findDeviceById(deviceId);
  if (!device) {
    return { success: false, message: 'Устройство не найдено' };
  }

  if (!device.hasAlias) {
    return { success: false, message: 'У устройства нет псевдонима' };
  }

  const result = removeAliasForDevice(device, device.alias);
  if (result.success) invalidateDevicesCache();
  return result;
}

/**
 * Меняет псевдоним устройства на новый (переименование)
 * @param {string} deviceId
 * @param {string} aliasName — новое имя или 'auto'
 * @returns {{ success: boolean, message: string, alias?: string }}
 */
export function renameAlias(deviceId, aliasName) {
  const device = findDeviceById(deviceId);
  if (!device) {
    return { success: false, message: 'Устройство не найдено' };
  }

  if (!device.hasAlias) {
    return assignAlias(deviceId, aliasName);
  }

  const oldAlias = device.alias;
  const requested = String(aliasName ?? '').trim();
  let target;

  if (requested.toLowerCase() === 'auto') {
    target = buildAutoAliasName(device, oldAlias);
  } else {
    target = requested.toUpperCase();
    if (!/^[A-Z0-9_]{3,32}$/.test(target)) {
      return { success: false, message: 'Недопустимое имя: только латиница, цифры, подчёркивание (3-32 символа)' };
    }
  }

  if (target === oldAlias) {
    return { success: false, message: `Псевдоним уже называется ${oldAlias}` };
  }

  if (isAliasTaken(target, oldAlias)) {
    return { success: false, message: `Псевдоним "${target}" уже используется` };
  }

  // Сначала создаём новый псевдоним, затем удаляем старый
  const createResult = createAliasForDevice(device, target);
  if (!createResult.success) {
    return { success: false, message: createResult.message || 'Не удалось создать новый псевдоним' };
  }

  const removeResult = removeAliasForDevice(device, oldAlias);
  if (!removeResult.success) {
    // Откат: удаляем только что созданный псевдоним
    removeAliasForDevice(device, target);
    return { success: false, message: `Не удалось удалить старый псевдоним: ${removeResult.message}` };
  }

  invalidateDevicesCache();
  return { success: true, message: `Псевдоним изменён: ${oldAlias} → ${target}`, alias: target };
}

/**
 * Ищет устройство по ID
 * @param {string} deviceId
 * @returns {Device | null}
 */
function findDeviceById(deviceId) {
  const devices = getAllDevices();
  return devices.find(d => d.id === deviceId) || null;
}

/**
 * Извлекает VID/PID/serial из содержимого udev-правила
 * @param {string} content
 * @returns {{ vid?: string, pid?: string, serial?: string }}
 */
function parseRuleIdentity(content) {
  const vidMatch = content.match(/ATTRS?\{idVendor\}=="([0-9a-fA-F]{4})"/i);
  const pidMatch = content.match(/ATTRS?\{idProduct\}=="([0-9a-fA-F]{4})"/i);
  const serialMatch = content.match(/ATTRS?\{serial\}=="((?:\\.|[^"])*)"/i);

  return {
    vid: vidMatch ? vidMatch[1].toLowerCase() : undefined,
    pid: pidMatch ? pidMatch[1].toLowerCase() : undefined,
    serial: serialMatch ? serialMatch[1].replace(/\\(.)/g, '$1') : undefined,
  };
}

/**
 * Извлекает URI сканера из содержимого SANE-алиаса
 * @param {string} content
 * @returns {string | undefined}
 */
function parseScannerAliasUri(content) {
  const lines = String(content || '').split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) return undefined;

  // Формат: "<rule-name> <uri>" и/или "alias <name> <uri>"
  const aliasLine = lines.find(l => /^alias\s+/.test(l));
  if (aliasLine) {
    const parts = aliasLine.split(/\s+/);
    if (parts.length >= 3) return parts.slice(2).join(' ');
  }
  const parts = lines[0].split(/\s+/);
  if (parts.length >= 2) return parts.slice(1).join(' ');
  return undefined;
}

/**
 * Находит устаревшие (недействительные) псевдонимы:
 * правила/алиасы, для которых устройство не обнаружено,
 * и записи списка без соответствующего файла алиаса.
 * @returns {{ kind: string, alias: string, name: string, type: string, reason: string, uri?: string }[]}
 */
export function getStaleAliases() {
  const devices = getAllDevices();
  const rules = getUdevRules();
  const scannerAliases = getScannerAliases();
  const pseudonymEntries = getPseudonymList();

  // URI сканеров, которые SANE реально видит сейчас
  const currentScannerUris = new Set(
    devices
      .filter(d => d.type === 'scanner' && typeof d.uri === 'string' && d.uri.includes(':'))
      .map(d => d.uri)
  );

  const stale = [];

  // udev-правила, не соответствующие ни одному обнаруженному устройству
  for (const rule of rules) {
    const alias = rule.name.startsWith(ALIAS_PREFIX)
      ? rule.name.slice(ALIAS_PREFIX.length)
      : rule.name;
    const typeMatch = rule.content.match(/#\s*Type:\s*(\w+)/i);
    const type = typeMatch
      ? typeMatch[1].toLowerCase()
      : (/printer\//.test(rule.content) ? 'printer' : 'generic');

    const identity = parseRuleIdentity(rule.content);
    if (!identity.vid || !identity.pid) {
      stale.push({
        kind: 'udev',
        alias,
        name: rule.name,
        type,
        reason: 'Правило не содержит корректных VID/PID',
      });
      continue;
    }

    const present = devices.some(d => {
      if (!d.vid || !d.pid) return false;
      if (String(d.vid).toLowerCase() !== identity.vid) return false;
      if (String(d.pid).toLowerCase() !== identity.pid) return false;
      // Если правило привязано к serial, а у устройства serial известен —
      // требуем совпадения; неизвестный serial не считаем поводом удалять
      if (identity.serial && d.serial && d.serial !== identity.serial) return false;
      return true;
    });

    if (!present) {
      stale.push({
        kind: 'udev',
        alias,
        name: rule.name,
        type,
        reason: 'Устройство не найдено',
      });
    }
  }

  // SANE-алиасы, URI которых не обнаружен
  for (const sa of scannerAliases) {
    const uri = parseScannerAliasUri(sa.content);
    if (!uri) {
      stale.push({
        kind: 'sane',
        alias: sa.alias,
        name: sa.name,
        type: 'scanner',
        reason: 'Не удалось определить URI алиаса',
      });
      continue;
    }
    if (!currentScannerUris.has(uri)) {
      stale.push({
        kind: 'sane',
        alias: sa.alias,
        name: sa.name,
        type: 'scanner',
        uri,
        reason: 'URI сканера не найден в SANE',
      });
    }
  }

  // Записи pseudonym-list без соответствующего файла правила/алиаса
  const scannerAliasNames = new Set(scannerAliases.map(a => a.name));
  const ruleNames = new Set(rules.map(r => r.name));
  for (const entry of pseudonymEntries) {
    if (!entry.ruleName.startsWith(ALIAS_PREFIX)) continue;
    if (scannerAliasNames.has(entry.ruleName) || ruleNames.has(entry.ruleName)) continue;
    stale.push({
      kind: 'pseudonym',
      alias: entry.ruleName.slice(ALIAS_PREFIX.length),
      name: entry.ruleName,
      type: 'scanner',
      reason: 'Файл псевдонима отсутствует',
    });
  }

  return stale;
}

/**
 * Удаляет одну запись устаревшего псевдонима
 * @param {{ kind: string, alias: string }} record
 * @returns {{ success: boolean, message: string }}
 */
function removeAliasRecord(record) {
  const alias = record?.alias;
  if (!alias || typeof alias !== 'string') {
    return { success: false, message: 'Некорректная запись псевдонима' };
  }
  const sanitized = sanitizeAlias(alias);
  if (!sanitized) {
    return { success: false, message: 'Недопустимое имя псевдонима' };
  }

  switch (record.kind) {
    case 'sane':
      return removeScannerAliasDriver(sanitized);
    case 'pseudonym': {
      const ok = removePseudonymEntry(`${ALIAS_PREFIX}${sanitized}`);
      return ok
        ? { success: true, message: 'Запись списка псевдонимов удалена' }
        : { success: false, message: 'Не удалось удалить запись списка псевдонимов' };
    }
    case 'udev': {
      const rule = getUdevRules().find(r => r.name === `${ALIAS_PREFIX}${sanitized}`);
      if (rule) {
        const typeMatch = rule.content.match(/#\s*Type:\s*(\w+)/i);
        const type = typeMatch ? typeMatch[1].toLowerCase() : '';
        if (type === 'scanner') {
          return removeScannerAliasDriver(sanitized);
        }
        if (type === 'printer') {
          return removePrinterAliasDriver(sanitized);
        }
        if (['storage', 'serial', 'usb', 'generic'].includes(type)) {
          return removeUdevRule(sanitized);
        }
        // Старые правила без строки Type
        if (/printer\//.test(rule.content)) {
          return removePrinterAliasDriver(sanitized);
        }
        if (/devicealias\//.test(rule.content)) {
          return removeScannerAliasDriver(sanitized);
        }
      }
      return removeUdevRule(sanitized);
    }
    default:
      return { success: false, message: 'Неизвестный тип записи псевдонима' };
  }
}

/**
 * Удаляет псевдоним по имени (в том числе для отсутствующего устройства)
 * @param {string} aliasName
 * @param {'udev' | 'sane' | 'pseudonym'} [kind]
 * @returns {{ success: boolean, message: string }}
 */
export function removeAliasByName(aliasName, kind) {
  const sanitized = sanitizeAlias(aliasName);
  if (!sanitized) {
    return { success: false, message: 'Недопустимое имя псевдонима' };
  }

  if (kind) {
    if (!['udev', 'sane', 'pseudonym'].includes(kind)) {
      return { success: false, message: 'Неизвестный тип записи псевдонима' };
    }
    const res = removeAliasRecord({ kind, alias: sanitized });
    if (res.success) invalidateDevicesCache();
    return res;
  }

  let removed = false;
  const scannerFile = hasScannerAlias(sanitized);
  const rule = getUdevRules().find(r => r.name === `${ALIAS_PREFIX}${sanitized}`);

  if (scannerFile) {
    const res = removeScannerAliasDriver(sanitized);
    if (res.success) removed = true;
  } else if (rule) {
    const typeMatch = rule.content.match(/#\s*Type:\s*(\w+)/i);
    const type = typeMatch ? typeMatch[1].toLowerCase() : '';
    let res;
    if (type === 'printer' || (!type && /printer\//.test(rule.content))) {
      res = removePrinterAliasDriver(sanitized);
    } else if (type === 'scanner' || (!type && /devicealias\//.test(rule.content))) {
      res = removeScannerAliasDriver(sanitized);
    } else {
      res = removeUdevRule(sanitized);
    }
    if (res.success) removed = true;
  }

  const pseudonymRuleName = `${ALIAS_PREFIX}${sanitized}`;
  if (getPseudonymList().some(e => e.ruleName === pseudonymRuleName)) {
    removePseudonymEntry(pseudonymRuleName);
    removed = true;
  }

  if (!removed) {
    return { success: false, message: 'Псевдоним не найден' };
  }
  invalidateDevicesCache();
  return { success: true, message: `Псевдоним "${sanitized}" удалён` };
}

/**
 * Удаляет все устаревшие псевдонимы
 * @returns {{ removed: object[], errors: object[], remaining: object[] }}
 */
export function cleanupStaleAliases() {
  const stale = getStaleAliases();
  const removed = [];
  const errors = [];

  for (const item of stale) {
    const res = removeAliasRecord(item);
    if (res.success) {
      removed.push(item);
    } else {
      errors.push({ ...item, message: res.message });
    }
  }

  if (removed.length > 0) invalidateDevicesCache();

  return {
    removed,
    errors,
    remaining: getStaleAliases(),
  };
}
