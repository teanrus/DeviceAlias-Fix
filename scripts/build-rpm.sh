#!/bin/bash
# build-rpm.sh — Сборка RPM-пакета DeviceAlias-Fix
#
# Использование: bash build-rpm.sh
# Для ручного указания версии: VERSION=1.0.1 bash build-rpm.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

PACKAGE_NAME="devicealias-fix"
BUILD_DIR="$(mktemp -d)"
RPM_BUILD="${BUILD_DIR}/BUILD/${PACKAGE_NAME}"

cleanup() {
    rm -rf "$BUILD_DIR"
}
trap cleanup EXIT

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
echo "Сборка RPM-пакета: ${PACKAGE_NAME} ${VERSION}"
echo "=========================================="

# Проверка rpmbuild
if ! command -v rpmbuild >/dev/null 2>&1; then
    echo "Ошибка: не найден rpmbuild. Установите rpm-build." >&2
    exit 1
fi

cd "$PROJECT_DIR"
npm ci --omit=dev 2>/dev/null || npm install --omit=dev

# Создание директорий
mkdir -p "$RPM_BUILD/usr/share/${PACKAGE_NAME}/src/backend"
mkdir -p "$RPM_BUILD/usr/bin"
mkdir -p "$RPM_BUILD/etc/default"
mkdir -p "$RPM_BUILD/etc/${PACKAGE_NAME}/profiles"
mkdir -p "$RPM_BUILD/etc/udev/rules.d"
mkdir -p "$RPM_BUILD/lib/systemd/system"
mkdir -p "$RPM_BUILD/var/log/${PACKAGE_NAME}"

# Копирование файлов бэкенда
cp -a "$PROJECT_DIR/src/backend/." "$RPM_BUILD/usr/share/${PACKAGE_NAME}/src/backend/"

# Копирование systemd-службы
if [ -d "$PROJECT_DIR/systemd" ]; then
    cp -a "$PROJECT_DIR/systemd/." "$RPM_BUILD/lib/systemd/system/"
fi

# Копирование udev-правил
if [ -d "$PROJECT_DIR/udev-rules" ]; then
    cp -a "$PROJECT_DIR/udev-rules/." "$RPM_BUILD/etc/udev/rules.d/"
fi

# Скрипт запуска
cat > "$RPM_BUILD/usr/bin/${PACKAGE_NAME}" << 'EOF'
#!/bin/bash
exec /usr/bin/node /usr/share/devicealias-fix/src/backend/server.js "$@"
EOF
chmod 755 "$RPM_BUILD/usr/bin/${PACKAGE_NAME}"

# Конфиг по умолчанию
cat > "$RPM_BUILD/etc/default/${PACKAGE_NAME}" << EOF
# DeviceAlias-Fix конфигурация
PORT=18080
HOST=127.0.0.1
LOG_LEVEL=info
EOF

# Предустановленные файлы
echo "[]" > "$RPM_BUILD/etc/${PACKAGE_NAME}/profiles/profiles.json"
touch "$RPM_BUILD/var/log/${PACKAGE_NAME}/devicealias-fix.log"

# Создание SPEC-файла
cat > "$BUILD_DIR/${PACKAGE_NAME}.spec" << EOF
Name:           ${PACKAGE_NAME}
Version:        ${APP_VERSION}
Release:        ${PACKAGE_RELEASE}%{?dist}
Summary:        Универсальный инструмент назначения постоянных псевдонимов USB-устройствам

License:        MIT
URL:            https://github.com/teanrus/DeviceAlias-Fix
BuildArch:      noarch
BuildRoot:      %{_tmppath}/${PACKAGE_NAME}-buildroot

%description
Универсальный инструмент назначения постоянных псевдонимов USB-устройствам
(сканеры и принтеры) для Astra Linux и RPM-дистрибутивов.

