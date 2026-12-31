import React, { useState, useEffect, useRef } from 'react';
import api from '../services/api';

/**
 * LogViewer — Просмотр логов
 */
function LogViewer() {
  const [logs, setLogs] = useState('');
  const [totalLines, setTotalLines] = useState(0);
  const [loading, setLoading] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const logRef = useRef(null);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const data = await api.getLogs(200);
      setLogs(data.logs || '');
      setTotalLines(data.totalLines || 0);
    } catch (err) {
      console.error('Failed to fetch logs:', err);
      setLogs('Ошибка загрузки логов');
    } finally {
      setLoading(false);
    }
  };

  const clearLogs = async () => {
    if (!confirm('Очистить логи?')) return;
    try {
      await api.clearLogs();
      setLogs('');
      setTotalLines(0);
    } catch (err) {
      console.error('Failed to clear logs:', err);
    }
  };

  useEffect(() => {
    fetchLogs();
    const interval = setInterval(fetchLogs, 10000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (autoScroll && logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [logs, autoScroll]);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <div>
          <h2 className="card-title">Логи</h2>
          <span style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)' }}>
            Всего строк: {totalLines}
          </span>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <label style={{ fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
            />
            Автопрокрутка
          </label>
          <button className="btn btn-outline btn-sm" onClick={fetchLogs} disabled={loading}>
            🔄 Обновить
          </button>
          <button className="btn btn-danger btn-sm" onClick={clearLogs}>
            🗑 Очистить
          </button>
        </div>
      </div>

      <div className="log-viewer" ref={logRef}>
        {loading ? '⏳ Загрузка...' : logs || 'Логи пусты'}
      </div>
    </div>
  );
}

export default LogViewer;
