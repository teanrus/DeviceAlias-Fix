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

cleanup() {
    rm -rf "$BUILD_DIR"
}
trap cleanup EXIT

# Переходим в корень проекта перед чтением package.json
cd "$PROJECT_DIR"

# 1. Сначала вычисляем версию
if [ -n "${VERSION:-}" ]; then
    APP_VERSION="$VERSION"
else
    APP_VERSION="$(node -p "JSON.parse(require('node:fs').readFileSync('package.json', 'utf8')).version")"
fi

PACKAGE_RELEASE="$(node -p "JSON.parse(require('node:fs').readFileSync('package.json', 'utf8')).packageRelease")"
VERSION="${APP_VERSION}-${PACKAGE_RELEASE}"
OUTPUT_DIR="$PROJECT_DIR/dist/packages"

# 2. И только теперь безопасно используем APP_VERSION
PACKAGE_ROOT="$BUILD_DIR/${PACKAGE_NAME}-${APP_VERSION}"

echo "=========================================="
echo "Сборка RPM-пакета: ${PACKAGE_NAME} ${VERSION}"
echo "=========================================="

# Проверка rpmbuild
if ! command -v rpmbuild >/dev/null 2>&1; then
    echo "Ошибка: не найден rpmbuild. Установите rpm-build." >&2
    exit 1
fi

# 1. Устанавливаем все зависимости (включая dev, необходимые для сборки Vite)
npm ci || npm install

# 2. Собираем фронтенд
npm run build:frontend

# 3. ВАЖНО: Удаляем dev-зависимости (vite, esbuild и их нативные бинарники), 
# чтобы пакет остался чистым noarch. Оставляем только production.
rm -rf node_modules
npm ci --omit=dev || npm install --omit=dev

# Создание директорий пакета
mkdir -p \
    "${PACKAGE_ROOT}/usr/share/${PACKAGE_NAME}/src/backend" \
    "${PACKAGE_ROOT}/usr/share/${PACKAGE_NAME}/node_modules" \
    "${PACKAGE_ROOT}/usr/share/${PACKAGE_NAME}/frontend/dist" \
    "${PACKAGE_ROOT}/usr/bin" \
    "${PACKAGE_ROOT}/etc/${PACKAGE_NAME}/profiles" \
    "${PACKAGE_ROOT}/etc/udev/rules.d" \
    "${PACKAGE_ROOT}/lib/systemd/system" \
    "${PACKAGE_ROOT}/var/log/${PACKAGE_NAME}"

# Копирование файлов бэкенда
cp -a "$PROJECT_DIR/src/backend/." "${PACKAGE_ROOT}/usr/share/${PACKAGE_NAME}/src/backend/"

# Копирование зависимостей (теперь здесь только production, без бинарников esbuild)
cp -a "$PROJECT_DIR/node_modules/." "${PACKAGE_ROOT}/usr/share/${PACKAGE_NAME}/node_modules/"

# Копирование package.json для чтения версии
cp "$PROJECT_DIR/package.json" "${PACKAGE_ROOT}/usr/share/${PACKAGE_NAME}/"

# Копирование собранного фронтенда
if [ -d "$PROJECT_DIR/dist/frontend" ]; then
    cp -a "$PROJECT_DIR/dist/frontend/." "${PACKAGE_ROOT}/usr/share/${PACKAGE_NAME}/frontend/dist/"
fi

# Копирование systemd-службы
if [ -d "$PROJECT_DIR/systemd" ]; then
    cp -a "$PROJECT_DIR/systemd/." "${PACKAGE_ROOT}/lib/systemd/system/"
fi

# Копирование udev-правил
if [ -d "$PROJECT_DIR/udev-rules" ]; then
    cp -a "$PROJECT_DIR/udev-rules/." "${PACKAGE_ROOT}/etc/udev/rules.d/"
fi

# Скрипт запуска
cat > "${PACKAGE_ROOT}/usr/bin/${PACKAGE_NAME}" << 'EOF'
#!/bin/bash
exec /usr/bin/node /usr/share/devicealias-fix/src/backend/server.js "$@"
EOF
chmod 755 "${PACKAGE_ROOT}/usr/bin/${PACKAGE_NAME}"

# Создаем директорию sysconfig для RPM-систем
mkdir -p "${PACKAGE_ROOT}/etc/sysconfig"

# Конфиг по умолчанию для RPM-систем
cat > "${PACKAGE_ROOT}/etc/sysconfig/${PACKAGE_NAME}" << EOF
# DeviceAlias-Fix конфигурация (РЕД ОС / RPM-based)
PORT=18080
HOST=127.0.0.1
LOG_LEVEL=info
EOF

# Предустановленные файлы
echo "[]" > "${PACKAGE_ROOT}/etc/${PACKAGE_NAME}/profiles/profiles.json"
touch "${PACKAGE_ROOT}/var/log/${PACKAGE_NAME}/devicealias-fix.log"

# Создание архива источника
mkdir -p "$BUILD_DIR/SOURCES"
tar -czf "$BUILD_DIR/SOURCES/${PACKAGE_NAME}-${APP_VERSION}.tar.gz" -C "$BUILD_DIR" "${PACKAGE_NAME}-${APP_VERSION}"

# Создание SPEC-файла
cat > "$BUILD_DIR/${PACKAGE_NAME}.spec" << EOF
Name:           ${PACKAGE_NAME}
Version:        ${APP_VERSION}
Release:        ${PACKAGE_RELEASE}%{?dist}
Summary:        Универсальный инструмент назначения постоянных псевдонимов USB-устройствам
Source0:        %{name}-%{version}.tar.gz

