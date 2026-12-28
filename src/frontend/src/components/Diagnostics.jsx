import React, { useState, useEffect } from 'react';
import api from '../services/api';

/**
 * Diagnostics — Диагностика системы
 */
function Diagnostics() {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);

  const runDiagnosis = async () => {
    setLoading(true);
    try {
      const data = await api.diagnose();
      setReport(data);
    } catch (err) {
      console.error('Diagnosis failed:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runDiagnosis();
  }, []);

  if (loading) {
    return <div className="loading-spinner">⏳ Диагностика...</div>;
  }

  if (!report) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon">🔍</div>
        <div className="empty-state-text">Диагностика не выполнена</div>
        <button className="btn btn-primary" onClick={runDiagnosis}>
          Запустить диагностику
        </button>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h2 className="card-title">Диагностика системы</h2>
        <button className="btn btn-outline btn-sm" onClick={runDiagnosis}>
          🔄 Обновить
        </button>
      </div>

      {/* Информация о системе */}
      <div className="card">
        <h3 className="card-title">Система</h3>
        <div style={{ marginTop: '12px' }}>
          <div className="diag-item">
            <span>Дистрибутив</span>
            <span style={{ fontFamily: 'monospace', fontWeight: 500 }}>
              {report.system.distro.name} {report.system.distro.version || ''}
            </span>
          </div>
          <div className="diag-item">
            <span>Тип пакетов</span>
            <span style={{ fontFamily: 'monospace' }}>
              {report.system.distro.packageType.toUpperCase()}
            </span>
          </div>
          <div className="diag-item">
            <span>Права root</span>
            <span className={`diag-status ${report.system.rootAccess.granted ? 'ok' : 'fail'}`}>
              {report.system.rootAccess.granted ? '✓ Получены' : '✕ Требуются'}
            </span>
          </div>
        </div>
      </div>

      {/* Зависимости */}
      <div className="card">
        <h3 className="card-title">Зависимости</h3>
        <div style={{ marginTop: '12px' }}>
          {report.system.dependencies.dependencies.map((dep, i) => (
            <div key={i} className="diag-item">
              <span>
                {dep.name}
                {dep.version && (
                  <span style={{ color: 'var(--color-text-secondary)', fontSize: '0.8rem' }}>
                    {' '}({dep.version})
                  </span>
                )}
              </span>
              <span className={`diag-status ${dep.installed ? 'ok' : 'fail'}`}>
                {dep.installed ? '✓' : '✕'} {dep.message}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Устройства */}
      <div className="card">
        <h3 className="card-title">Устройства</h3>
        <div style={{ marginTop: '12px' }}>
          <div className="diag-item">
            <span>USB-устройства</span>
            <span style={{ fontWeight: 600 }}>{report.devices.totalUsb}</span>
          </div>
          <div className="diag-item">
            <span>Сканеры</span>
            <span style={{ fontWeight: 600 }}>{report.devices.scanners}</span>
          </div>
          <div className="diag-item">
            <span>Принтеры</span>
            <span style={{ fontWeight: 600 }}>{report.devices.printers}</span>
          </div>
          <div className="diag-item">
            <span>Псевдонимов</span>
            <span style={{ fontWeight: 600 }}>{report.aliases.totalPseudonyms}</span>
          </div>
        </div>
      </div>

      {/* Рекомендации */}
      {report.recommendations && report.recommendations.length > 0 && (
        <div className="card">
          <h3 className="card-title">Рекомендации</h3>
          <div className="recommendations" style={{ marginTop: '12px' }}>
            {report.recommendations.map((rec, i) => (
              <div key={i} className="recommendation-item">
                <span>⚠️</span>
                <span>{rec}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default Diagnostics;
