#!/bin/bash
# build-deb.sh — Сборка DEB-пакета DeviceAlias-Fix
#
# Использование: bash build-deb.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

PACKAGE_NAME="devicealias-fix"
BUILD_DIR="$(mktemp -d)"
PACKAGE_ROOT="$BUILD_DIR/package"

cleanup() {
    rm -rf "$BUILD_DIR"
}
trap cleanup EXIT

# Переходим в корень проекта перед чтением package.json
cd "$PROJECT_DIR"

# Версия из package.json или из переменной окружения
if [ -n "${VERSION:-}" ]; then
    APP_VERSION="$VERSION"
else
    APP_VERSION="$(node -p "JSON.parse(require('node:fs').readFileSync('package.json', 'utf8')).version")"
fi

PACKAGE_RELEASE="$(node -p "JSON.parse(require('node:fs').readFileSync('package.json', 'utf8')).packageRelease")"
VERSION="${APP_VERSION}-${PACKAGE_RELEASE}"
OUTPUT_DIR="$PROJECT_DIR/dist/packages"

echo "=========================================="
echo "Сборка DEB-пакета: ${PACKAGE_NAME} ${VERSION}"
echo "=========================================="

# Проверка зависимостей сборки
for command in node dpkg-deb; do
    if ! command -v "$command" >/dev/null 2>&1; then
        echo "Ошибка: не найдена команда $command. Сборку выполняйте на Debian/Ubuntu." >&2
        exit 1
    fi
done

# Установка всех зависимостей (включая devDependencies, необходимые для Vite)
npm ci || npm install

# npm ci --omit=dev 2>/dev/null || npm install --omit=dev


# Сборка фронтенда
# cd "$PROJECT_DIR/src/frontend"
# npm install --silent 2>/dev/null
# npx vite build 2>/dev/null
# cd "$PROJECT_DIR"

# Сборка фронтенда через скрипт из корневого package.json
# Это гарантирует правильный контекст и наличие всех инструментов
npm run build:frontend

# Удаляем devDependencies (React, Vite, ESLint и т.д.) — в пакете они не нужны
npm prune --omit=dev

# Создание директорий пакета
mkdir -p \
    "$PACKAGE_ROOT/DEBIAN" \
    "$PACKAGE_ROOT/usr/share/${PACKAGE_NAME}/src/backend" \
    "$PACKAGE_ROOT/usr/share/${PACKAGE_NAME}/node_modules" \
    "$PACKAGE_ROOT/usr/bin" \
    "$PACKAGE_ROOT/usr/share/applications" \
    "$PACKAGE_ROOT/usr/share/icons/hicolor/512x512/apps" \
    "$PACKAGE_ROOT/usr/share/icons/hicolor/scalable/apps" \
    "$PACKAGE_ROOT/etc/default" \
    "$PACKAGE_ROOT/etc/${PACKAGE_NAME}/profiles" \
    "$PACKAGE_ROOT/etc/udev/rules.d" \
    "$PACKAGE_ROOT/lib/systemd/system" \
    "$PACKAGE_ROOT/var/log/${PACKAGE_NAME}"

# Копирование файлов бэкенда
cp -a "$PROJECT_DIR/src/backend/." "$PACKAGE_ROOT/usr/share/${PACKAGE_NAME}/src/backend/"

# Копирование зависимостей
cp -a "$PROJECT_DIR/node_modules/." "$PACKAGE_ROOT/usr/share/${PACKAGE_NAME}/node_modules/"

# Копирование package.json для чтения версии
cp "$PROJECT_DIR/package.json" "$PACKAGE_ROOT/usr/share/${PACKAGE_NAME}/"

# Копирование собранного фронтенда
if [ -d "$PROJECT_DIR/dist/frontend" ]; then
    mkdir -p "$PACKAGE_ROOT/usr/share/${PACKAGE_NAME}/frontend/dist"
    cp -a "$PROJECT_DIR/dist/frontend/." "$PACKAGE_ROOT/usr/share/${PACKAGE_NAME}/frontend/dist/"
fi

# Копирование systemd-службы
if [ -d "$PROJECT_DIR/systemd" ]; then
    cp -a "$PROJECT_DIR/systemd/." "$PACKAGE_ROOT/lib/systemd/system/"
fi

# Копирование udev-правил
if [ -d "$PROJECT_DIR/udev-rules" ]; then
    cp -a "$PROJECT_DIR/udev-rules/." "$PACKAGE_ROOT/etc/udev/rules.d/"
fi

# Ярлык в меню и иконки приложения
if [ -f "$PROJECT_DIR/desktop/${PACKAGE_NAME}.desktop" ]; then
    cp "$PROJECT_DIR/desktop/${PACKAGE_NAME}.desktop" \
        "$PACKAGE_ROOT/usr/share/applications/${PACKAGE_NAME}.desktop"
    chmod 644 "$PACKAGE_ROOT/usr/share/applications/${PACKAGE_NAME}.desktop"
fi
if [ -f "$PROJECT_DIR/assets/devicealias-fix-icon.png" ]; then
    cp "$PROJECT_DIR/assets/devicealias-fix-icon.png" \
        "$PACKAGE_ROOT/usr/share/icons/hicolor/512x512/apps/${PACKAGE_NAME}.png"
    chmod 644 "$PACKAGE_ROOT/usr/share/icons/hicolor/512x512/apps/${PACKAGE_NAME}.png"
