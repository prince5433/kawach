// @vitest-environment jsdom
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';
import { AuthProvider, useAuth } from './AuthContext';
import axios from 'axios';

vi.mock('axios', () => ({ default: { get: vi.fn() } }));
function Session() {
  const { user, loading } = useAuth();
  return <p>{loading ? 'Restoring' : user?.email || 'Logged out'}</p>;
}
beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); });
afterEach(cleanup);

it('restores an existing login on a new page load', async () => {
  localStorage.setItem('token', 'existing-token');
  let complete;
  axios.get.mockImplementation(() => new Promise(resolve => { complete = resolve; }));
  render(<AuthProvider><Session /></AuthProvider>);
  expect(screen.getByText('Restoring')).toBeTruthy();
  await act(async () => { complete({ data: { success: true, user: { email: 'owner@example.com' } } }); });
  expect(screen.getByText('owner@example.com')).toBeTruthy();
  expect(localStorage.getItem('token')).toBe('existing-token');
  expect(axios.get).toHaveBeenCalledWith('/api/v1/auth/me', { headers: { Authorization: 'Bearer existing-token' } });
});

it('removes a token rejected by the backend', async () => {
  localStorage.setItem('token', 'expired-token');
  axios.get.mockRejectedValue({ response: { status: 401 } });
  await act(async () => { render(<AuthProvider><Session /></AuthProvider>); });
  expect(screen.getByText('Logged out')).toBeTruthy();
  expect(localStorage.getItem('token')).toBeNull();
});

it('preserves the token when session restoration has a temporary network failure', async () => {
  localStorage.setItem('token', 'existing-token');
  axios.get.mockRejectedValue(new Error('Network Error'));
  await act(async () => { render(<AuthProvider><Session /></AuthProvider>); });
  expect(localStorage.getItem('token')).toBe('existing-token');
});
