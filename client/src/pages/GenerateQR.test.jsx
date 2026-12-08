// @vitest-environment jsdom
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import GenerateQR from './GenerateQR';
import axios from 'axios';

vi.mock('axios', () => ({ default: { get: vi.fn(), delete: vi.fn() } }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ fileId: 'file-1', logout: vi.fn() }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('../components/Animate', () => ({ default: () => null }));
vi.mock('react-hot-toast', () => ({ toast: { success: vi.fn(), error: vi.fn() }, Toaster: () => null }));

async function showQR(remaining = 20000) {
  axios.get.mockResolvedValue({ data: { success: true, qrCode: 'data:image/png;base64,test',
    fileName: 'test.pdf', printUrl: 'http://localhost:5173/print/file-1', uploadDate: new Date().toISOString(),
    expiresAt: new Date(Date.now() + remaining).toISOString(), serverTime: new Date().toISOString() } });
  render(<GenerateQR />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Generate QR Code' })); });
}

describe('QR expiry', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-07T12:00:00Z')); vi.clearAllMocks(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('hides exactly at 20 seconds while cloud deletion remains pending', async () => {
    axios.delete.mockImplementation(() => new Promise(() => {}));
    await showQR();
    expect(screen.getByAltText('QR Code')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open print page' }).getAttribute('href')).toBe('http://localhost:5173/print/file-1');
    act(() => { vi.advanceTimersByTime(19800); });
    expect(screen.getByAltText('QR Code')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.queryByAltText('QR Code')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open print page' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Expired' }).disabled).toBe(true);
    expect(axios.delete).toHaveBeenCalledTimes(1);
    const requestsAtExpiry = axios.get.mock.calls.length;
    act(() => { vi.advanceTimersByTime(10000); });
    expect(axios.delete).toHaveBeenCalledTimes(1);
    expect(axios.get).toHaveBeenCalledTimes(requestsAtExpiry);
  });

  it('stays hidden if cleanup fails and exposes a retry', async () => {
    axios.delete.mockRejectedValue(new Error('ECONNRESET'));
    await showQR();
    await act(async () => { vi.advanceTimersByTime(20000); });
    expect(screen.queryByAltText('QR Code')).toBeNull();
    expect(screen.getByRole('button', { name: 'Retry file deletion' })).toBeTruthy();
    axios.delete.mockResolvedValue({ data: { success: true } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry file deletion' })); });
    expect(screen.queryByAltText('QR Code')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('uses the existing server deadline instead of resetting to 20 seconds', async () => {
    axios.delete.mockResolvedValue({});
    await showQR(3000);
    expect(screen.getByText('3s')).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(screen.queryByAltText('QR Code')).toBeNull();
  });

  it('expires immediately on returning to a suspended background tab', async () => {
    axios.delete.mockResolvedValue({});
    await showQR();
    vi.setSystemTime(new Date(Date.now() + 60000));
    await act(async () => { fireEvent(document, new Event('visibilitychange')); });
    expect(screen.queryByAltText('QR Code')).toBeNull();
  });

  it('stops the timer and hides both QR and link as soon as access is reported', async () => {
    axios.delete.mockResolvedValue({ data: { success: true } });
    await showQR();
    axios.get.mockResolvedValue({ data: { success: true, status: 'accessed' } });
    await act(async () => { vi.advanceTimersByTime(750); });
    expect(screen.getByText('Document accessed')).toBeTruthy();
    expect(screen.queryByAltText('QR Code')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open print page' })).toBeNull();
    expect(screen.queryByText('Time Remaining')).toBeNull();
    expect(screen.getByRole('button', { name: 'Accessed' }).disabled).toBe(true);
    expect(axios.delete).toHaveBeenCalledTimes(1);
    await act(async () => { vi.advanceTimersByTime(20000); });
    expect(screen.getByText('Document accessed')).toBeTruthy();
    expect(axios.delete).toHaveBeenCalledTimes(1);
  });

  it('does not reactivate an accessed QR if cloud cleanup fails', async () => {
    axios.delete.mockRejectedValue(new Error('Cloud unavailable'));
    await showQR();
    axios.get.mockResolvedValue({ data: { success: true, status: 'accessed' } });
    await act(async () => { vi.advanceTimersByTime(750); });
    expect(screen.getByText('Document accessed')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Accessed' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Retry file deletion' })).toBeTruthy();
    expect(screen.queryByAltText('QR Code')).toBeNull();
  });
});
