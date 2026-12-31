/**
 * generic.js — Псевдонимы для прочих USB-устройств
 *
 * Поддерживает:
 *  - накопители (USB storage, блочные устройства);
 *  - последовательные адаптеры UART/RS-485 (ttyUSB/ttyACM);
 *  - прочие USB-устройства с уникальной идентификацией (raw USB).
 */

import { readdirSync, readFileSync, realpathSync, existsSync } from 'fs';
import { join } from 'path';
import { log, error, success } from '../utils/logger.js';
import { getUdevRules, createUdevRule, removeUdevRule, sanitizeAlias } from './udev.js';

const USB_SYSFS = '/sys/bus/usb/devices';
const BLOCK_SYSFS = '/sys/block';
const TTY_SYSFS = '/sys/class/tty';
const ALIAS_PREFIX = '10-da-';

/**
 * Читает атрибут sysfs
 * @param {string} dir
 * @param {string} name
 * @returns {string}
 */
function readAttr(dir, name) {
  try {
    return readFileSync(join(dir, name), 'utf-8').trim();
  } catch {
    return '';
  }
}

/**
 * Формирует ключ USB bus:device (3 цифры)
 * @param {string} busnum
 * @param {string} devnum
 * @returns {string | null}
 */
function makeUsbKey(busnum, devnum) {
  if (!busnum || !devnum) return null;
  const bus = parseInt(busnum, 10);
  const dev = parseInt(devnum, 10);
  if (Number.isNaN(bus) || Number.isNaN(dev)) return null;
  return `${String(bus).padStart(3, '0')}:${String(dev).padStart(3, '0')}`;
}

/**
 * Извлекает имя USB-устройства (например, `1-3`) из пути sysfs
 * @param {string} realPath
 * @returns {string | null}
 */
function extractUsbDirName(realPath) {
  const match = String(realPath || '').match(/\/usb\d+\/([^/]+)/);
  return match ? match[1] : null;
}

/**
 * Читает паспорт USB-устройства из sysfs по имени каталога
 * @param {string} usbDirName
 * @returns {object | null}
 */
function getUsbDeviceInfo(usbDirName) {
  if (!usbDirName) return null;
  const dir = join(USB_SYSFS, usbDirName);
  const vid = readAttr(dir, 'idVendor').toLowerCase();
  const pid = readAttr(dir, 'idProduct').toLowerCase();
  if (!/^[0-9a-f]{4}$/.test(vid) || !/^[0-9a-f]{4}$/.test(pid)) return null;

  const busnum = readAttr(dir, 'busnum');
  const devnum = readAttr(dir, 'devnum');

  return {
    usbDirName,
    vid,
    pid,
    serial: readAttr(dir, 'serial') || undefined,
    manufacturer: readAttr(dir, 'manufacturer') || undefined,
    product: readAttr(dir, 'product') || undefined,
    busnum,
    devnum,
    usbKey: makeUsbKey(busnum, devnum),
  };
}

/**
 * Формирует человекочитаемое имя устройства
 * @param {object} info
 * @param {string} fallback
 * @returns {string}
 */
function buildDeviceName(info, fallback) {
  const name = `${info.manufacturer || ''} ${info.product || ''}`.trim();
  return name || fallback || `USB ${info.vid}:${info.pid}`;
}

/**
 * Находит USB-накопители (блочные устройства с шиной USB)
 * @returns {object[]}
 */