fi
if [ -f "$PROJECT_DIR/assets/devicealias-fix-icon.svg" ]; then
    cp "$PROJECT_DIR/assets/devicealias-fix-icon.svg" \
        "$PACKAGE_ROOT/usr/share/icons/hicolor/scalable/apps/${PACKAGE_NAME}.svg"
    chmod 644 "$PACKAGE_ROOT/usr/share/icons/hicolor/scalable/apps/${PACKAGE_NAME}.svg"
fi

# Скрипт запуска
cat > "$PACKAGE_ROOT/usr/bin/${PACKAGE_NAME}" << 'EOF'
#!/bin/bash
exec /usr/bin/node /usr/share/devicealias-fix/src/backend/server.js "$@"
EOF
chmod 755 "$PACKAGE_ROOT/usr/bin/${PACKAGE_NAME}"

# Конфиг по умолчанию для DEB-систем
cat > "$PACKAGE_ROOT/etc/default/${PACKAGE_NAME}" << EOF
# DeviceAlias-Fix конфигурация (Astra Linux / Debian)
PORT=18080
HOST=127.0.0.1
LOG_LEVEL=info
EOF

# Контрольный файл
cat > "$PACKAGE_ROOT/DEBIAN/control" << EOF
Package: ${PACKAGE_NAME}
Version: ${VERSION}
Section: utils
Priority: optional
Architecture: all
Maintainer: Tyan Ruslan <teanrus@gmail.com>
Depends: nodejs (>= 18.0.0), libsane1, sane-utils, udev, libusb-1.0-0
Recommends: cups, cups-client
Description: Универсальный инструмент назначения постоянных псевдонимов USB-устройствам
 Назначение постоянных псевдонимов для сканеров (SANE) и принтеров (CUPS).
 Поддержка Astra Linux и других DEB-дистрибутивов.
EOF

# Postinst скрипт
cat > "$PACKAGE_ROOT/DEBIAN/postinst" << 'EOF'
#!/bin/bash
set -e

PACKAGE="devicealias-fix"

# Создаём директории
mkdir -p /var/log/$PACKAGE
mkdir -p /etc/$PACKAGE/profiles

# Устанавливаем права
chown -R root:root /var/log/$PACKAGE
chmod 755 /var/log/$PACKAGE

# Активируем службу и перезапускаем, если она уже была запущена
# (например, при обновлении пакета)
if systemctl list-unit-files ${PACKAGE}.service &>/dev/null; then
    systemctl daemon-reload
    systemctl enable ${PACKAGE}.service
    systemctl try-restart ${PACKAGE}.service 2>/dev/null || true
fi

# Перезагружаем правила udev
udevadm control --reload-rules 2>/dev/null || true

# Обновляем кэш ярлыков и иконок (если утилиты установлены)
update-desktop-database -q /usr/share/applications 2>/dev/null || true
gtk-update-icon-cache -q /usr/share/icons/hicolor 2>/dev/null || true

echo "DeviceAlias-Fix установлен успешно."
echo "Запустите: sudo systemctl start devicealias-fix"
echo "Откройте в браузере: http://127.0.0.1:${PORT:-18080}"
EOF
chmod 755 "$PACKAGE_ROOT/DEBIAN/postinst"

# Prerm скрипт
cat > "$PACKAGE_ROOT/DEBIAN/prerm" << 'EOF'
#!/bin/bash
set -e
if [ "$1" = "remove" ]; then
    systemctl disable --now devicealias-fix.service 2>/dev/null || true
else
    systemctl disable devicealias-fix.service 2>/dev/null || true
fi
EOF
chmod 755 "$PACKAGE_ROOT/DEBIAN/prerm"

# Postrm скрипт
cat > "$PACKAGE_ROOT/DEBIAN/postrm" << 'EOF'
#!/bin/bash
set -e
systemctl disable devicealias-fix.service 2>/dev/null || true
systemctl daemon-reload 2>/dev/null || true

# При полном удалении (purge) очищаем только созданные приложением файлы
if [ "$1" = "purge" ]; then
    rm -f /etc/udev/rules.d/10-da-*.rules
    rm -f /etc/sane.d/dll.aliases.d/10-da-*.alias
    rm -rf /etc/devicealias-fix
    rm -rf /var/log/devicealias-fix
    udevadm control --reload-rules 2>/dev/null || true
fi
EOF
chmod 755 "$PACKAGE_ROOT/DEBIAN/postrm"

# Предустановленные файлы
echo "[]" > "$PACKAGE_ROOT/etc/${PACKAGE_NAME}/profiles/profiles.json"
touch "$PACKAGE_ROOT/var/log/${PACKAGE_NAME}/devicealias-fix.log"

# Сборка пакета
mkdir -p "$OUTPUT_DIR"
DEB_FILE="$OUTPUT_DIR/${PACKAGE_NAME}_${VERSION}_all.deb"
dpkg-deb --build --root-owner-group "$PACKAGE_ROOT" "$DEB_FILE"

# Контрольная сумма для собранного пакета
CHECKSUM_FILE="${DEB_FILE}.sha256"
( cd "$OUTPUT_DIR" && sha256sum "$(basename "$DEB_FILE")" > "$(basename "$CHECKSUM_FILE")" )

echo ""
echo "Готово: ${DEB_FILE}"
echo "SHA256: ${CHECKSUM_FILE}"
