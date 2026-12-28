#!/bin/bash
# build-rpm.sh — Сборка RPM-пакета DeviceAlias-Fix
#
# Использование: bash build-rpm.sh

set -euo pipefail

PACKAGE="devicealias-fix"
VERSION="1.0.0"
RELEASE="1"
ARCH="noarch"
DISTRO=$(rpm -q --queryformat '%{NAME}' $(rpm -q --whatprovides redhat-release 2>/dev/null || echo dummy) 2>/dev/null || echo "Unknown")
BUILD_DIR="dist/rpm"
RPM_BUILD="${BUILD_DIR}/BUILD/${PACKAGE}"

echo "=========================================="
echo "Сборка RPM-пакета: ${PACKAGE} ${VERSION}-${RELEASE}"
echo "Дистрибутив: ${DISTRO}"
echo "=========================================="

# Очистка
rm -rf "${BUILD_DIR}"
mkdir -p "${BUILD_DIR}/BUILD/${PACKAGE}"

# Установка директорий
mkdir -p "${BUILD_DIR}/BUILD/${PACKAGE}/usr/share/${PACKAGE}/src/backend"
mkdir -p "${BUILD_DIR}/BUILD/${PACKAGE}/usr/bin"
mkdir -p "${BUILD_DIR}/BUILD/${PACKAGE}/etc/default"
mkdir -p "${BUILD_DIR}/BUILD/${PACKAGE}/etc/devicealias-fix/profiles"
mkdir -p "${BUILD_DIR}/BUILD/${PACKAGE}/etc/udev/rules.d"
mkdir -p "${BUILD_DIR}/BUILD/${PACKAGE}/lib/systemd/system"
mkdir -p "${BUILD_DIR}/BUILD/${PACKAGE}/var/log/${PACKAGE}"

# Копирование файлов
cp -r src/backend/* "${BUILD_DIR}/BUILD/${PACKAGE}/usr/share/${PACKAGE}/src/backend/"
cp -r systemd/* "${BUILD_DIR}/BUILD/${PACKAGE}/lib/systemd/system/"
cp -r udev-rules/* "${BUILD_DIR}/BUILD/${PACKAGE}/etc/udev/rules.d/"

# Скрипт запуска
cat > "${BUILD_DIR}/BUILD/${PACKAGE}/usr/bin/${PACKAGE}" << 'EOF'
#!/bin/bash
exec /usr/bin/node /usr/share/devicealias-fix/src/backend/server.js "$@"
EOF
chmod +x "${BUILD_DIR}/BUILD/${PACKAGE}/usr/bin/${PACKAGE}"

# Конфиг по умолчанию
cat > "${BUILD_DIR}/BUILD/${PACKAGE}/etc/default/${PACKAGE}" << EOF
# DeviceAlias-Fix конфигурация
PORT=18080
HOST=127.0.0.1
LOG_LEVEL=info
EOF

# Контрольные файлы
echo "[]" > "${BUILD_DIR}/BUILD/${PACKAGE}/etc/devicealias-fix/profiles/profiles.json"
touch "${BUILD_DIR}/BUILD/${PACKAGE}/var/log/${PACKAGE}/devicealias-fix.log"

# Создание SPEC-файла
cat > "${BUILD_DIR}/${PACKAGE}.spec" << EOF
Name:           ${PACKAGE}
Version:        ${VERSION}
Release:        ${RELEASE}%{?dist}
Summary:        Универсальный инструмент назначения постоянных псевдонимов USB-устройствам

License:        MIT
URL:            https://github.com/teanrus/DeviceAlias-Fix
BuildArch:      noarch

%description
Универсальный инструмент назначения постоянных псевдонимов USB-устройствам
(сканеры и принтеры) для Astra Linux и RPM-дистрибутивов.

%install
mkdir -p %{buildroot}/usr/share/${PACKAGE}/src/backend
mkdir -p %{buildroot}/usr/bin
mkdir -p %{buildroot}/etc/default
mkdir -p %{buildroot}/etc/devicealias-fix/profiles
mkdir -p %{buildroot}/etc/udev/rules.d
mkdir -p %{buildroot}/lib/systemd/system
mkdir -p %{buildroot}/var/log/${PACKAGE}

cp -r %{_builddir}/${PACKAGE}/usr/share/${PACKAGE}/src/backend/* %{buildroot}/usr/share/${PACKAGE}/src/backend/
cp %{_builddir}/${PACKAGE}/usr/bin/${PACKAGE} %{buildroot}/usr/bin/${PACKAGE}
cp %{_builddir}/${PACKAGE}/etc/default/${PACKAGE} %{buildroot}/etc/default/${PACKAGE}
cp %{_builddir}/${PACKAGE}/etc/devicealias-fix/profiles/profiles.json %{buildroot}/etc/devicealias-fix/profiles/profiles.json
cp %{_builddir}/${PACKAGE}/etc/udev/rules.d/* %{buildroot}/etc/udev/rules.d/
cp %{_builddir}/${PACKAGE}/lib/systemd/system/* %{buildroot}/lib/systemd/system/
touch %{buildroot}/var/log/${PACKAGE}/devicealias-fix.log

%post
mkdir -p /var/log/${PACKAGE}
mkdir -p /etc/devicealias-fix/profiles
chown -R root:root /var/log/${PACKAGE}
chmod 755 /var/log/${PACKAGE}
systemctl daemon-reload 2>/dev/null || true
systemctl enable ${PACKAGE}.service 2>/dev/null || true
udevadm control --reload-rules 2>/dev/null || true

%postun
systemctl disable ${PACKAGE}.service 2>/dev/null || true
systemctl daemon-reload 2>/dev/null || true

%files
/usr/share/${PACKAGE}
/usr/bin/${PACKAGE}
/etc/default/${PACKAGE}
/etc/devicealias-fix
/etc/udev/rules.d/10-da-*
/lib/systemd/system/${PACKAGE}.service
/var/log/${PACKAGE}

%changelog
* Mon Dec 28 2025 Konstantin Aristov - ${VERSION}-${RELEASE}
- Initial release
EOF

# Сборка RPM
cd "${BUILD_DIR}"

# Копируем источник
mkdir -p SOURCES
cp -r "${BUILD_DIR}/BUILD/${PACKAGE}" SOURCES/

rpmbuild -bb \
    --define "_topdir ${BUILD_DIR}" \
    --define "_sourcedir ${BUILD_DIR}/SOURCES" \
    --define "_srcrpmbuild ${BUILD_DIR}" \
    "${BUILD_DIR}/${PACKAGE}.spec" 2>&1 || true

# Копируем RPM в корень
if [ -f "${BUILD_DIR}/RPMS/noarch/${PACKAGE}-${VERSION}-${RELEASE}.noarch.rpm" ]; then
    cp "${BUILD_DIR}/RPMS/noarch/${PACKAGE}-${VERSION}-${RELEASE}.noarch.rpm" .
    echo ""
    echo "=========================================="
    echo "Готово: ${PACKAGE}-${VERSION}-${RELEASE}.noarch.rpm"
    echo "=========================================="
else
    echo ""
    echo "=========================================="
    echo "RPM не собран. Проверьте ошибки выше."
    echo "=========================================="
fi
