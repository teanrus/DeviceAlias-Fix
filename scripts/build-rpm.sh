#!/bin/bash
# build-rpm.sh — Сборка RPM-пакета DeviceAlias-Fix для РЕД ОС 7.3/8+
#
# Использование: bash scripts/build-rpm.sh
# Для ручного указания версии: VERSION=2.0.3 bash scripts/build-rpm.sh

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

# Версия из package.json или из переменной окружения
if [ -n "${VERSION:-}" ]; then
    APP_VERSION="$VERSION"
else
    APP_VERSION="$(node -p "JSON.parse(require('node:fs').readFileSync('package.json', 'utf8')).version")"
fi

PACKAGE_RELEASE="$(node -p "JSON.parse(require('node:fs').readFileSync('package.json', 'utf8')).packageRelease")"
VERSION="${APP_VERSION}-${PACKAGE_RELEASE}"
OUTPUT_DIR="$PROJECT_DIR/dist/packages"
PACKAGE_ROOT="$BUILD_DIR/${PACKAGE_NAME}-${APP_VERSION}"

echo "=========================================="
echo "Сборка RPM-пакета: ${PACKAGE_NAME} ${VERSION}"
echo "=========================================="

# Проверка зависимостей сборки
for command in node npm rpmbuild; do
    if ! command -v "$command" >/dev/null 2>&1; then
        echo "Ошибка: не найдена команда $command. Установите rpm-build (или пакет rpm)." >&2
        exit 1
    fi
done

# Установка всех зависимостей (включая devDependencies, необходимые для Vite)
npm ci || npm install

# Сборка фронтенда
npm run build:frontend

# Удаляем devDependencies (React, Vite, ESLint и т.д.) — в пакете они не нужны
npm prune --omit=dev

# Создание директорий пакета
mkdir -p \
    "$PACKAGE_ROOT/usr/share/${PACKAGE_NAME}/src/backend" \
    "$PACKAGE_ROOT/usr/share/${PACKAGE_NAME}/node_modules" \
    "$PACKAGE_ROOT/usr/share/${PACKAGE_NAME}/frontend/dist" \
    "$PACKAGE_ROOT/usr/bin" \
    "$PACKAGE_ROOT/usr/share/applications" \
    "$PACKAGE_ROOT/usr/share/icons/hicolor/512x512/apps" \
    "$PACKAGE_ROOT/usr/share/icons/hicolor/scalable/apps" \
    "$PACKAGE_ROOT/etc/sysconfig" \
    "$PACKAGE_ROOT/etc/${PACKAGE_NAME}/profiles" \
    "$PACKAGE_ROOT/etc/udev/rules.d" \
    "$PACKAGE_ROOT/lib/systemd/system" \
    "$PACKAGE_ROOT/var/log/${PACKAGE_NAME}"

# Копирование файлов бэкенда
cp -a "$PROJECT_DIR/src/backend/." "$PACKAGE_ROOT/usr/share/${PACKAGE_NAME}/src/backend/"

# Копирование зависимостей (только production)
cp -a "$PROJECT_DIR/node_modules/." "$PACKAGE_ROOT/usr/share/${PACKAGE_NAME}/node_modules/"

# Копирование package.json для чтения версии
cp "$PROJECT_DIR/package.json" "$PACKAGE_ROOT/usr/share/${PACKAGE_NAME}/"

# Копирование собранного фронтенда
if [ -d "$PROJECT_DIR/dist/frontend" ]; then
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

# Конфиг по умолчанию для RPM-систем (РЕД ОС, ROSA)
cat > "$PACKAGE_ROOT/etc/sysconfig/${PACKAGE_NAME}" << EOF
# DeviceAlias-Fix конфигурация (РЕД ОС / RPM-based)
PORT=18080
HOST=127.0.0.1
LOG_LEVEL=info
EOF
chmod 644 "$PACKAGE_ROOT/etc/sysconfig/${PACKAGE_NAME}"

# Предустановленный файл профилей
echo "[]" > "$PACKAGE_ROOT/etc/${PACKAGE_NAME}/profiles/profiles.json"
chmod 644 "$PACKAGE_ROOT/etc/${PACKAGE_NAME}/profiles/profiles.json"

# Создание архива источника для rpmbuild
mkdir -p "$BUILD_DIR/SOURCES" "$BUILD_DIR/SPECS" "$BUILD_DIR/BUILD" "$BUILD_DIR/RPMS" "$BUILD_DIR/SRPMS"
tar -czf "$BUILD_DIR/SOURCES/${PACKAGE_NAME}-${APP_VERSION}.tar.gz" \
    -C "$BUILD_DIR" "${PACKAGE_NAME}-${APP_VERSION}"

