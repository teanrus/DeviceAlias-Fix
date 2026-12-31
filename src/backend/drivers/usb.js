/**
 * usb.js — Обнаружение USB-устройств
 *
 * Парсит вывод lsusb для получения списка USB-устройств
 * с VID, PID, скоростью и опциональным описанием.
 */

import { execSync } from 'child_process';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { log, error } from '../utils/logger.js';

const USB_SYSFS = '/sys/bus/usb/devices';

// Известные VID сканеров (4 hex-символа, нижний регистр)
const SCANNER_VIDS = ['04a9', '04c5', '03f0', '0b38', '067e', '056a', '048d'];
// Известные VID принтеров (4 hex-символа, нижний регистр)
const PRINTER_VIDS = ['04a9', '04c5', '03f0', '0b38', '067e', '04b8', '04f2', '0e56'];

/**
 * @typedef {Object} UsbDevice
 * @property {string} bus — Номер шины USB
 * @property {string} device — Номер устройства
 * @property {string} vid — Vendor ID (hex)
 * @property {string} pid — Product ID (hex)
 * @property {string} [manufacturer] — Производитель
 * @property {string} [product] — Наименование продукта
 * @property {string} [speed] — Скорость подключения
 * @property {string} [model] — Полное описание
 */

/**
 * Парсит одну строку lsusb
 * @param {string} line
 * @returns {UsbDevice | null}
 */
function parseLsusbLine(line) {
  // Формат: Bus NN Device MMM: ID vvvv:pppp Manufacturer Product
  // Или:    Bus NN Device MMM: ID vvvv:pppp
  const match = line.match(
    /Bus\s+(\d+)\s+Device\s+(\d+):\s+ID\s+([0-9a-fA-F]{4}):([0-9a-fA-F]{4})(?:\s+(.+))?/
  );

  if (!match) return null;

  const [, bus, device, vid, pid, description] = match;
  let manufacturer = '';
  let product = '';

  if (description) {
    // Разделяем "Manufacturer Product"
    const parts = description.trim().split(/\s+/);
    if (parts.length >= 2) {
      manufacturer = parts.slice(0, -1).join(' ');
      product = parts[parts.length - 1];
    } else if (parts.length === 1) {
      product = parts[0];
    }
  }

  return {
    bus,
    device,
    vid: vid.toLowerCase(),
    pid: pid.toLowerCase(),
    manufacturer: manufacturer || undefined,
    product: product || undefined,
    model: description || `${vid}:${pid}`,
  };
}

/**
 * Получает список всех USB-устройств
 * @returns {UsbDevice[]}
 */
export function getUsbDevices() {
  try {
    const output = execSync('lsusb 2>/dev/null', { encoding: 'utf-8' });
    const lines = output.trim().split('\n').filter(Boolean);
    const devices = [];

    for (const line of lines) {
      const device = parseLsusbLine(line);
      if (device) devices.push(device);
    }

    log('debug', `Found ${devices.length} USB devices`, { count: devices.length });
    return devices;
  } catch (err) {
    error('Failed to list USB devices', { error: err.message });
    return [];
  }
}

/**
 * Получает подробную информацию об устройстве
 * @param {string} bus — Номер шины
 * @param {string} device — Номер устройства
 * @returns {object | null}
 */
export function getUsbDeviceDetails(bus, device) {
  try {
    const output = execSync(`lsusb -v -s ${bus}:${device} 2>/dev/null`, { encoding: 'utf-8' });
    return parseUsbVerbose(output);
  } catch {
    return null;
  }
}

/**
 * Парсит вывод lsusb -v
 * @param {string} output
 * @returns {object | null}
 */
function parseUsbVerbose(output) {
  if (!output || !output.trim()) return null;
  const result = {};

  // Извлекаем bDeviceClass, bDeviceSubClass, bDeviceProtocol
  const classMatch = output.match(/bDeviceClass\s+(\d+)/);
  const subClassMatch = output.match(/bDeviceSubClass\s+(\d+)/);
  const protocolMatch = output.match(/bDeviceProtocol\s+(\d+)/);

  if (classMatch) result.deviceClass = parseInt(classMatch[1], 10);
  if (subClassMatch) result.deviceSubClass = parseInt(subClassMatch[1], 10);
  if (protocolMatch) result.deviceProtocol = parseInt(protocolMatch[1], 10);

  // Извлекаем iProduct, iManufacturer, iSerial
  const productMatch = output.match(/iProduct\s+(\d+)\s+(.+)/);
  const manufacturerMatch = output.match(/iManufacturer\s+(\d+)\s+(.+)/);
  const serialMatch = output.match(/iSerial\s+(\d+)\s+(.+)/);

  if (productMatch) result.product = productMatch[2].trim();
  if (manufacturerMatch) result.manufacturer = manufacturerMatch[2].trim();
  if (serialMatch) result.serial = serialMatch[2].trim();

  // Извлекаем bInterfaceClass для определения типа устройства
  const interfaceMatches = output.matchAll(/bInterfaceClass\s+(\d+)/g);
  const interfaceClasses = [];
  for (const m of interfaceMatches) {
    interfaceClasses.push(parseInt(m[1], 10));
  }
  result.interfaceClasses = interfaceClasses;

  return result;
}

