// @vitest-environment jsdom
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Home from './Home';

const mocks = vi.hoisted(() => ({ session: { user: null, loading: false, logout: vi.fn() } }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => mocks.session }));
vi.mock('../components/Animate', () => ({ default: () => null }));
vi.mock('gsap', () => ({ default: { timeline: () => ({ fromTo: vi.fn() }) } }));
beforeEach(() => { mocks.session.user = null; mocks.session.loading = false; mocks.session.logout.mockClear(); });
afterEach(cleanup);

it('shows login and signup navigation when logged out', () => {
  render(<MemoryRouter><Home /></MemoryRouter>);
  const account = within(screen.getByRole('navigation', { name: 'Account' }));
  expect(account.getByRole('link', { name: 'Login' }).getAttribute('href')).toBe('/login');
  expect(account.getByRole('link', { name: 'Sign up' }).getAttribute('href')).toBe('/signup');
  expect(account.queryByRole('button', { name: 'Logout' })).toBeNull();
});

it('shows dashboard and a working logout action for an authenticated user', () => {
  mocks.session.user = { email: 'owner@example.com' };
  render(<MemoryRouter><Home /></MemoryRouter>);
  const account = within(screen.getByRole('navigation', { name: 'Account' }));
  expect(account.getByRole('link', { name: 'Dashboard' }).getAttribute('href')).toBe('/dashboard');
  expect(screen.getByRole('link', { name: 'Go to dashboard' })).toBeTruthy();
  expect(account.queryByRole('link', { name: 'Login' })).toBeNull();
  fireEvent.click(account.getByRole('button', { name: 'Logout' }));
  expect(mocks.session.logout).toHaveBeenCalledTimes(1);
});

it('replaces session loading with account controls once restoration completes', () => {
  mocks.session.loading = true;
  const view = render(<MemoryRouter><Home /></MemoryRouter>);
  expect(screen.getByRole('status').textContent).toContain('Restoring session');
  expect(screen.queryByRole('link', { name: 'Login' })).toBeNull();
  mocks.session.loading = false;
  mocks.session.user = { email: 'owner@example.com' };
  view.rerender(<MemoryRouter><Home /></MemoryRouter>);
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByRole('button', { name: 'Logout' })).toBeTruthy();
});
