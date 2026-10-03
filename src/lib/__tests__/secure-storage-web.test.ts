/**
 * Browser sessions must not become persistent bearer tokens. The web adapter
 * keeps the session for the life of the tab (sessionStorage, memory as a
 * fallback) and never in localStorage, which survives logout, the browser and
 * every tab, and is readable by any script that ever lands on the origin.
 */
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));

import { secureStorage } from '../secure-storage';

function fakeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: jest.fn((k: string) => data.get(k) ?? null),
    setItem: jest.fn((k: string, v: string) => void data.set(k, v)),
    removeItem: jest.fn((k: string) => void data.delete(k)),
  };
}

describe('secureStorage on web', () => {
  const local = fakeStorage();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: local });

  afterEach(() => {
    delete (globalThis as { sessionStorage?: unknown }).sessionStorage;
  });

  it('keeps the session for the tab, so a page refresh does not sign out, never in localStorage', async () => {
    const tab = fakeStorage();
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: tab });

    await secureStorage.setItem('sb-auth-token', 'sensitive-session');
    expect(tab.setItem).toHaveBeenCalledWith('sb-auth-token', 'sensitive-session');
    await expect(secureStorage.getItem('sb-auth-token')).resolves.toBe('sensitive-session');

    await secureStorage.removeItem('sb-auth-token');
    await expect(secureStorage.getItem('sb-auth-token')).resolves.toBeNull();
    expect(local.setItem).not.toHaveBeenCalled();
  });

  it('falls back to tab memory where sessionStorage is unavailable', async () => {
    await secureStorage.setItem('sb-auth-token', 'sensitive-session');
    await expect(secureStorage.getItem('sb-auth-token')).resolves.toBe('sensitive-session');
    await secureStorage.removeItem('sb-auth-token');
    await expect(secureStorage.getItem('sb-auth-token')).resolves.toBeNull();
    expect(local.setItem).not.toHaveBeenCalled();
  });
});
