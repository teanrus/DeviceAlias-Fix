# DeviceAlias-Fix

[![Version](https://img.shields.io/badge/Version-2.0.3-blue?style=for-the-badge)](https://github.com/teanrus/DeviceAlias-Fix/releases)
[![Package](https://img.shields.io/badge/Package-.deb%2F.rpm-orange?style=for-the-badge)](https://github.com/teanrus/DeviceAlias-Fix/releases)
[![Platform: Astra Linux SE 1.8](https://img.shields.io/badge/OS-Astra_Linux_SE_1.8-blue?style=for-the-badge)](https://astralinux.ru/)
[![Platform: РЕД ОС 7.3/8+](https://img.shields.io/badge/OS-%D0%A0%D0%95%D0%94_%D0%9E%D0%A1_7.3%2F8%2B-red?style=for-the-badge)](https://redos.red-soft.ru/)
![Stack](https://img.shields.io/badge/Stack-Node.js_+_React-cyan?style=for-the-badge)

![banner](assets/devicealias-fix-banner.png)

**DeviceAlias-Fix** — локальное веб-приложение для автоматического назначения постоянных псевдонимов USB-оборудованию: сканерам, принтерам, накопителям, UART-адаптерам и другим USB-устройствам. Поддерживаются Astra Linux SE (DEB) и РЕД ОС 7.3/8+ (RPM). После настройки устройство всегда доступно по фиксированному имени, независимо от шины, номера устройства или статуса (спящий режим, переподключение).

---

## 📋 Описание

### 🔍 Проблема, которую решает приложение

| Ситуация | Без приложения | С DeviceAlias-Fix |
| ---------- | ---------------- | ------------------- |
| Подключение сканера | `canon_dr:libusb:001:018` | `GIA_SCANNER` |
| Подключение принтера | `usb://Canon/DR-M160?serial=...` | `PRINTER_01` |
| Подключение флешки | `/dev/sdb1` | `/dev/devicealias/FLASH_01` |
| Подключение UART-адаптера | `/dev/ttyUSB0` | `/dev/devicealias/UART_01` |
| Переподключение USB | Адрес/URI меняется ❌ | Псевдоним сохраняется ✅ |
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

Сканеры дополнительно получают SANE-алиас, принтеры — udev-правило с симлинком `printer/ИМЯ`.

---

## 📦 Требования

### Системные требования

| Компонент | Минимальная версия | Примечание |
| ----------- | ------------------- | ------------ |
| Операционная система | Astra Linux SE 1.8, РЕД ОС 7.3 / 8+ | DEB-пакет для Astra Linux SE, RPM-пакет для РЕД ОС |
| Node.js | >= 18.0.0 | Для запуска приложения (указан в зависимостях пакетов) |
| Права доступа | Root (sudo) | Обязательны для настройки udev и SANE |
| Браузер | Современный | Для работы веб-интерфейса |

### Зависимости

```bash
# Базовые (требуются обоими пакетами)
nodejs >= 18.0.0
systemd
udev

# Astra Linux SE / Debian (DEB)
libsane1           # Библиотека сканирования
sane-utils         # Утилиты SANE
libusb-1.0-0       # Доступ к USB

# РЕД ОС / RPM (названия пакетов SANE/CUPS могут отличаться по версии)
sane-backends      # SANE
libusb             # Доступ к USB

# Рекомендуемые (для принтеров)
cups               # Common UNIX Printing System
cups-client        # Утилиты CUPS (lpstat)
```

---

## 🚀 Установка

### Способ 1: Из готового пакета (рекомендуется)

Готовые пакеты автоматически собираются при каждом обновлении в ветке `main` и публикуются в разделе **Releases** репозитория.

1. Перейдите в раздел [Releases](https://github.com/teanrus/DeviceAlias-Fix/releases) и скачайте пакет для вашей ОС:
   - `devicealias-fix_*.deb` — Astra Linux SE и другие DEB-дистрибутивы;
   - `devicealias-fix-*.noarch.rpm` — РЕД ОС 7.3/8+ и другие RPM-дистрибутивы.

2. Проверьте контрольную сумму (опционально, но рекомендуется):

   ```bash
   # Для каждого пакета в релизе есть свой файл контрольной суммы
   # (например, devicealias-fix_2.0.3-3_all.deb.sha256)
   sha256sum -c devicealias-fix*.sha256

   # Либо общий файл SHA256SUMS для всех пакетов релиза
   sha256sum -c SHA256SUMS
   ```

3. Установите пакет:

   **Astra Linux SE / DEB:**

   ```bash
   sudo apt install ./devicealias-fix_*.deb
   ```

   **РЕД ОС / RPM:**

   ```bash
   sudo dnf install ./devicealias-fix-*.noarch.rpm
   # для систем без dnf:
   # sudo yum localinstall ./devicealias-fix-*.noarch.rpm
   ```

   При установке создаётся ярлык **DeviceAlias-Fix** в меню приложений, устанавливаются иконки, а служба включается автоматически. При обновлении пакета работающая служба перезапускается.

4. При необходимости запустите службу вручную:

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

### Сборка пакетов

```bash
# DEB-пакет (Astra Linux SE / Debian, требуется dpkg-deb)
bash scripts/build-deb.sh

# RPM-пакет (РЕД ОС / RPM, требуется rpmbuild из rpm-build)
bash scripts/build-rpm.sh
```

Пакеты сохраняются в `dist/packages/`. В CI (GitHub Actions) собираются оба
пакета — DEB и RPM — и публикуются в разделе Releases.

### Проверка исходников

```bash
npm test       # smoke-тесты (node --test)
npm run lint   # ESLint
```

---

## 🗑️ Удаление

### Из DEB-пакета (Astra Linux SE)

Обычное удаление сохраняет настроенные псевдонимы и правила:

```bash
sudo apt remove devicealias-fix
```

Полное удаление (`purge`) дополнительно очищает созданные приложением файлы — udev-правила `10-da-*.rules`, SANE-алиасы `10-da-*.alias`, каталоги `/etc/devicealias-fix` и `/var/log/devicealias-fix`:

```bash
sudo apt purge devicealias-fix
sudo systemctl daemon-reload
```

Проверьте, что служба больше не запущена:

```bash
sudo systemctl status devicealias-fix
curl -s http://127.0.0.1:18080/api/health
```

### Из RPM-пакета (РЕД ОС)

```bash
sudo dnf remove devicealias-fix
# для систем без dnf:
# sudo yum remove devicealias-fix
sudo systemctl daemon-reload
```

RPM сохраняет конфигурационные файлы (`%config(noreplace)`):
`/etc/sysconfig/devicealias-fix` и `/etc/devicealias-fix/profiles/profiles.json`,
а также созданные приложением правила и алиасы. Для полной очистки:

```bash
sudo rm -f /etc/udev/rules.d/10-da-*.rules
sudo rm -f /etc/sane.d/dll.aliases.d/10-da-*.alias
sudo rm -rf /etc/devicealias-fix /var/log/devicealias-fix
sudo rm -f /etc/sysconfig/devicealias-fix
sudo udevadm control --reload-rules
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

# Очистка правил udev, SANE-алиасов, логов и профилей (по желанию)
sudo rm -f /etc/udev/rules.d/10-da-*.rules
sudo rm -f /etc/sane.d/dll.aliases.d/10-da-*.alias
sudo rm -rf /etc/devicealias-fix /var/log/devicealias-fix
sudo rm -f /etc/default/devicealias-fix /etc/sysconfig/devicealias-fix
```

---

## 📖 Использование

### Веб-интерфейс

Откройте `http://localhost:18080` (или ярлык **DeviceAlias-Fix** в меню приложений).

1. Вкладка **«Устройства»** — все обнаруженные устройства: сканеры, принтеры, накопители, UART-адаптеры и прочие USB. В карточке показаны тип, URI/путь, VID/PID, серийный номер и назначенный псевдоним.
2. Вкладка **«Псевдонимы»** — выберите устройство и введите имя псевдонима (латиница, цифры, `_`, 3–32 символа) или оставьте `auto` для автоматического имени из названия устройства. Нажмите **«Назначить псевдоним»** — будут созданы необходимые правила udev/SANE. Чтобы переименовать уже назначенный псевдоним, выберите устройство в списке, введите новое имя и нажмите **«Изменить псевдоним»**.
3. В том же разделе отображаются **устаревшие псевдонимы** — правила и алиасы, для которых устройство не найдено. Их можно удалить по одному или кнопкой **«Удалить все»**.
4. Вкладка **«Диагностика»** — дистрибутив, права root, зависимости, количество устройств и псевдонимов, рекомендации.
5. Вкладка **«Логи»** — просмотр журнала приложения (автообновление, очистка).

Назначенный псевдоним доступен как символическая ссылка `/dev/devicealias/ИМЯ`.

### CLI

```bash
# Перезапустить службу
sudo systemctl restart devicealias-fix

# Статус службы
sudo systemctl status devicealias-fix

# Проверка API и версии
curl -s http://127.0.0.1:18080/api/health

# Просмотр логов службы
sudo journalctl -u devicealias-fix -f

# Просмотр логов приложения (ротация при 5 МиБ)
tail -f /var/log/devicealias-fix/devicealias-fix.log
```

### Конфигурация

Параметры службы задаются в `/etc/default/devicealias-fix` (Astra Linux SE / DEB)
или `/etc/sysconfig/devicealias-fix` (РЕД ОС / RPM):

```bash
PORT=18080
HOST=127.0.0.1
LOG_LEVEL=info
```

Служба слушает только `127.0.0.1` и проверяет заголовки `Host`/`Origin`. Запуск на внешнем интерфейсе без аутентификации запрещён; для осознанного отключения защиты задайте `ALLOW_EXTERNAL=1` и `HOST=0.0.0.0` (не рекомендуется).

### REST API

| Метод | Путь | Назначение |
| ----- | ---- | ---------- |
| GET | `/api/health` | Статус и версия |
| GET | `/api/devices` | Список всех устройств |
| GET | `/api/devices/:id` | Информация об устройстве |
| POST | `/api/devices/refresh` | Обновить список |
| POST | `/api/alias/assign` | Назначить псевдоним (`deviceId`, `aliasName`) |
| POST | `/api/alias/manual` | Ручной псевдоним (`deviceId`, `aliasName`, поддерживает `auto`) |
| POST | `/api/alias/rename` | Переименовать псевдоним устройства (`deviceId`, `aliasName`) |
| POST | `/api/alias/remove` | Удалить псевдоним устройства (`deviceId`) |
| POST | `/api/alias/delete` | Удалить псевдоним по имени (`alias`, `kind`) |
| POST | `/api/alias/cleanup` | Удалить все устаревшие псевдонимы |
| GET | `/api/alias/list` | Все udev-правила и SANE-алиасы |
| GET | `/api/alias/stale` | Список устаревших псевдонимов |
| GET/POST/PUT/DELETE | `/api/profiles[/:id]` | Управление профилями устройств |
| POST | `/api/profiles/:id/apply` | Применить профиль |
| GET | `/api/diagnose` | Диагностика системы |
| GET | `/api/logs` | Последние строки логов (`?lines=`) |
| POST | `/api/logs/clear` | Очистить логи |
