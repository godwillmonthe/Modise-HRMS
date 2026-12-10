import { expect, it, vi } from 'vitest';
const f = vi.hoisted(() => ({
  preferences: vi.fn(),
  windowOpen: vi.fn(),
  listeners: new Map<string, (event: { preventDefault: () => void }) => void>(),
  load: vi.fn(async () => {}),
  destroy: vi.fn(),
  pdf: vi.fn(async () => Buffer.from('%PDF-fixture')),
  permission: vi.fn(),
  request: vi.fn(),
  partition: vi.fn(),
  network: vi.fn(),
}));
vi.mock('electron', () => ({
  BrowserWindow: class {
    constructor(options: unknown) {
      f.preferences(options);
    }
    webContents = {
      setWindowOpenHandler: f.windowOpen,
      on: f.listeners.set.bind(f.listeners),
      printToPDF: f.pdf,
    };
    loadURL = f.load;
    destroy = f.destroy;
    isDestroyed = () => false;
  },
  session: {
    fromPartition: (name: string) => {
      f.partition(name);
      return {
        setPermissionCheckHandler: f.permission,
        setPermissionRequestHandler: f.request,
        webRequest: { onBeforeRequest: f.network },
      };
    },
  },
}));
import { DocumentOutput } from '../src/main/document-output';
it('renders paper with no preload, scripting, network, permissions or navigation and closes its window', async () => {
  const output = new DocumentOutput();
  const paper = {
    date: '2026-01-01',
    reference: 'DRAFT',
    subject: 'Example',
    body: 'Fictional',
    recipient: 'Example',
    name: '',
    title: '',
    draft: true,
  };
  await output.pdf(paper, Buffer.from('local brand'), undefined, () => {});
  const prefs = f.preferences.mock.calls[0][0].webPreferences;
  expect(prefs).toMatchObject({
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    javascript: false,
    plugins: false,
    devTools: false,
    webSecurity: true,
  });
  expect(prefs.preload).toBeUndefined();
  expect(f.permission.mock.calls[0][0]()).toBe(false);
  const result = vi.fn();
  f.request.mock.calls[0][0](null, 'unused', result);
  expect(result).toHaveBeenCalledWith(false);
  f.network.mock.calls[0][0]({ url: 'https://example.invalid/' }, result);
  expect(result).toHaveBeenCalledWith({ cancel: true });
  expect(f.windowOpen.mock.calls[0][0]()).toEqual({ action: 'deny' });
  for (const event of ['will-navigate', 'will-redirect']) {
    const preventDefault = vi.fn();
    f.listeners.get(event)!({ preventDefault });
    expect(preventDefault).toHaveBeenCalled();
  }
  expect(f.destroy).toHaveBeenCalledOnce();
  expect(f.pdf).toHaveBeenCalledOnce();
});