%install
mkdir -p %{buildroot}/usr/share/${PACKAGE_NAME}/src/backend
mkdir -p %{buildroot}/usr/bin
mkdir -p %{buildroot}/etc/default
mkdir -p %{buildroot}/etc/${PACKAGE_NAME}/profiles
mkdir -p %{buildroot}/etc/udev/rules.d
mkdir -p %{buildroot}/lib/systemd/system
mkdir -p %{buildroot}/var/log/${PACKAGE_NAME}

cp -r %{_builddir}/${PACKAGE_NAME}/usr/share/${PACKAGE_NAME}/src/backend/* %{buildroot}/usr/share/${PACKAGE_NAME}/src/backend/
cp %{_builddir}/${PACKAGE_NAME}/usr/bin/${PACKAGE_NAME} %{buildroot}/usr/bin/${PACKAGE_NAME}
cp %{_builddir}/${PACKAGE_NAME}/etc/default/${PACKAGE_NAME} %{buildroot}/etc/default/${PACKAGE_NAME}
cp %{_builddir}/${PACKAGE_NAME}/etc/${PACKAGE_NAME}/profiles/profiles.json %{buildroot}/etc/${PACKAGE_NAME}/profiles/profiles.json
cp %{_builddir}/${PACKAGE_NAME}/etc/udev/rules.d/* %{buildroot}/etc/udev/rules.d/
cp %{_builddir}/${PACKAGE_NAME}/lib/systemd/system/* %{buildroot}/lib/systemd/system/
touch %{buildroot}/var/log/${PACKAGE_NAME}/devicealias-fix.log

%post
mkdir -p /var/log/${PACKAGE_NAME}
mkdir -p /etc/${PACKAGE_NAME}/profiles
chown -R root:root /var/log/${PACKAGE_NAME}
chmod 755 /var/log/${PACKAGE_NAME}
systemctl daemon-reload 2>/dev/null || true
systemctl enable ${PACKAGE_NAME}.service 2>/dev/null || true
udevadm control --reload-rules 2>/dev/null || true

%postun
systemctl disable ${PACKAGE_NAME}.service 2>/dev/null || true
systemctl daemon-reload 2>/dev/null || true

%files
/usr/share/${PACKAGE_NAME}
/usr/bin/${PACKAGE_NAME}
/etc/default/${PACKAGE_NAME}
/etc/${PACKAGE_NAME}
/etc/udev/rules.d/10-da-*
/lib/systemd/system/${PACKAGE_NAME}.service
/var/log/${PACKAGE_NAME}

%changelog
* Mon Dec 28 2025 Konstantin Aristov - ${APP_VERSION}-${PACKAGE_RELEASE}
- Initial release
EOF

# Сборка RPM
cd "$BUILD_DIR"

# Копируем источник
mkdir -p SOURCES
cp -r "$RPM_BUILD" SOURCES/

rpmbuild -bb \
    --define "_topdir ${BUILD_DIR}" \
    --define "_sourcedir ${BUILD_DIR}/SOURCES" \
    --define "_buildrootdir ${BUILD_DIR}/BUILD" \
    "$BUILD_DIR/${PACKAGE_NAME}.spec" 2>&1 || true

# Копируем RPM в dist/packages
mkdir -p "$OUTPUT_DIR"
if [ -f "${BUILD_DIR}/RPMS/noarch/${PACKAGE_NAME}-${APP_VERSION}-${PACKAGE_RELEASE}.noarch.rpm" ]; then
    cp "${BUILD_DIR}/RPMS/noarch/${PACKAGE_NAME}-${APP_VERSION}-${PACKAGE_RELEASE}.noarch.rpm" "$OUTPUT_DIR/"
    echo ""
    echo "Готово: ${OUTPUT_DIR}/${PACKAGE_NAME}-${APP_VERSION}-${PACKAGE_RELEASE}.noarch.rpm"
else
    echo ""
    echo "RPM не собран. Проверьте ошибки выше."
fi
