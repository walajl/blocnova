/**
 * Browser sessions must not become persistent bearer tokens. The web adapter
 * intentionally uses tab memory, because localStorage survives logout and is
 * readable by any script that ever lands on the origin.
 */
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));

import { secureStorage } from '../secure-storage';

describe('secureStorage on web', () => {
  it('keeps the session in tab memory and never touches localStorage', async () => {
    const localStorage = {
      getItem: jest.fn(),
      setItem: jest.fn(),
      removeItem: jest.fn(),
    };
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: localStorage });

    await secureStorage.setItem('sb-auth-token', 'sensitive-session');

    expect(localStorage.setItem).not.toHaveBeenCalled();
    await expect(secureStorage.getItem('sb-auth-token')).resolves.toBe('sensitive-session');

    await secureStorage.removeItem('sb-auth-token');

    expect(localStorage.removeItem).not.toHaveBeenCalled();
    await expect(secureStorage.getItem('sb-auth-token')).resolves.toBeNull();
  });
});