export function getStorageDevices() {
  const devices = [];
  if (!existsSync(BLOCK_SYSFS)) return devices;

  let names = [];
  try {
    names = readdirSync(BLOCK_SYSFS).sort();
  } catch {
    return devices;
  }

  for (const name of names) {
    if (/^(loop|ram|zram|dm-|md)/.test(name)) continue;
    const sysPath = join(BLOCK_SYSFS, name);

    let realPath;
    try {
      realPath = realpathSync(sysPath);
    } catch {
      continue;
    }
    if (!/\/usb\d+\//.test(realPath)) continue;

    const usbDirName = extractUsbDirName(realPath);
    const info = getUsbDeviceInfo(usbDirName);
    if (!info) continue;

    const sizeSectors = parseInt(readAttr(sysPath, 'size'), 10);
    const sizeBytes = Number.isFinite(sizeSectors) ? sizeSectors * 512 : undefined;

    devices.push({
      type: 'storage',
      subsystem: 'block',
      usbDirName,
      usbKey: info.usbKey,
      devicePath: `/dev/${name}`,
      uri: `/dev/${name}`,
      blockName: name,
      name: buildDeviceName(info, `USB накопитель ${name}`),
      vid: info.vid,
      pid: info.pid,
      serial: info.serial,
      manufacturer: info.manufacturer,
      product: info.product,
      removable: readAttr(sysPath, 'removable') === '1',
      sizeBytes,
      parent: true,
      matchExtra: 'ENV{DEVTYPE}=="disk", ENV{ID_BUS}=="usb",',
    });
  }

  return devices;
}

/**
 * Находит последовательные USB-адаптеры (ttyUSB/ttyACM)
 * @returns {object[]}
 */
export function getSerialDevices() {
  const devices = [];
  if (!existsSync(TTY_SYSFS)) return devices;

  let names = [];
  try {
    names = readdirSync(TTY_SYSFS).sort();
  } catch {
    return devices;
  }

  for (const name of names) {
    if (!/^tty(USB|ACM)\d+$/.test(name)) continue;
    const sysPath = join(TTY_SYSFS, name);

    let realPath;
    try {
      realPath = realpathSync(sysPath);
    } catch {
      continue;
    }
    if (!/\/usb\d+\//.test(realPath)) continue;

    const usbDirName = extractUsbDirName(realPath);
    const info = getUsbDeviceInfo(usbDirName);
    if (!info) continue;

    devices.push({
      type: 'serial',
      subsystem: 'tty',
      usbDirName,
      usbKey: info.usbKey,
      devicePath: `/dev/${name}`,
      uri: `/dev/${name}`,
      ttyName: name,
      name: buildDeviceName(info, `USB UART ${name}`),
      vid: info.vid,
      pid: info.pid,
      serial: info.serial,
      manufacturer: info.manufacturer,
      product: info.product,
      parent: true,
      extraOptions: 'MODE="0660", GROUP="dialout"',
    });
  }

  return devices;
}

/**
 * Находит прочие USB-устройства (не сканеры/принтеры/накопители/UART/хабы/HID)
 * @param {Set<string>} excludedDirs — имена USB-устройств в sysfs, уже учтённые
 * @returns {object[]}
 */
export function getOtherUsbDevices(excludedDirs = new Set()) {
  const devices = [];
  if (!existsSync(USB_SYSFS)) return devices;

  let entries = [];
  try {
    entries = readdirSync(USB_SYSFS).sort();
  } catch {
    return devices;
  }

  for (const dirName of entries) {
    if (dirName.includes(':')) continue; // интерфейсы
    if (dirName.startsWith('usb')) continue; // корневые хабы
    if (excludedDirs.has(dirName)) continue;

    const info = getUsbDeviceInfo(dirName);
    if (!info) continue;

    const dir = join(USB_SYSFS, dirName);
    const deviceClass = parseInt(readAttr(dir, 'bDeviceClass'), 10) || 0;

    // Классы интерфейсов данного устройства
    const interfaceClasses = [];
    for (const entry of entries) {
      if (!entry.startsWith(`${dirName}:`)) continue;
      const cls = parseInt(readAttr(join(USB_SYSFS, entry), 'bInterfaceClass'), 10);
      if (!Number.isNaN(cls)) interfaceClasses.push(cls);
    }

    const classes = interfaceClasses.length > 0
      ? interfaceClasses
      : (deviceClass ? [deviceClass] : []);

    if (classes.length === 0) continue;

    // Исключаем служебные и уже поддержанные классы
    const excludedClasses = [0x09, 0x03, 0x08, 0x07, 0x0b, 0x02];
    if (classes.some(c => excludedClasses.includes(c))) continue;
    if (excludedClasses.includes(deviceClass)) continue;

    const bus = parseInt(info.busnum, 10);
    const dev = parseInt(info.devnum, 10);
    const nodePath = !Number.isNaN(bus) && !Number.isNaN(dev)
      ? `/dev/bus/usb/${String(bus).padStart(3, '0')}/${String(dev).padStart(3, '0')}`
      : `usb:${info.busnum}:${info.devnum}`;

    devices.push({
      type: 'usb',
      subsystem: 'usb',
      usbDirName: dirName,
      usbKey: info.usbKey,
      devicePath: nodePath,
      uri: nodePath,
      name: buildDeviceName(info, `USB-устройство ${info.vid}:${info.pid}`),
      vid: info.vid,
      pid: info.pid,
      serial: info.serial,
      manufacturer: info.manufacturer,
      product: info.product,
      interfaceClasses,
      parent: false,
    });
  }

  return devices;
}

/**
 * Получает все generic-устройства: накопители, UART, прочие USB
 * @returns {object[]}
 */
export function getGenericDevices() {
  const storage = getStorageDevices();
  const serial = getSerialDevices();

  const excludedDirs = new Set();
  for (const device of [...storage, ...serial]) {
    if (device.usbDirName) excludedDirs.add(device.usbDirName);
  }

  const other = getOtherUsbDevices(excludedDirs);
  const all = [...storage, ...serial, ...other];

  log('debug', `Found ${all.length} generic USB devices`, {
    storage: storage.length,
    serial: serial.length,
    other: other.length,
  });

  return all;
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
 * Ищет назначенный псевдоним для generic-устройства
 * @param {object} device
 * @returns {string | undefined}
 */
export function findGenericAlias(device) {
  try {
    const allowedTypes = device.type === 'usb' ? ['usb', 'generic'] : [device.type];
    const rules = getUdevRules();

    for (const rule of rules) {
      const typeMatch = rule.content.match(/#\s*Type:\s*(\w+)/i);
      const type = typeMatch ? typeMatch[1].toLowerCase() : '';
      if (!allowedTypes.includes(type)) continue;

      const identity = parseRuleIdentity(rule.content);
      if (!identity.vid || !identity.pid) continue;
      if (identity.vid !== device.vid || identity.pid !== device.pid) continue;
      if (identity.serial && device.serial && identity.serial !== device.serial) continue;

      return rule.name.startsWith(ALIAS_PREFIX)
        ? rule.name.slice(ALIAS_PREFIX.length)
        : rule.name;
    }
  } catch (err) {
    error('Failed to find generic alias', { error: err.message });
  }
  return undefined;
}

/**
 * Создаёт udev-правило для generic-устройства
 * @param {object} device
 * @param {string} aliasName
 * @returns {{ success: boolean, message: string }}
 */
export function createGenericAlias(device, aliasName) {
  const sanitized = sanitizeAlias(aliasName);
  if (!sanitized) {
    return { success: false, message: 'Недопустимое имя псевдонима' };
  }

  if (!device || !device.vid || !device.pid) {
    return { success: false, message: 'Не удалось определить VID/PID устройства' };
  }

  const params = {
    alias: sanitized,
    vid: device.vid,
    pid: device.pid,
    serial: device.serial,
    symlink: `devicealias/${sanitized}`,
    deviceType: device.type,
    subsystem: 'usb',
    parent: false,
  };

  if (device.type === 'storage') {
    params.subsystem = 'block';
    params.parent = true;
    params.matchExtra = device.matchExtra || 'ENV{DEVTYPE}=="disk", ENV{ID_BUS}=="usb",';
  } else if (device.type === 'serial') {
    params.subsystem = 'tty';
    params.parent = true;
    params.extraOptions = device.extraOptions || 'MODE="0660", GROUP="dialout"';
  }

  const result = createUdevRule(params);
  if (!result.success) {
    return result;
  }

  success(`Generic alias created: ${sanitized}`, {
    deviceType: device.type,
    devicePath: device.devicePath,
  });
  return { success: true, message: `Псевдоним "${sanitized}" создан` };
}

/**
 * Удаляет udev-правило generic-устройства
 * @param {string} aliasName
 * @returns {{ success: boolean, message: string }}
 */
export function removeGenericAlias(aliasName) {
  const sanitized = sanitizeAlias(aliasName);
  if (!sanitized) {
    return { success: false, message: 'Недопустимое имя псевдонима' };
  }

  const result = removeUdevRule(sanitized);
  if (result.success) {
    success(`Generic alias removed: ${sanitized}`);
    return { success: true, message: `Псевдоним "${sanitized}" удалён` };
  }
  return result;
}
