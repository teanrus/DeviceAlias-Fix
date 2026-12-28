/**
 * usb.js — Обнаружение USB-устройств
 *
 * Парсит вывод lsusb для получения списка USB-устройств
 * с VID, PID, скоростью и опциональным описанием.
 */

import { execSync } from 'child_process';
import { log, error } from '../utils/logger.js';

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
 * @param {object} [details] — Подробности из lsusb -v
 * @returns {boolean}
 */
export function isUsbScanner(device, details) {
  if (!details) return false;

  // Класс 0x0B — сканер (USB Device Class for Video Control is 0x0E, Scanner is 0x0B)
  if (details.interfaceClasses && details.interfaceClasses.includes(0x0B)) {
    return true;
  }

  // Проверяем по VID/PID для известных сканеров
  const scannerVids = ['04a9', '04c5', '03f0', '0b38', '067e', '056a', '048d'];
  if (scannerVids.includes(device.vid)) {
    return true;
  }

  return false;
}

/**
 * Проверяет, является ли устройство принтером по классу USB
 * @param {UsbDevice} device
 * @param {object} [details] — Подробности из lsusb -v
 * @returns {boolean}
 */
export function isUsbPrinter(device, details) {
  if (!details) return false;

  // Класс 0x07 — принтер
  if (details.interfaceClasses && details.interfaceClasses.includes(0x07)) {
    return true;
  }

  // Проверяем по VID/PID для известных принтеров
  const printerVids = ['04a9', '04c5', '03f0', '0b38', '067e', '04b8', '04f2', '0x0e56'];
  const normalizedPrinterVids = printerVids.map(v => v.replace('0x', ''));
  if (normalizedPrinterVids.includes(device.vid)) {
    return true;
  }

  return false;
}
