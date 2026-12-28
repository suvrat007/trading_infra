import { request } from './request.js';

const post = (path, body = {}) => request(path, { method: 'POST', body });

export const fetchStrategyStatus = () => request('/api/strategy/status');
export const startStrategyRequest = (name, params) => post('/api/strategy/start', { name, params });
export const stopStrategyRequest = () => post('/api/strategy/stop');

export const fetchBalance = () => request('/api/balance');
export const fetchPositions = () => request('/api/positions');
export const fetchTrades = (limit = 200) => request(`/api/trades?limit=${limit}`);
