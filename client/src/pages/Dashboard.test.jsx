// @vitest-environment jsdom
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import Dashboard from './Dashboard';
import axios from 'axios';

const mocks = vi.hoisted(() => ({ navigate: vi.fn(), setFile: vi.fn(), error: vi.fn() }));
vi.mock('axios', () => ({ default: { post: vi.fn() } }));
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: {}, logout: vi.fn(), setFile: mocks.setFile }) }));
vi.mock('../components/Animate', () => ({ default: () => null }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: mocks.error } }));
vi.mock('gsap', () => ({ gsap: { fromTo: vi.fn() } }));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

it('blocks duplicate submissions and navigation while a document is uploading', async () => {
  let complete;
  axios.post.mockImplementation(() => new Promise(resolve => { complete = resolve; }));
  const { container } = render(<Dashboard />);
  const input = container.querySelector('input[type="file"]');
  fireEvent.change(input, { target: { files: [new File(['sample'], 'sample.png')] } });
  const button = screen.getByRole('button', { name: /Uploading/ });
  expect(button.disabled).toBe(true);
  fireEvent.drop(container.querySelector('.border-dashed'), { dataTransfer: { files: [new File(['second'], 'second.png')] } });
  fireEvent.click(button);
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(mocks.navigate).not.toHaveBeenCalled();
  await act(async () => { complete({ data: { success: true, fileId: 'new-file' } }); });
  expect(mocks.setFile).toHaveBeenLastCalledWith('new-file');
  expect(mocks.navigate).toHaveBeenCalledWith('/generate-qr');
});

it('shows the server upload error and lets the user select a file again', async () => {
  axios.post.mockRejectedValue({ response: { data: { message: 'Cloud upload timed out' } } });
  const { container } = render(<Dashboard />);
  await act(async () => {
    fireEvent.change(container.querySelector('input[type="file"]'), {
      target: { files: [new File(['sample'], 'sample.png')] },
    });
  });
  expect(mocks.error).toHaveBeenCalledWith('Cloud upload timed out');
  expect(screen.getByText('Select File')).toBeTruthy();
  expect(mocks.navigate).not.toHaveBeenCalled();
});

it('keeps the percentage visible while the server saves the uploaded document', async () => {
  axios.post.mockImplementation(() => new Promise(() => {}));
  const { container } = render(<Dashboard />);
  fireEvent.change(container.querySelector('input[type="file"]'), {
    target: { files: [new File(['sample'], 'sample.pdf')] },
  });
  const { onUploadProgress } = axios.post.mock.calls[0][2];
  act(() => onUploadProgress({ loaded: 45, total: 100 }));
  expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('45');
  expect(screen.getByText('45% uploaded')).toBeTruthy();
  act(() => onUploadProgress({ loaded: 100, total: 100 }));
  expect(screen.getByText('100% uploaded — Saving document…')).toBeTruthy();
  expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
  expect(mocks.navigate).not.toHaveBeenCalled();
});
