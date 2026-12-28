/**
 * diagnose.js — Роутер для диагностики системы
 *
 * GET /api/diagnose — полный отчёт о состоянии системы
 */

import { Router } from 'express';
import { checkDependencies, checkRootAccess } from '../helpers/dependency-check.js';
import { detectDistro } from '../utils/distro.js';
import { getPseudonymList } from '../helpers/pseudonym-list.js';
import { getUdevRules } from '../drivers/udev.js';
import { getScanners } from '../drivers/scanner.js';
import { getPrinters } from '../drivers/printer.js';
import { getUsbDevices } from '../drivers/usb.js';
import { log } from '../utils/logger.js';

const router = Router();

/**
 * GET /api/diagnose
 * Полный отчёт о состоянии системы
 */
router.get('/', (req, res) => {
  try {
    const distro = detectDistro();
    const deps = checkDependencies();
    const root = checkRootAccess();
    const pseudonyms = getPseudonymList();
    const udevRules = getUdevRules();
    const scanners = getScanners();
    const printers = getPrinters();
    const usbDevices = getUsbDevices();

    const report = {
      success: true,
      timestamp: new Date().toISOString(),
      system: {
        distro,
        rootAccess: root,
        dependencies: deps,
      },
      devices: {
        totalUsb: usbDevices.length,
        scanners: scanners.length,
        printers: printers.length,
      },
      aliases: {
        totalPseudonyms: pseudonyms.length,
        totalUdevRules: udevRules.length,
        pseudonyms,
        udevRules,
      },
      recommendations: [],
    };

    // Формируем рекомендации
    if (root.required && !root.granted) {
      report.recommendations.push('Запустите приложение от имени root (sudo)');
    }

    const missingCritical = deps.dependencies.filter(
      d => d.critical && !d.installed
    );
    if (missingCritical.length > 0) {
      report.recommendations.push(
        `Отсутствуют критические зависимости: ${missingCritical.map(d => d.name).join(', ')}`
      );
    }

    if (scanners.length === 0 && printers.length === 0) {
      report.recommendations.push('Подключите сканер или принтер');
    }

    res.json(report);
  } catch (err) {
    log('error', 'Failed to run diagnosis', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
