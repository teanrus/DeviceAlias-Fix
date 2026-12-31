import React, { useState } from 'react';
import api from '../services/api';

const TYPE_META = {
  scanner: { label: '📠 Сканер', cls: 'scanner' },
  printer: { label: '🖨️ Принтер', cls: 'printer' },
  storage: { label: '💾 Накопитель', cls: 'storage' },
  serial: { label: '🔌 UART/USB', cls: 'serial' },
  usb: { label: '🔗 USB', cls: 'usb' },
};

/**
 * DeviceList — Отображение списка устройств
 */
function DeviceList({ devices, loading, lastRefresh, onRefresh }) {
  const [actionResult, setActionResult] = useState(null);
  const [removingId, setRemovingId] = useState(null);

  const handleRemove = async (deviceId) => {
    if (!confirm('Удалить псевдоним этого устройства?')) return;

    setRemovingId(deviceId);
    try {
      const result = await api.removeAlias(deviceId);
      setActionResult({ type: 'success', message: result.message });
      onRefresh();
    } catch (err) {
      setActionResult({ type: 'error', message: err.message });
    } finally {
      setRemovingId(null);
    }
  };

  if (loading) {
    return <div className="loading-spinner">⏳ Загрузка устройств...</div>;
  }

  if (devices.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">🔌</div>
        <div className="empty-state-text">Устройства не найдены</div>
        <div className="empty-state-hint">
          Подключите сканер или принтер и нажмите «Обновить»
        </div>
      </div>
    );
  }

  return (
    <div>
      {actionResult && (
        <div className={`alert alert-${actionResult.type}`}>
          {actionResult.message}
        </div>
      )}

      {lastRefresh && (
        <p style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', marginBottom: '16px' }}>
          Обновлено: {lastRefresh.toLocaleTimeString('ru-RU')}
        </p>
      )}

      <div className="device-grid">
        {devices.map(device => {
          const typeMeta = TYPE_META[device.type] || { label: device.type, cls: 'usb' };
          return (
          <div key={device.id} className="device-card">
            <div className="device-card-header">
              <span className="device-name">{device.name || 'Без имени'}</span>
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                <span className={`badge badge-${typeMeta.cls}`}>
                  {typeMeta.label}
                </span>
                {device.hasAlias && (
                  <span className="badge badge-alias">✓ {device.alias}</span>
                )}
              </div>
            </div>

            <div className="device-info">
              <div className="device-info-row">
                <span className="device-info-label">URI</span>
                <span className="device-info-value">{device.uri}</span>
              </div>
              {device.devicePath && (
                <div className="device-info-row">
                  <span className="device-info-label">Путь</span>
                  <span className="device-info-value">{device.devicePath}</span>
                </div>
              )}
              {device.vid && (
                <div className="device-info-row">
                  <span className="device-info-label">VID/PID</span>
                  <span className="device-info-value">
                    {device.vid}:{device.pid}
                  </span>
                </div>
              )}
              {device.serial && (
                <div className="device-info-row">
                  <span className="device-info-label">Серийный №</span>
                  <span className="device-info-value">{device.serial}</span>
                </div>
              )}
              {device.hasAlias && (
                <div className="device-info-row">
                  <span className="device-info-label">Псевдоним</span>
                  <span className="device-info-value">{device.alias}</span>
                </div>
              )}
            </div>

            <div className="device-actions">
              <button
                className="btn btn-outline btn-sm"
                onClick={() => onRefresh()}
              >
                🔄 Обновить
              </button>
              {device.hasAlias && (
                <button
                  className="btn btn-danger btn-sm"
                  onClick={() => handleRemove(device.id)}
                  disabled={removingId === device.id}
                >
                  ✕ Удалить псевдоним
                </button>
              )}
            </div>
          </div>
          );
        })}
      </div>
    </div>
  );
}

export default DeviceList;
