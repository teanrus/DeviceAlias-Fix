# DeviceAlias-Fix

Назначение постоянных псевдонимов USB-устройствам (сканеры и принтеры) для Astra Linux и RPM-дистрибутивов

[![License](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](LICENSE)
[![Version](https://img.shields.io/badge/version-1.0.0-FF6600?style=for-the-badge)](package.json)
[![Documentation](https://img.shields.io/badge/MANUAL-Документация-8A2BE2?style=for-the-badge&logo=read-the-docs&logoColor=white)](/manual/README.md)

![banner](assets/devicealias-fix.png)

**DeviceAlias-Fix** — локальное веб-приложение для автоматического назначения постоянных псевдонимов USB-сканерам и USB-принтерам. После настройки устройство всегда доступно по фиксированному имени, независимо от шины, номера устройства или статуса (спящий режим, переподключение).

---

## 📋 Описание

### 🔍 Проблема, которую решает приложение

| Ситуация | Без приложения | С DeviceAlias-Fix |
|----------|----------------|-------------------|
| Подключение сканера | `canon_dr:libusb:001:018` | `GIA_SCANNER` |
| Подключение принтера | `usb://Canon/DR-M160?serial=...` | `PRINTER_01` |
| Переподключение USB | URI меняется ❌ | Псевдоним сохраняется ✅ |
| Выход из спящего режима | Адрес меняется ❌ | Псевдоним сохраняется ✅ |
| Работа экзаменационного ПО | Может не найти устройство | Стабильная работа |

### 🔍 Что поддерживается

| Тип | Источники | Примеры |
|-----|-----------|---------|
| **Сканеры** | SANE (`scanimage -L`) | Canon DR-M140/160/260, Fujitsu fi-6130/6220, Epson, Plustek |
| **Принтеры** | CUPS (`lpstat -p`) | Canon, HP, Epson, Brother, Samsung и любые CUPS-совместимые |
| **USB-устройства** | `lsusb` | Любые устройства с классом Scanner (0x0B) или Printer (0x07) |

---

## 📦 Требования

### Системные требования

| Компонент | Минимальная версия | Примечание |
|-----------|-------------------|------------|
| Операционная система | ALSE 1.8, РЕД ОС 7.3+, ROSA 2021.1+ | На базе DEB или RPM |
| Node.js | >= 18.0.0 | Для запуска приложения |
| Права доступа | Root (sudo) | Обязательны для настройки udev |

### Зависимости

```bash
# Обязательные пакеты
sane-backends          # Библиотека сканирования
sane-backends-drivers-scanners  # Драйверы сканеров
udev                   # Управление устройствами
libusb-1.0-0           # Доступ к USB
rsync                  # Дополнительная утилита

# Для принтеров
cups                   # Common UNIX Printing System
cups-client            # Утилиты CUPS
```

---

## 🚀 Установка

### Способ 1: Из пакета (рекомендуется)

**DEB-дистрибутивы (Astra Linux, РЕД ОС, Debian, Ubuntu):**

```bash
# Сборка пакета
bash ./scripts/build-deb.sh

# Установка
sudo apt install ./dist/deb/devicealias-fix_1.0.0_all.deb

# Запуск службы
sudo systemctl start devicealias-fix
sudo systemctl enable devicealias-fix
```

**RPM-дистрибутивы (РЕД ОС, ROSA, CentOS, RHEL):**

```bash
# Сборка пакета
bash ./scripts/build-rpm.sh

# Установка
sudo dnf install ./devicealias-fix-1.0.0-1.noarch.rpm

# Запуск службы
sudo systemctl start devicealias-fix
sudo systemctl enable devicealias-fix
```

### Способ 2: Из исходников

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

---

## 📁 Структура файлов

```
DeviceAlias-Fix/
├── src/
│   ├── frontend/                    # React + TypeScript + Vite
│   │   ├── components/              # UI-компоненты
│   │   ├── services/                # API-клиент
│   │   └── src/                     # Исходники React
│   │       ├── App.jsx
│   │       ├── main.jsx
│   │       └── styles.css
│   │
│   └── backend/                     # Node.js локальный API
│       ├── server.js                # Express-сервер (127.0.0.1:18080)
│       ├── routes/                  # API-роуты
│       │   ├── devices.js           # GET /api/devices
│       │   ├── alias.js             # POST/PUT /api/alias
│       │   ├── profile.js           # CRUD /api/profiles
│       │   ├── diagnose.js          # GET /api/diagnose
│       │   └── logs.js              # GET /api/logs
│       ├── drivers/                 # Драйверы устройств
│       │   ├── usb.js               # lsusb, обнаружение USB
│       │   ├── scanner.js           # SANE: scanimage, dll.aliases.d
│       │   ├── printer.js           # CUPS: lpstat, cupsctl
│       │   └── udev.js              # Создание правил udev
│       ├── helpers/                 # Вспомогательные модули
│       │   ├── alias-manager.js     # Единый менеджер псевдонимов
│       │   ├── dependency-check.js  # Проверка зависимостей
│       │   └── pseudonym-list.js    # Управление pseudonym-list
│       └── utils/                   # Утилиты
│           ├── logger.js            # Журналирование
│           └── distro.js            # Определение дистрибутива
│
├── scripts/
│   ├── build-deb.sh                 # Сборка DEB-пакета
│   └── build-rpm.sh                 # Сборка RPM-пакета
│
├── udev-rules/
│   └── 99-devicealias-fix.rules     # Базовое правило udev
│
├── systemd/
│   └── devicealias-fix.service      # Фоновая служба
│
├── package.json
└── README.md
```

---

## 🏆 Архитектурные отличия от GIA Scanner Fix

| Критерий | GIA Scanner Fix | **DeviceAlias-Fix** |
|----------|-----------------|---------------------|
| **Тип устройств** | Только сканеры Canon | Сканеры + принтеры, все SANE/CUPS |
| **Дистрибутивы** | Только RPM | DEB + RPM |
| **Интерфейс** | CLI-скрипт | Веб-интерфейс + REST API |
| **Профили** | Нет | Есть, с экспортом/импортом |
| **Диагностика** | Ручная | Автоматическая, через веб |
| **Логи** | Нет | Веб-просмотр логов |
| **Безопасность** | Нет | systemd sandbox, rate limiting |
| **Фоновое отслеживание** | Частичное | systemd-служба |

---

## 🖥️ Поддерживаемые платформы

### Проверенные операционные системы

- **Astra Linux SE 1.8** (выпуски 1.8.4–1.8.7)
- **РЕД ОС 7.3 и 8+**
- **ROSA 2021.1+**

### Дополнительная совместимость

- Debian и Ubuntu — DEB-пакеты
- CentOS, RHEL, Fedora, Rocky, AlmaLinux — RPM-пакеты
- Альт, РОСА — через RPM

---

## 🔒 Безопасность

- Приложение работает локально: Backend API привязан к `127.0.0.1`
- Веб-интерфейс доступен через локальный сервер
- systemd-служба работает с ограниченным набором прав
- Rate limiting на API (100 запросов за 15 минут)
- Логи хранятся в `/var/log/devicealias-fix/`

---

## 🛠️ Технологический стек

- **Frontend:** React, Vite, CSS
- **Backend:** Node.js, Express
- **Системные утилиты:** `lsusb`, `scanimage`, `lpstat`, `udevadm`, `systemctl`

---

## 📄 Лицензия

MIT License — см. `LICENSE`.

---

## 📞 Поддержка

| Вопрос | Решение |
|--------|---------|
| Устройство не найдено | Переподключите USB, проверьте `lsusb` |
| Псевдоним не работает | Проверьте файл алиаса: `cat /etc/sane.d/dll.aliases.d/*.alias` |
| Ошибка установки | Проверьте зависимости: `dpkg -s sane-backends` или `rpm -q sane-backends` |
| Конфликт имён | Используйте уникальные псевдонимы для каждого устройства |

---

**Автор:** Konstantin Aristov  
**Совместимость:** ALSE 1.8+, РЕД ОС 7.3+, ROSA 2021.1+
