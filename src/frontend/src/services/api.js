/**
 * api.js — HTTP-клиент к бэкенду
 */

const BASE_URL = '/api';

/**
 * Выполняет запрос к API
 * @param {string} endpoint
 * @param {object} [options]
 * @returns {Promise<any>}
 */
async function request(endpoint, options = {}) {
  const url = `${BASE_URL}${endpoint}`;
  const config = {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  };

  if (config.body && typeof config.body === 'object') {
    config.body = JSON.stringify(config.body);
  }

  const response = await fetch(url, config);
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || `HTTP ${response.status}`);
  }

  return data;
}

const api = {
  // Devices
  getDevices: () => request('/devices'),
  getDevice: (id) => request(`/devices/${id}`),
  refreshDevices: () => request('/devices/refresh', { method: 'POST' }),

  // Aliases
  assignAlias: (deviceId, aliasName) =>
    request('/alias/assign', {
      method: 'POST',
      body: { deviceId, aliasName },
    }),
  removeAlias: (deviceId) =>
    request('/alias/remove', {
      method: 'POST',
      body: { deviceId },
    }),
  manualAssign: (deviceId, aliasName) =>
    request('/alias/manual', {
      method: 'POST',
      body: { deviceId, aliasName },
    }),
  renameAlias: (deviceId, aliasName) =>
    request('/alias/rename', {
      method: 'POST',
      body: { deviceId, aliasName },
    }),
  listAliases: () => request('/alias/list'),
  getStaleAliases: () => request('/alias/stale'),
  cleanupStaleAliases: () =>
    request('/alias/cleanup', { method: 'POST' }),
  deleteAlias: (alias, kind) =>
    request('/alias/delete', {
      method: 'POST',
      body: { alias, kind },
    }),

  // Profiles
  getProfiles: () => request('/profiles'),
  getProfile: (id) => request(`/profiles/${id}`),
  createProfile: (data) =>
    request('/profiles', { method: 'POST', body: data }),
  updateProfile: (id, data) =>
    request(`/profiles/${id}`, { method: 'PUT', body: data }),
  deleteProfile: (id) =>
    request(`/profiles/${id}`, { method: 'DELETE' }),
  applyProfile: (id) =>
    request(`/profiles/${id}/apply`, { method: 'POST' }),

  // Diagnose
  diagnose: () => request('/diagnose'),

  // Health
  getHealth: () => request('/health'),

  // Logs
  getLogs: (lines = 100) => request(`/logs?lines=${lines}`),
  clearLogs: () => request('/logs/clear', { method: 'POST' }),
};

export default api;
