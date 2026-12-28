/**
 * alias-manager.js — Единый менеджер псевдонимов
 *
 * Абстракция поверх SANE (сканеры) и CUPS/udev (принтеры).
 * Определяет тип устройства и делегирует соответствующему драйверу.
 */

import { getScanners } from '../drivers/scanner.js';
import { getPrinters } from '../drivers/printer.js';
import { getUsbDevices, getUsbDeviceDetails, isUsbScanner, isUsbPrinter } from '../drivers/usb.js';
import { createScannerAlias, removeScannerAlias as removeScannerAliasDriver } from '../drivers/scanner.js';
import { createPrinterAlias, removePrinterAlias as removePrinterAliasDriver } from '../drivers/printer.js';
import { log, error } from '../utils/logger.js';

/**
 * @typedef {'scanner' | 'printer' | 'generic'} DeviceType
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

/**
 * Получает полный список всех устройств (сканеры + принтеры)
 * @returns {Device[]}
 */
export function getAllDevices() {
  const devices = [];
  let idCounter = 1;

  // Сканеры
  const scanners = getScanners();
  for (const scanner of scanners) {
    devices.push({
      id: `scanner-${idCounter++}`,
      type: 'scanner',
      name: scanner.name,
      uri: scanner.uri,
      devicePath: scanner.devicePath,
      alias: scanner.alias,
      hasAlias: !!scanner.alias,
    });
  }

  // Принтеры
  const printers = getPrinters();
  for (const printer of printers) {
    devices.push({
      id: `printer-${idCounter++}`,
      type: 'printer',
      name: printer.description || printer.name,
      uri: printer.uri,
      devicePath: printer.devicePath,
      alias: printer.alias,
      hasAlias: !!printer.alias,
    });
  }

  // USB-устройства без алиаса
  const usbDevices = getUsbDevices();
  for (const usb of usbDevices) {
    const details = getUsbDeviceDetails(usb.bus, usb.device);
    const isScanner = isUsbScanner(usb, details);
    const isPrinter = isUsbPrinter(usb, details);

    if (!isScanner && !isPrinter) continue;

    // Проверяем, есть ли уже в списке
    const exists = devices.some(d => d.devicePath === usb.device);
    if (exists) continue;

    devices.push({
      id: `usb-${idCounter++}`,
      type: isScanner ? 'scanner' : 'printer',
      name: usb.manufacturer ? `${usb.manufacturer} ${usb.product || ''}`.trim() : usb.product || `${usb.vid}:${usb.pid}`,
      uri: usb.device,
      devicePath: usb.device,
      vid: usb.vid,
      pid: usb.pid,
      alias: undefined,
      hasAlias: false,
    });
  }

  return devices;
}

/**
 * Назначает псевдоним устройству
 * @param {string} deviceId — ID устройства
 * @param {string} aliasName — Имя псевдонима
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

  if (aliasName === 'auto') {
    return autoAssignAlias(device);
  }

  switch (device.type) {
    case 'scanner':
      return createScannerAlias(device.uri, aliasName);
    case 'printer':
      return createPrinterAlias(device.devicePath, aliasName);
    default:
      return { success: false, message: 'Неизвестный тип устройства' };
  }
}

/**
 * Автоматически назначает псевдоним на основе имени устройства
 * @param {Device} device
 * @returns {{ success: boolean, message: string }}
 */
function autoAssignAlias(device) {
  // Генерируем псевдоним из имени: убираем пробелы, спецсимволы, переводим в UPPER
  let autoAlias = device.name
    .replace(/[^a-zA-Z0-9а-яА-ЯёЁ]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .toUpperCase();

  // Если имя слишком длинное, обрезаем
  if (autoAlias.length > 32) {
    autoAlias = autoAlias.slice(0, 32);
  }

  // Если имя слишком короткое, добавляем префикс
  if (autoAlias.length < 3) {
    autoAlias = `DEV_${autoAlias}`;
  }

  return assignAlias(device.id, autoAlias);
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

  switch (device.type) {
    case 'scanner':
      return removeScannerAliasDriver(device.alias);
    case 'printer':
      return removePrinterAliasDriver(device.alias);
    default:
      return { success: false, message: 'Неизвестный тип устройства' };
  }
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
