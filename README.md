# DeviceAlias-Fix

[![Version](https://img.shields.io/badge/Version-2.0.3-blue?style=for-the-badge)](https://github.com/teanrus/DeviceAlias-Fix/releases)
[![Package](https://img.shields.io/badge/Package-.deb-orange?style=for-the-badge)](https://ru.wikipedia.org/wiki/Deb_(формат_файлов)?ysclid=my8amx1k3f188768101)
[![Platform](https://img.shields.io/badge/OS-Astra_Linux_SE_1.8-red?style=for-the-badge)](https://astralinux.ru/)
![Stack](https://img.shields.io/badge/Stack-Node.js_+_React-cyan?style=for-the-badge)
[![License](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](LICENSE)

![banner](assets/devicealias-fix-banner.png)

**DeviceAlias-Fix** — локальное веб-приложение для автоматического назначения постоянных псевдонимов USB-сканерам и USB-принтерам. После настройки устройство всегда доступно по фиксированному имени, независимо от шины, номера устройства или статуса (спящий режим, переподключение).

---

## 📋 Описание

### 🔍 Проблема, которую решает приложение

| Ситуация | Без приложения | С DeviceAlias-Fix |
| ---------- | ---------------- | ------------------- |
| Подключение сканера | `canon_dr:libusb:001:018` | `GIA_SCANNER` |
| Подключение принтера | `usb://Canon/DR-M160?serial=...` | `PRINTER_01` |
| Переподключение USB | URI меняется ❌ | Псевдоним сохраняется ✅ |
| Выход из спящего режима | Адрес меняется ❌ | Псевдоним сохраняется ✅ |
| Работа экзаменационного ПО | Может не найти устройство | Стабильная работа |

### 🔍 Что поддерживается

| Тип | Источники | Примеры |
| ----- | ----------- | --------- |
| **Сканеры** | SANE (`scanimage -L`) | Canon DR-M140/160/260, Fujitsu fi-6130/6220, Epson, Plustek |
| **Принтеры** | CUPS (`lpstat -p`) | Canon, HP, Epson, Brother, Samsung и любые CUPS-совместимые |
| **USB-устройства** | `lsusb` | Устройства с классом Scanner (0x0B) или Printer (0x07) |
| **USB-накопители** | sysfs (`/sys/block`) | Флешки, внешние диски (`/dev/devicealias/ИМЯ` → `/dev/sdX`) |
| **UART/RS-485 адаптеры** | sysfs (`/sys/class/tty`) | CH340, FTDI, CP210x, PL2303 (`ttyUSB*`, `ttyACM*`) |
| **Прочие USB-устройства** | sysfs (`/sys/bus/usb/devices`) | Устройства с уникальным VID/PID/serial (raw USB) |

Для накопителей псевдоним создаёт символическую ссылку на дисковое устройство,
для UART-адаптеров — на `/dev/ttyUSB*` или `/dev/ttyACM*` с правами `0660` и группой `dialout`,
для прочих USB — ссылку на raw-устройство `/dev/bus/usb/...`. Правила привязываются по
VID/PID и серийному номеру, поэтому сохраняются после переподключения.

---

## 📦 Требования

### Системные требования

| Компонент | Минимальная версия | Примечание |
| ----------- | ------------------- | ------------ |
| Операционная система | Astra Linux SE 1.8 | Разработка и тестирование осуществлялись в ALSE 1.8.7 |
| Node.js | >= 18.0.0 | Для запуска приложения |
| Права доступа | Root (sudo) | Обязательны для настройки udev |

### Зависимости

```bash
# Обязательные пакеты
libsane1           # Библиотека сканирования (в Astra Linux)
sane-utils         # Утилиты SANE
udev               # Управление устройствами
libusb-1.0-0       # Доступ к USB

# Для принтеров
cups               # Common UNIX Printing System
cups-client        # Утилиты CUPS
```

---

## 🚀 Установка

### Способ 1: Из готового пакета (рекомендуется)

Готовые пакеты автоматически собираются при каждом обновлении в ветке `main` и публикуются в разделе **Releases** репозитория.

1. Перейдите в раздел [Releases](https://github.com/teanrus/DeviceAlias-Fix/releases) и скачайте последний файл `devicealias-fix_*.deb`

2. Проверьте контрольную сумму (опционально, но рекомендуется):

   ```bash
   # Скачайте также файл SHA256SUMS из того же релиза
   sha256sum -c SHA256SUMS
   ```

3. Установите пакет:

   ```bash
   sudo apt install ./devicealias-fix_*.deb
   ```

4. Запустите службу:

   ```bash
   sudo systemctl start devicealias-fix
   sudo systemctl enable devicealias-fix
   ```

### Способ 2: Сборка из исходников

```bash
# 1. Клонируйте репозиторий
git clone https://github.com/teanrus/DeviceAlias-Fix.git
cd DeviceAlias-Fix

# 2. Установите зависимости
npm install

# 3. Соберите фронтенд
npm run build:frontend

# 4. Запустите
sudo npm start
```

После настройки откройте в браузере: `http://localhost:18080`

### Проверка исходников

```bash
npm test       # smoke-тесты (node --test)
npm run lint   # ESLint
```

---

## 🗑️ Удаление

### Из пакета

Сначала остановите службу:

```bash
sudo systemctl stop devicealias-fix
sudo apt remove devicealias-fix
sudo systemctl daemon-reload
```

Проверьте, что служба больше не запущена:

```bash
sudo systemctl status devicealias-fix
curl -s http://127.0.0.1:18080/api/health
```

### Из исходников

```bash
# Остановка службы
sudo systemctl stop devicealias-fix

# Удаление файлов
sudo rm -rf /usr/share/devicealias-fix /usr/bin/devicealias-fix

# Удаление службы (если переопределена в /etc)
sudo rm -f /etc/systemd/system/devicealias-fix.service
sudo rm -f /lib/systemd/system/devicealias-fix.service

# Перезагрузка systemd
sudo systemctl daemon-reload

# Очистка правил udev и логов (по желанию)
sudo rm -f /etc/udev/rules.d/10-da-*.rules
sudo rm -rf /etc/devicealias-fix /var/log/devicealias-fix
```

---

## 📖 Использование

### Веб-интерфейс

1. Откройте `http://localhost:18080`
2. Перейдите на вкладку **«Устройства»** — увидите все обнаруженные сканеры и принтеры
3. Перейдите на вкладку **«Псевдонимы»** — выберите устройство и введите имя псевдонима
4. Нажмите **«Назначить псевдоним»** — система создаст все необходимые правила

### CLI

```bash
# Перезапустить службу
sudo systemctl restart devicealias-fix

# Просмотр логов
sudo journalctl -u devicealias-fix -f

# Просмотр логов приложения
cat /var/log/devicealias-fix/devicealias-fix.log
```
