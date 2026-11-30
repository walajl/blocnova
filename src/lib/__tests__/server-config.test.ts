// A hospital build has no key: it asks the server for its address and key, and keeps
// the last answer for when the server does not answer.
jest.mock('@react-native-async-storage/async-storage', () => {
  const m = new Map<string, string>();
  return {
    getItem: jest.fn(async (k: string) => m.get(k) ?? null),
    setItem: jest.fn(async (k: string, v: string) => void m.set(k, v)),
    removeItem: jest.fn(async (k: string) => void m.delete(k)),
  };
});

describe('server-config sans clé intégrée', () => {
  const env = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  beforeAll(() => {
    delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  });
  afterAll(() => {
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = env;
  });

  it("lit blocnova.json du serveur saisi, puis s'en souvient hors ligne", async () => {
    const cfg = require('../server-config') as typeof import('../server-config');
    const fetchMock = jest.fn(async (url: string) => {
      expect(url).toBe('http://192.168.1.50/blocnova.json');
      return { ok: true, json: async () => ({ url: 'http://192.168.1.50:8000', anonKey: 'cle-publique' }) };
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(cfg.changeServer('http://192.168.1.50')).resolves.toEqual({ url: 'http://192.168.1.50:8000', cle: 'cle-publique' });
    expect(cfg.cleServeur()).toBe('cle-publique');

    global.fetch = jest.fn(async () => { throw new Error('hors ligne'); }) as unknown as typeof fetch;
    await expect(cfg.getServer()).resolves.toEqual({ url: 'http://192.168.1.50:8000', cle: 'cle-publique' });
  });

  it("trouve l'adresse web du serveur à partir de celle de l'API", () => {
    const cfg = require('../server-config') as typeof import('../server-config');
    expect(cfg.origineWeb('http://192.168.1.50:8000')).toBe('http://192.168.1.50');
    expect(cfg.origineWeb(' HTTP://serveur.local/rest/v1 ')).toBe('http://serveur.local');
    expect(cfg.origineWeb('192.168.1.50')).toBe('');
    expect(cfg.origineWeb('http://[fd00::10]:8000')).toBe('http://[fd00::10]');
    expect(cfg.origineWeb('http://admin:pw@192.168.1.50:8000')).toBe('http://192.168.1.50');
  });

  it('trouve seul le serveur sur le Wi-Fi du téléphone, sans se demander à lui-même', async () => {
    const cfg = require('../server-config') as typeof import('../server-config');
    const demandes: string[] = [];
    const lire = async (o: string) => {
      demandes.push(o);
      if (o === 'http://192.168.1.22') return { url: 'http://192.168.1.22:8000', cle: 'cle' };
      throw new Error('rien ici');
    };
    await expect(cfg.decouvrirServeur('192.168.1.37', lire)).resolves.toEqual({ url: 'http://192.168.1.22:8000', cle: 'cle' });
    expect(demandes).not.toContain('http://192.168.1.37');
    // Le premier lot (32 adresses) suffit : on s'arrête dès qu'il répond.
    expect(demandes.length).toBe(32);
    await expect(cfg.decouvrirServeur('', lire)).resolves.toBeNull();
    await expect(cfg.decouvrirServeur('127.0.0.1', lire)).resolves.toBeNull();
    await expect(cfg.decouvrirServeur('10.0.0.5', async () => { throw new Error('x'); })).resolves.toBeNull();
  });

  it('refuse une réponse sans clé', async () => {
    const cfg = require('../server-config') as typeof import('../server-config');
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ url: 'http://x:8000' }) })) as unknown as typeof fetch;
    await expect(cfg.changeServer('http://x')).rejects.toThrow();
  });
});
