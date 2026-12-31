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
import { getScanners, getScannerAliases } from '../drivers/scanner.js';
import { getPrinters } from '../drivers/printer.js';
import { getGenericDevices } from '../drivers/generic.js';
import { getUsbDevices } from '../drivers/usb.js';
import { log } from '../utils/logger.js';

const ALIAS_PREFIX = '10-da-';

/**
 * Считает уникальные имена псевдонимов по всем источникам:
 * udev-правила, SANE-алиасы и записи списка псевдонимов.
 * @param {object[]} udevRules
 * @param {object[]} scannerAliases
 * @param {object[]} pseudonyms
 * @returns {number}
 */
export function countUniqueAliases(udevRules, scannerAliases, pseudonyms) {
  const names = new Set();

  for (const rule of udevRules || []) {
    const name = String(rule?.name || '');
    if (!name) continue;
    names.add(name.startsWith(ALIAS_PREFIX) ? name.slice(ALIAS_PREFIX.length) : name);
  }
  for (const alias of scannerAliases || []) {
    const name = String(alias?.alias || alias?.name || '');
    if (!name) continue;
    names.add(name.startsWith(ALIAS_PREFIX) ? name.slice(ALIAS_PREFIX.length) : name);
  }
  for (const entry of pseudonyms || []) {
    const name = String(entry?.ruleName || '');
    if (!name) continue;
    names.add(name.startsWith(ALIAS_PREFIX) ? name.slice(ALIAS_PREFIX.length) : name);
  }

  return names.size;
}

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
    const scannerAliases = getScannerAliases();
    const scanners = getScanners();
    const printers = getPrinters();
    const genericDevices = getGenericDevices();
    const usbDevices = getUsbDevices();
    const totalPseudonyms = countUniqueAliases(udevRules, scannerAliases, pseudonyms);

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
        totalPseudonyms,
        totalUdevRules: udevRules.length,
        totalScannerAliases: scannerAliases.length,
        pseudonyms,
        scannerAliases,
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

    if (scanners.length === 0 && printers.length === 0 && genericDevices.length === 0) {
      report.recommendations.push('Подключите USB-устройство (сканер, принтер, накопитель или UART)');
    }

    res.json(report);
  } catch (err) {
    log('error', 'Failed to run diagnosis', { error: err.message });
    res.status(500).json({ success: false, message: err.message });
  }
});

export default router;