/**
 * Проверяет, является ли устройство сканером по классу USB
 * @param {UsbDevice} device
 * @param {object} [details] — Подробности из lsusb -v (могут отсутствовать без root)
 * @returns {boolean}
 */
export function isUsbScanner(device, details) {
  // Класс 0x0B — сканер
  if (details?.interfaceClasses?.includes(0x0B) || details?.deviceClass === 0x0B) {
    return true;
  }

  // Проверяем по VID для известных сканеров
  return SCANNER_VIDS.includes(String(device.vid || '').toLowerCase());
}

/**
 * Проверяет, является ли устройство принтером по классу USB
 * @param {UsbDevice} device
 * @param {object} [details] — Подробности из lsusb -v (могут отсутствовать без root)
 * @returns {boolean}
 */
export function isUsbPrinter(device, details) {
  // Класс 0x07 — принтер
  if (details?.interfaceClasses?.includes(0x07) || details?.deviceClass === 0x07) {
    return true;
  }

  // Проверяем по VID для известных принтеров
  return PRINTER_VIDS.includes(String(device.vid || '').toLowerCase());
}

/**
 * Читает атрибут sysfs USB-устройства
 * @param {string} dir
 * @param {string} name
 * @returns {string}
 */
function readUsbAttr(dir, name) {
  try {
    return readFileSync(join(dir, name), 'utf-8').trim();
  } catch {
    return '';
  }
}

/**
 * Нормализует строку для сравнения производителя/модели
 * @param {string} value
 * @returns {string}
 */
function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

/**
 * Определяет USB-идентификаторы (VID/PID/serial) устройства по CUPS URI
 * или устройству из lsusb.
 *
 * Поддерживает URI вида:
 *   usb://Canon/DR-M160?serial=XXX
 *   usb://Canon/DR-M160?serial=XXX&vendor=0x04a9&product=0x2220
 *
 * @param {string} uri — Device URI (с префиксом usb:// или без)
 * @returns {{ vid: string, pid: string, serial?: string } | null}
 */
export function getPrinterUsbIdentity(uri) {
  if (!uri || typeof uri !== 'string') return null;

  const raw = uri.replace(/^usb:\/\//i, '');
  const [pathPart, queryPart = ''] = raw.split('?');
  const query = new URLSearchParams(queryPart);

  let vid = (query.get('vendor') || '').replace(/^0x/i, '').toLowerCase();
  let pid = (query.get('product') || '').replace(/^0x/i, '').toLowerCase();
  const querySerial = query.get('serial') || undefined;

  const [vendorName = '', productName = ''] = pathPart.split('/');
  const wantedVid = /^[0-9a-f]{4}$/.test(vid) ? vid : '';
  const wantedPid = /^[0-9a-f]{4}$/.test(pid) ? pid : '';

  // Ищем устройство в sysfs
  let dirs = [];
  try {
    dirs = readdirSync(USB_SYSFS);
  } catch {
    dirs = [];
  }

  for (const dirName of dirs) {
    const dir = join(USB_SYSFS, dirName);
    const devVid = readUsbAttr(dir, 'idVendor').toLowerCase();
    const devPid = readUsbAttr(dir, 'idProduct').toLowerCase();
    if (!/^[0-9a-f]{4}$/.test(devVid) || !/^[0-9a-f]{4}$/.test(devPid)) continue;

    const devSerial = readUsbAttr(dir, 'serial');
    const devManufacturer = readUsbAttr(dir, 'manufacturer');
    const devProduct = readUsbAttr(dir, 'product');

    if (wantedVid && wantedPid && (devVid !== wantedVid || devPid !== wantedPid)) continue;

    let matched = false;
    if (querySerial && devSerial) {
      matched = devSerial === querySerial;
    } else if (querySerial && !devSerial) {
      matched = false;
    } else if (vendorName || productName) {
      matched =
        normalizeText(devManufacturer) === normalizeText(vendorName) &&
        normalizeText(devProduct) === normalizeText(productName);
      // Некоторые устройства отдают только одно из полей
      if (!matched) {
        matched =
          Boolean(normalizeText(devProduct)) &&
          normalizeText(devProduct) === normalizeText(productName) &&
          (!normalizeText(devManufacturer) || normalizeText(devManufacturer) === normalizeText(vendorName));
      }
    }

    if (!matched) continue;

    return {
      vid: devVid,
      pid: devPid,
      serial: querySerial || devSerial || undefined,
    };
  }

  // Резервный путь: VID/PID явно указаны в URI
  if (wantedVid && wantedPid) {
    return { vid: wantedVid, pid: wantedPid, serial: querySerial };
  }

  return null;
}
