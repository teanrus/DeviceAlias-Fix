/**
 * devices.js — Роутер для работы с устройствами
 *
 * GET /api/devices — список всех устройств
 * GET /api/devices/:id — информация об устройстве
 */

import { Router } from 'express';
import { getAllDevices } from '../helpers/alias-manager.js';
import { getUsbDevices, getUsbDeviceDetails } from '../drivers/usb.js';
import { log } from '../utils/logger.js';

const router = Router();

/**
 * GET /api/devices
 * Возвращает список всех обнаруженных устройств
 */
router.get('/', (req, res) => {
  try {
    const devices = getAllDevices();
    res.json({ success: true, devices });
  } catch (err) {
    log('error', 'Failed to list devices', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * GET /api/devices/:id
 * Возвращает информацию об устройстве
 */
router.get('/:id', (req, res) => {
  try {
    const devices = getAllDevices();
    const device = devices.find(d => d.id === req.params.id);

    if (!device) {
      return res.status(404).json({ success: false, message: 'Устройство не найдено' });
    }

    // Добавляем детали USB если есть
    if (device.vid && device.pid) {
      const usbDevices = getUsbDevices();
      const usbDevice = usbDevices.find(u => u.vid === device.vid && u.pid === device.pid);
      if (usbDevice) {
        device.usbDetails = getUsbDeviceDetails(usbDevice.bus, usbDevice.device);
      }
    }

    res.json({ success: true, device });
  } catch (err) {
    log('error', 'Failed to get device', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * POST /api/devices/refresh
 * Обновляет список устройств
 */
router.post('/refresh', (req, res) => {
  try {
    const devices = getAllDevices({ force: true });
    log('info', 'Device list refreshed', { count: devices.length });
    res.json({ success: true, devices });
  } catch (err) {
    log('error', 'Failed to refresh devices', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