License:        MIT
URL:            https://github.com/teanrus/DeviceAlias-Fix
BuildArch:      noarch
AutoReq:        no
# Явная зависимость от nodejs и systemd для корректной установки
Requires:       nodejs >= 18.0.0, systemd, udev

%description
Универсальный инструмент назначения постоянных псевдонимов USB-устройствам
(сканеры и принтеры) для Astra Linux и RPM-дистрибутивов (РЕД ОС, ROSA).

%prep
%setup -q

%install
rm -rf %{buildroot}

# Создаем структуру директорий в buildroot
mkdir -p %{buildroot}/usr/share/${PACKAGE_NAME}/src/backend
mkdir -p %{buildroot}/usr/share/${PACKAGE_NAME}/node_modules
mkdir -p %{buildroot}/usr/share/${PACKAGE_NAME}/frontend/dist
mkdir -p %{buildroot}/usr/bin
mkdir -p %{buildroot}/etc/sysconfig
mkdir -p %{buildroot}/etc/${PACKAGE_NAME}/profiles
mkdir -p %{buildroot}/etc/udev/rules.d
mkdir -p %{buildroot}/lib/systemd/system
mkdir -p %{buildroot}/var/log/${PACKAGE_NAME}

# Копируем файлы из исходного дерева (которое было распаковано макросом %setup)
cp -a %{_builddir}/${PACKAGE_NAME}-${APP_VERSION}/usr/share/${PACKAGE_NAME}/src/backend/* %{buildroot}/usr/share/${PACKAGE_NAME}/src/backend/
cp -a %{_builddir}/${PACKAGE_NAME}-${APP_VERSION}/usr/share/${PACKAGE_NAME}/node_modules/* %{buildroot}/usr/share/${PACKAGE_NAME}/node_modules/
cp %{_builddir}/${PACKAGE_NAME}-${APP_VERSION}/usr/share/${PACKAGE_NAME}/package.json %{buildroot}/usr/share/${PACKAGE_NAME}/
cp -a %{_builddir}/${PACKAGE_NAME}-${APP_VERSION}/usr/share/${PACKAGE_NAME}/frontend/dist/* %{buildroot}/usr/share/${PACKAGE_NAME}/frontend/dist/
cp %{_builddir}/${PACKAGE_NAME}-${APP_VERSION}/usr/bin/${PACKAGE_NAME} %{buildroot}/usr/bin/${PACKAGE_NAME}

# ВАЖНО: Копируем конфиг именно в sysconfig для RPM!
cp %{_builddir}/${PACKAGE_NAME}-${APP_VERSION}/etc/sysconfig/${PACKAGE_NAME} %{buildroot}/etc/sysconfig/${PACKAGE_NAME}

cp %{_builddir}/${PACKAGE_NAME}-${APP_VERSION}/etc/${PACKAGE_NAME}/profiles/profiles.json %{buildroot}/etc/${PACKAGE_NAME}/profiles/profiles.json
cp %{_builddir}/${PACKAGE_NAME}-${APP_VERSION}/etc/udev/rules.d/* %{buildroot}/etc/udev/rules.d/
cp %{_builddir}/${PACKAGE_NAME}-${APP_VERSION}/lib/systemd/system/* %{buildroot}/lib/systemd/system/
touch %{buildroot}/var/log/${PACKAGE_NAME}/devicealias-fix.log

%post
mkdir -p /var/log/${PACKAGE_NAME}
mkdir -p /etc/${PACKAGE_NAME}/profiles
chown -R root:root /var/log/${PACKAGE_NAME}
chmod 755 /var/log/${PACKAGE_NAME}

# Перезагрузка демонов и правил
systemctl daemon-reload 2>/dev/null || true
systemctl enable ${PACKAGE_NAME}.service 2>/dev/null || true
udevadm control --reload-rules 2>/dev/null || true
udevadm trigger 2>/dev/null || true

%postun
if [ \$1 -eq 0 ]; then
    # Полное удаление (uninstall)
    systemctl disable ${PACKAGE_NAME}.service 2>/dev/null || true
    systemctl daemon-reload 2>/dev/null || true
fi

%files
# Макрос %config(noreplace) защищает пользовательские настройки от перезаписи при обновлении!
%config(noreplace) /etc/sysconfig/${PACKAGE_NAME}
/usr/share/${PACKAGE_NAME}
/usr/bin/${PACKAGE_NAME}
/etc/${PACKAGE_NAME}
/etc/udev/rules.d/*.rules
/lib/systemd/system/${PACKAGE_NAME}.service
%dir /var/log/${PACKAGE_NAME}

%changelog
* $(date -u +%a\ %b\ %d\ %Y) Tyan Ruslan <teanrus@gmail.com> - ${APP_VERSION}-${PACKAGE_RELEASE}
- Initial release for RPM-based distributions (РЕД ОС, ROSA)
- Added proper sysconfig support and %config(noreplace)
EOF

# Сборка RPM
mkdir -p "$OUTPUT_DIR"
rpmbuild -bb \
    --define "_topdir $BUILD_DIR" \
    "$BUILD_DIR/${PACKAGE_NAME}.spec" \
    2>&1 | tail -20

# Копируем RPM в dist/packages
RPM_FILE="$BUILD_DIR/RPMS/noarch/${PACKAGE_NAME}-${APP_VERSION}-${PACKAGE_RELEASE}.noarch.rpm"
if [ -f "$RPM_FILE" ]; then
    cp "$RPM_FILE" "$OUTPUT_DIR/"
    echo ""
    echo "Готово: ${OUTPUT_DIR}/${PACKAGE_NAME}-${APP_VERSION}-${PACKAGE_RELEASE}.noarch.rpm"
else
    echo ""
    echo "RPM не найден. Доступные файлы:"
    find "$BUILD_DIR" -name "*.rpm" 2>/dev/null || true
    exit 1
fi