// @vitest-environment jsdom
import { afterEach, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import Login from './Login';
import axios from 'axios';

const mocks = vi.hoisted(() => ({ error: vi.fn(), login: vi.fn(), navigate: vi.fn() }));
vi.mock('axios', () => ({ default: { post: vi.fn() } }));
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.navigate, Link: ({ children }) => <span>{children}</span> }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ login: mocks.login }) }));
vi.mock('../components/Animate', () => ({ default: () => null }));
vi.mock('react-hot-toast', () => ({ default: { error: mocks.error, success: vi.fn() } }));
vi.mock('gsap', () => ({ default: { timeline: () => ({ fromTo: vi.fn() }) } }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it.each([
  [{ response: { status: 401, data: { message: 'Wrong password. Please try again.' } } }, 'Wrong password. Please try again.'],
  [new Error('Network Error'), 'Unable to sign in. Check your connection and try again.'],
])('shows the specific login error or connection fallback', async (error, expected) => {
  axios.post.mockRejectedValue(error);
  const { container } = render(<Login />);
  fireEvent.change(screen.getByPlaceholderText('Email address'), { target: { value: 'owner@example.com' } });
  fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'wrong-password' } });
  await act(async () => { fireEvent.submit(container.querySelector('form')); });
  expect(mocks.error).toHaveBeenCalledWith(expected, { position: 'top-center' });
  expect(mocks.login).not.toHaveBeenCalled();
  expect(mocks.navigate).not.toHaveBeenCalled();
});
