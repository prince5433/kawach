// @vitest-environment jsdom
import { afterEach, it, expect, vi } from 'vitest';
import { render, screen, act, fireEvent, cleanup } from '@testing-library/react';
import Print from './Print';
import axios from 'axios';

const mocks = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock('axios', () => ({ default: { get: vi.fn() } }));
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.navigate, useParams: () => ({ fileId: 'file-1' }) }));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn() } }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear(); });

it('returns to the dashboard through React after printing and retains the token', async () => {
  mocks.navigate.mockClear();
  localStorage.setItem('token', 'existing-token');
  axios.get.mockResolvedValue({ data: new Blob(['image-bytes'], { type: 'image/png' }), headers: { 'x-document-name': 'sample.png' } });
  vi.stubGlobal('URL', Object.assign(class extends URL {}, {
    createObjectURL: vi.fn(() => 'blob:local-document'), revokeObjectURL: vi.fn(),
  }));
  const events = new EventTarget();
  const popup = { document: document.implementation.createHTMLDocument(), closed: false,
    close: vi.fn(), focus: vi.fn(), print: vi.fn(), addEventListener: events.addEventListener.bind(events) };
  vi.spyOn(window, 'open').mockReturnValue(popup);
  await act(async () => { render(<Print />); });
  fireEvent.click(screen.getByRole('button', { name: 'Print Document' }));
  act(() => { popup.document.querySelector('img').dispatchEvent(new Event('load')); });
  expect(popup.print).toHaveBeenCalledTimes(1);
  expect(mocks.navigate).not.toHaveBeenCalled();
  act(() => { events.dispatchEvent(new Event('afterprint')); });
  expect(popup.close).toHaveBeenCalledTimes(1);
  expect(mocks.navigate).toHaveBeenCalledWith('/dashboard');
  expect(localStorage.getItem('token')).toBe('existing-token');
});

it('keeps the loaded copy available when print popups are blocked', async () => {
  mocks.navigate.mockClear();
  axios.get.mockResolvedValue({ data: new Blob(['image'], { type: 'image/png' }), headers: {} });
  vi.stubGlobal('URL', Object.assign(class extends URL {}, {
    createObjectURL: vi.fn(() => 'blob:local-document'), revokeObjectURL: vi.fn(),
  }));
  vi.spyOn(window, 'open').mockReturnValue(null);
  await act(async () => { render(<Print />); });
  fireEvent.click(screen.getByRole('button', { name: 'Print Document' }));
  expect(mocks.navigate).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Print Document' })).toBeTruthy();
  expect(axios.get).toHaveBeenCalledTimes(1);
});

it('opens PDFs directly in the native viewer without an embedded frame or another API request', async () => {
  axios.get.mockResolvedValue({ data: new Blob(['%PDF-test'], { type: 'application/pdf' }), headers: {} });
  vi.stubGlobal('URL', Object.assign(class extends URL {}, {
    createObjectURL: vi.fn(() => 'blob:pdf-document'), revokeObjectURL: vi.fn(),
  }));
  mocks.navigate.mockClear();
  const popup = { opener: window };
  vi.spyOn(window, 'open').mockReturnValue(popup);
  await act(async () => { render(<Print />); });
  const button = screen.getByRole('button', { name: 'Open PDF to Print' });
  fireEvent.click(button);
  expect(window.open).toHaveBeenCalledWith('blob:pdf-document', '_blank');
  expect(popup.opener).toBeNull();
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  expect(mocks.navigate).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(axios.get).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/choose Print from the PDF viewer/)).toBeTruthy();
});

it('keeps a PDF available to retry when its viewer popup is blocked', async () => {
  mocks.navigate.mockClear();
  axios.get.mockResolvedValue({ data: new Blob(['%PDF-test'], { type: 'application/pdf' }), headers: {} });
  vi.stubGlobal('URL', Object.assign(class extends URL {}, {
    createObjectURL: vi.fn(() => 'blob:pdf-document'), revokeObjectURL: vi.fn(),
  }));
  vi.spyOn(window, 'open').mockReturnValue(null);
  await act(async () => { render(<Print />); });
  fireEvent.click(screen.getByRole('button', { name: 'Open PDF to Print' }));
  expect(mocks.navigate).not.toHaveBeenCalled();
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  expect(axios.get).toHaveBeenCalledTimes(1);
});

it('shows an already-accessed message instead of redirecting a replay to login', async () => {
  mocks.navigate.mockClear();
  axios.get.mockRejectedValue({ response: { status: 410 } });
  await act(async () => { render(<Print />); });
  expect(screen.getByRole('alert').textContent).toContain('already been accessed');
  expect(screen.queryByRole('button', { name: 'Print Document' })).toBeNull();
  expect(mocks.navigate).not.toHaveBeenCalled();
});

it.each([400, 401])('shows sign-in instructions for an unauthenticated phone (HTTP %s)', async status => {
  mocks.navigate.mockClear();
  axios.get.mockRejectedValue({ response: { status } });
  await act(async () => { render(<Print />); });
  expect(screen.getByText('Sign in to open this document')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain('fresh QR code');
  expect(screen.getByRole('alert').textContent).not.toContain('check your connection');
  expect(screen.queryByRole('button', { name: 'Print Document' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(mocks.navigate).toHaveBeenCalledWith('/login');
});
