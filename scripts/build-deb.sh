#!/bin/bash
# build-deb.sh — Сборка DEB-пакета DeviceAlias-Fix
#
# Использование: bash build-deb.sh

set -euo pipefail

PACKAGE="devicealias-fix"
VERSION="1.0.0"
ARCH="all"
DISTRO=$(lsb_release -is 2>/dev/null || echo "Unknown")
BUILD_DIR="dist/deb"
PKG_DIR="${BUILD_DIR}/${PACKAGE}_${VERSION}_${ARCH}"

echo "=========================================="
echo "Сборка DEB-пакета: ${PACKAGE} ${VERSION}"
echo "Дистрибутив: ${DISTRO}"
echo "=========================================="

# Очистка
rm -rf "${BUILD_DIR}"
mkdir -p "${PKG_DIR}"

# Установка директорий
mkdir -p "${PKG_DIR}/usr/share/${PACKAGE}/src"
mkdir -p "${PKG_DIR}/usr/share/${PACKAGE}/src/backend"
mkdir -p "${PKG_DIR}/usr/share/${PACKAGE}/src/frontend"
mkdir -p "${PKG_DIR}/usr/bin"
mkdir -p "${PKG_DIR}/etc/default"
mkdir -p "${PKG_DIR}/etc/devicealias-fix/profiles"
mkdir -p "${PKG_DIR}/etc/udev/rules.d"
mkdir -p "${PKG_DIR}/lib/systemd/system"
mkdir -p "${PKG_DIR}/var/log/${PACKAGE}"

# Копирование файлов
cp -r src/backend/* "${PKG_DIR}/usr/share/${PACKAGE}/src/backend/"
cp -r systemd/* "${PKG_DIR}/lib/systemd/system/"
cp -r udev-rules/* "${PKG_DIR}/etc/udev/rules.d/"

# Скрипт запуска
cat > "${PKG_DIR}/usr/bin/${PACKAGE}" << 'EOF'
#!/bin/bash
exec /usr/bin/node /usr/share/devicealias-fix/src/backend/server.js "$@"
EOF
chmod +x "${PKG_DIR}/usr/bin/${PACKAGE}"

# Конфиг по умолчанию
cat > "${PKG_DIR}/etc/default/${PACKAGE}" << EOF
# DeviceAlias-Fix конфигурация
PORT=18080
HOST=127.0.0.1
LOG_LEVEL=info
EOF

# Контрольные файлы
cat > "${PKG_DIR}/DEBIAN/control" << EOF
Package: ${PACKAGE}
Version: ${VERSION}
Section: utils
Priority: optional
Architecture: ${ARCH}
Maintainer: Konstantin Aristov <teanrus@users.sourceforge.net>
Description: Универсальный инструмент назначения постоянных псевдонимов USB-устройствам
 Назначение постоянных псевдонимов для сканеров (SANE) и принтеров (CUPS).
 Поддержка Astra Linux, РЕД ОС, ROSA и других DEB-дистрибутивов.
EOF

# Postinst скрипт
cat > "${PKG_DIR}/DEBIAN/postinst" << 'EOF'
#!/bin/bash
set -e

# Создаём директории
mkdir -p /var/log/devicealias-fix
mkdir -p /etc/devicealias-fix/profiles

# Устанавливаем права
chown -R root:root /var/log/devicealias-fix
chmod 755 /var/log/devicealias-fix

# Активируем службу
if systemctl list-unit-files devicealias-fix.service &>/dev/null; then
    systemctl daemon-reload
    systemctl enable devicealias-fix.service
fi

# Перезагружаем правила udev
udevadm control --reload-rules 2>/dev/null || true

echo "DeviceAlias-Fix установлен успешно."
echo "Запустите: sudo systemctl start devicealias-fix"
echo "Откройте в браузере: http://127.0.0.1:18080"
EOF
chmod +x "${PKG_DIR}/DEBIAN/postinst"

# Предустановленные файлы
echo "[]" > "${PKG_DIR}/etc/devicealias-fix/profiles/profiles.json"
touch "${PKG_DIR}/var/log/devicealias-fix/devicealias-fix.log"

# Сборка пакета
cd "${BUILD_DIR}"
dpkg-deb --build --root-owner-group "${PACKAGE}_${VERSION}_${ARCH}"

echo ""
echo "=========================================="
echo "Готово: ${BUILD_DIR}/${PACKAGE}_${VERSION}_${ARCH}.deb"
echo "=========================================="