# Создание SPEC-файла
cat > "$BUILD_DIR/SPECS/${PACKAGE_NAME}.spec" << EOF
Name:           ${PACKAGE_NAME}
Version:        ${APP_VERSION}
Release:        ${PACKAGE_RELEASE}
Summary:        Инструмент назначения постоянных псевдонимов USB-устройствам
License:        MIT
URL:            https://github.com/teanrus/DeviceAlias-Fix
Source0:        %{name}-%{version}.tar.gz
BuildArch:      noarch
AutoReq:        no

Requires:       nodejs >= 18.0.0
Requires:       systemd
Requires:       udev

%description
DeviceAlias-Fix — локальное веб-приложение для назначения постоянных
псевдонимов USB-сканерам, принтерам, накопителям, UART-адаптерам
и другим USB-устройствам. Поддержка Astra Linux SE (DEB) и РЕД ОС (RPM).

%prep
%setup -q

%install
rm -rf %{buildroot}
mkdir -p %{buildroot}
cp -a %{_builddir}/${PACKAGE_NAME}-${APP_VERSION}/. %{buildroot}/

%post
mkdir -p /var/log/${PACKAGE_NAME}
mkdir -p /etc/${PACKAGE_NAME}/profiles
chmod 755 /var/log/${PACKAGE_NAME}

systemctl daemon-reload 2>/dev/null || true
systemctl enable ${PACKAGE_NAME}.service 2>/dev/null || true
systemctl try-restart ${PACKAGE_NAME}.service 2>/dev/null || true

udevadm control --reload-rules 2>/dev/null || true
update-desktop-database -q /usr/share/applications 2>/dev/null || true
gtk-update-icon-cache -q /usr/share/icons/hicolor 2>/dev/null || true

%preun
if [ \$1 -eq 0 ]; then
    systemctl disable --now ${PACKAGE_NAME}.service 2>/dev/null || true
fi

%postun
if [ \$1 -eq 0 ]; then
    systemctl daemon-reload 2>/dev/null || true
fi

%files
%defattr(-,root,root,-)
/usr/share/${PACKAGE_NAME}
/usr/bin/${PACKAGE_NAME}
/usr/share/applications/${PACKAGE_NAME}.desktop
/usr/share/icons/hicolor/512x512/apps/${PACKAGE_NAME}.png
/usr/share/icons/hicolor/scalable/apps/${PACKAGE_NAME}.svg
%config(noreplace) /etc/sysconfig/${PACKAGE_NAME}
%dir /etc/${PACKAGE_NAME}
%dir /etc/${PACKAGE_NAME}/profiles
%config(noreplace) /etc/${PACKAGE_NAME}/profiles/profiles.json
/etc/udev/rules.d/99-devicealias-fix.rules
/lib/systemd/system/${PACKAGE_NAME}.service
%dir /var/log/${PACKAGE_NAME}

%changelog
* $(LC_ALL=C date -u "+%a %b %d %Y") Tyan Ruslan <teanrus@gmail.com> - ${APP_VERSION}-${PACKAGE_RELEASE}
- Release for RPM-based distributions (РЕД ОС 7.3/8+)
EOF

# Сборка RPM
mkdir -p "$OUTPUT_DIR"
rpmbuild -bb \
    --define "_topdir $BUILD_DIR" \
    "$BUILD_DIR/SPECS/${PACKAGE_NAME}.spec" \
    2>&1 | tail -30

# Копируем RPM в dist/packages
RPM_FILE="$BUILD_DIR/RPMS/noarch/${PACKAGE_NAME}-${APP_VERSION}-${PACKAGE_RELEASE}.noarch.rpm"
if [ -f "$RPM_FILE" ]; then
    RPM_OUT="$OUTPUT_DIR/${PACKAGE_NAME}-${APP_VERSION}-${PACKAGE_RELEASE}.noarch.rpm"
    cp "$RPM_FILE" "$RPM_OUT"

    # Контрольная сумма для собранного пакета
    CHECKSUM_FILE="${RPM_OUT}.sha256"
    ( cd "$OUTPUT_DIR" && sha256sum "$(basename "$RPM_OUT")" > "$(basename "$CHECKSUM_FILE")" )

    echo ""
    echo "Готово: ${RPM_OUT}"
    echo "SHA256: ${CHECKSUM_FILE}"
else
    echo ""
    echo "RPM не найден. Доступные файлы:"
    find "$BUILD_DIR" -name "*.rpm" 2>/dev/null || true
    exit 1
fi
