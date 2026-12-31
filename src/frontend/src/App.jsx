import React, { useState, useEffect } from 'react';
import DeviceList from './components/DeviceList';
import AliasForm from './components/AliasForm';
import Diagnostics from './components/Diagnostics';
import LogViewer from './components/LogViewer';
import api from './services/api';

function App() {
  const [activeTab, setActiveTab] = useState('devices');
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [lastRefresh, setLastRefresh] = useState(null);
  const [appVersion, setAppVersion] = useState('');

  const refreshDevices = async () => {
    setLoading(true);
    try {
      const result = await api.refreshDevices();
      setDevices(result.devices || []);
      setLastRefresh(new Date());
    } catch (err) {
      console.error('Failed to refresh devices:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshDevices();
  }, []);

  useEffect(() => {
    api.getHealth().then(data => {
      if (data.version) setAppVersion(data.version);
    }).catch(() => {});
  }, []);

  const tabs = [
    { id: 'devices', label: 'Устройства', icon: '🔌' },
    { id: 'alias', label: 'Псевдонимы', icon: '🏷️' },
    { id: 'diagnose', label: 'Диагностика', icon: '🔍' },
    { id: 'logs', label: 'Логи', icon: '📋' },
  ];

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-content header-brand">
          <img
            src="/devicealias-fix-icon.svg"
            alt="DeviceAlias-Fix"
            className="app-logo"
          />
          <div>
            <h1>DeviceAlias-Fix</h1>
            <p className="header-subtitle">
              Назначение постоянных псевдонимов USB-устройствам
            </p>
          </div>
        </div>
        <button
          className="btn btn-primary btn-sm"
          onClick={refreshDevices}
          disabled={loading}
        >
          {loading ? '⏳' : '🔄'} Обновить
        </button>
      </header>

      <nav className="tabs">
        {tabs.map(tab => (
          <button
            key={tab.id}
            className={`tab ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            <span className="tab-icon">{tab.icon}</span>
            {tab.label}
          </button>
        ))}
      </nav>

      <main className="content">
        {activeTab === 'devices' && (
          <DeviceList
            devices={devices}
            loading={loading}
            lastRefresh={lastRefresh}
            onRefresh={refreshDevices}
          />
        )}
        {activeTab === 'alias' && <AliasForm />}
        {activeTab === 'diagnose' && <Diagnostics />}
        {activeTab === 'logs' && <LogViewer />}
      </main>

      <footer className="app-footer">
        <p>DeviceAlias-Fix v{appVersion} — Astra Linux</p>
      </footer>
    </div>
  );
}

export default App;
