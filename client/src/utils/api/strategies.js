import { request } from './request.js';

export const listStrategies = (signal) => request('/api/strategies', { signal });
export const getStrategy = (id, signal) => request(`/api/strategies/${id}`, { signal });
export const createStrategy = (document) => request('/api/strategies', { method: 'POST', body: document });
export const updateStrategy = (id, document) => request(`/api/strategies/${id}`, { method: 'PUT', body: document });
export const deleteStrategy = (id) => request(`/api/strategies/${id}`, { method: 'DELETE' });
export const startStrategy = (id) => request(`/api/strategies/${id}/start`, { method: 'POST' });

/** Check a draft without saving. Returns { valid, errors }. */
export const validateStrategy = (document, signal) =>
  request('/api/strategies/validate', { method: 'POST', body: document, signal });
