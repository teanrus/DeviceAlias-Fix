import React, { useState, useEffect } from 'react';
import api from '../services/api';

const KIND_LABELS = {
  udev: 'udev-правило',
  sane: 'SANE-алиас',
  pseudonym: 'список псевдонимов',
};

const TYPE_ICONS = {
  scanner: '📠',
  printer: '🖨️',
  storage: '💾',
  serial: '🔌',
  usb: '🔗',
};

/**
 * AliasForm — Форма назначения псевдонимов
 */
function AliasForm() {
  const [devices, setDevices] = useState([]);
  const [staleAliases, setStaleAliases] = useState([]);
  const [staleLoading, setStaleLoading] = useState(false);
  const [selectedDevice, setSelectedDevice] = useState('');
  const [aliasName, setAliasName] = useState('auto');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [validation, setValidation] = useState('');

  useEffect(() => {
    loadDevices();
    loadStaleAliases();
  }, []);

  const loadDevices = async () => {
    try {
      const data = await api.getDevices();
      setDevices(data.devices || []);
    } catch (err) {
      console.error('Failed to load devices:', err);
    }
  };

  const loadStaleAliases = async () => {
    try {
      const data = await api.getStaleAliases();
      setStaleAliases(data.stale || []);
    } catch (err) {
      console.error('Failed to load stale aliases:', err);
    }
  };

  const handleDeleteStale = async (item) => {
    const kindLabel = KIND_LABELS[item.kind] || item.kind;
    if (!confirm(`Удалить псевдоним ${item.alias} (${kindLabel})?`)) return;

    setStaleLoading(true);
    try {
      const data = await api.deleteAlias(item.alias, item.kind);
      setResult({ type: 'success', message: data.message });
      loadDevices();
      await loadStaleAliases();
    } catch (err) {
      setResult({ type: 'error', message: err.message });
    } finally {
      setStaleLoading(false);
    }
  };

  const handleCleanupStale = async () => {
    if (staleAliases.length === 0) return;
    if (!confirm(`Удалить все устаревшие псевдонимы (${staleAliases.length})?`)) return;

    setStaleLoading(true);
    try {
      const data = await api.cleanupStaleAliases();
      const removedCount = data.removed ? data.removed.length : 0;
      const errorCount = data.errors ? data.errors.length : 0;
      setResult(errorCount > 0
        ? { type: 'error', message: `Удалено: ${removedCount}, ошибок: ${errorCount}` }
        : { type: 'success', message: `Удалено устаревших псевдонимов: ${removedCount}` });
      setStaleAliases(data.remaining || []);
      loadDevices();
    } catch (err) {
      setResult({ type: 'error', message: err.message });
    } finally {
      setStaleLoading(false);
    }
  };

  const validateAlias = (name) => {
    if (name.toLowerCase() === 'auto') {
      setValidation('');
      return;
    }
    const regex = /^[A-Z0-9_]{3,32}$/;
    if (!regex.test(name.toUpperCase())) {
      setValidation('Только латиница, цифры, подчёркивание. 3–32 символа.');
    } else {
      setValidation('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!selectedDevice) {
      setResult({ type: 'error', message: 'Выберите устройство' });
      return;
    }

    if (aliasName.toLowerCase() !== 'auto' && !/^[A-Za-z0-9_]{3,32}$/.test(aliasName)) {
      setResult({ type: 'error', message: 'Недопустимое имя псевдонима' });
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const isAuto = aliasName.trim().toLowerCase() === 'auto';
      const data = isAuto
        ? await api.assignAlias(selectedDevice, 'auto')
        : await api.manualAssign(selectedDevice, aliasName);
      setResult({ type: 'success', message: data.message });
      setAliasName('auto');
      loadDevices();
    } catch (err) {
      setResult({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  };

  const availableDevices = devices.filter(d => !d.hasAlias);

  return (
    <div>
      <div className="card">
        <h2 className="card-title">Назначение псевдонима</h2>
        <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.9rem', marginBottom: '20px' }}>
          Выберите устройство и введите имя псевдонима для постоянного доступа
        </p>

        {result && (
          <div className={`alert alert-${result.type}`}>
            {result.message}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Устройство</label>
            <select
              className="form-select"
              value={selectedDevice}
              onChange={(e) => setSelectedDevice(e.target.value)}
              required
            >
              <option value="">— Выберите устройство —</option>
              {availableDevices.length === 0 ? (
                <option disabled>Нет доступных устройств</option>
              ) : (
                availableDevices.map(device => (
                  <option key={device.id} value={device.id}>
                    {device.name || 'Без имени'} ({TYPE_ICONS[device.type] || '🔗'} {device.uri})
                  </option>
                ))
              )}
            </select>
            <div className="form-hint">
              Доступно устройств: {availableDevices.length}
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Имя псевдонима</label>
            <input
              type="text"
              className="form-input"
              placeholder="auto — автоматическое назначение"
              value={aliasName}
              onChange={(e) => {
                const value = e.target.value;
                const next = value.toLowerCase() === 'auto' ? 'auto' : value.toUpperCase();
                setAliasName(next);
                validateAlias(next);
              }}
              maxLength={32}
              pattern="([Aa][Uu][Tt][Oo]|[A-Za-z0-9_]{3,32})"
              required
            />
            <div className="form-hint">
              Латиница, цифры, подчёркивание. 3–32 символа. «auto» — автоматически.
            </div>
            {validation && (
              <div className="form-hint" style={{ color: 'var(--color-error)' }}>
                ⚠ {validation}
              </div>
            )}
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={loading || !selectedDevice || !!validation}
          >
            {loading ? '⏳ Назначение...' : '🏷️ Назначить псевдоним'}
          </button>
        </form>
      </div>

      {/* Уже назначенные псевдонимы */}
      {devices.filter(d => d.hasAlias).length > 0 && (
        <div className="card">
          <h2 className="card-title">Назначенные псевдонимы</h2>
          <div style={{ marginTop: '12px' }}>
            {devices.filter(d => d.hasAlias).map(device => (
              <div key={device.id} style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '10px 0',
                borderBottom: '1px solid var(--color-border)',
              }}>
                <div>
                  <div style={{ fontWeight: 500 }}>{device.name || 'Без имени'}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                    {device.uri}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="badge badge-alias">✓ {device.alias}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Устаревшие / недействительные псевдонимы */}
      {staleAliases.length > 0 && (
        <div className="card">
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            marginBottom: '12px',
          }}>
            <div>
              <h2 className="card-title">Устаревшие псевдонимы</h2>
              <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.85rem', marginTop: '4px' }}>
                Правила и алиасы, для которых устройство не найдено. Их можно удалить.
              </p>
            </div>
            <button
              className="btn btn-danger btn-sm"
              onClick={handleCleanupStale}
              disabled={staleLoading}
            >
              {staleLoading ? '⏳' : '🗑'} Удалить все ({staleAliases.length})
            </button>
          </div>
          {staleAliases.map(item => (
            <div
              key={`${item.kind}-${item.name}`}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                padding: '10px 0',
                borderBottom: '1px solid var(--color-border)',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span className="badge badge-alias">⚠ {item.alias}</span>
                  <span style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>
                    {KIND_LABELS[item.kind] || item.kind}
                  </span>
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)', marginTop: '4px' }}>
                  {item.reason}{item.uri ? ` · ${item.uri}` : ''}
                </div>
              </div>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => handleDeleteStale(item)}
                disabled={staleLoading}
              >
                Удалить
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default AliasForm;
