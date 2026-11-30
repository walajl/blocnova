import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { fr } from '@/i18n/translations';

import { PhotoIA } from '../components/PhotoIA';

/**
 * L'application installée reconnaît sur le téléphone, par la page `/ia-encodeur` du
 * serveur ouverte en son sein (le même moteur WebAssembly que le navigateur).
 *
 * Jest résout ici `PhotoIA.tsx`, le fichier que l'APK embarque — pas `PhotoIA.web.tsx`.
 * La WebView est remplacée par un témoin qui garde son adresse et son écouteur.
 */
jest.mock('@expo/vector-icons', () => ({ MaterialIcons: () => null }));

jest.mock('@/i18n', () => ({
  useTranslation: () => ({
    t: (cle: string) => jest.requireActual('@/i18n/translations').fr[cle],
    isRTL: false,
    locale: 'fr',
  }),
}));

let mockAdresseServeur = '';
jest.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => ({ serverUrl: mockAdresseServeur }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null, setItem: async () => undefined }));

const mockVue: { uri?: string; onMessage?: (e: { nativeEvent: { data: string } }) => void } = {};
jest.mock('react-native-webview', () => ({
  WebView: (p: { source: { uri: string }; onMessage: (e: { nativeEvent: { data: string } }) => void }) => {
    mockVue.uri = p.source.uri;
    mockVue.onMessage = p.onMessage;
    return null;
  },
}));

const envoyer = (data: unknown) =>
  act(() => mockVue.onMessage?.({ nativeEvent: { data: typeof data === 'string' ? data : JSON.stringify(data) } }));

describe("PhotoIA dans l'application installée", () => {
  afterEach(() => {
    delete process.env.EXPO_PUBLIC_WEB_URL;
    mockAdresseServeur = '';
    mockVue.uri = undefined;
    mockVue.onMessage = undefined;
  });

  it("sans adresse web, dit où se fait la reconnaissance et ne propose pas de photo", async () => {
    await render(<PhotoIA label="Photographier l'instrument" onEmpreinte={() => undefined} />);
    expect(screen.getByText(fr.iaWebOnly)).toBeTruthy();
    expect(screen.queryByText("Photographier l'instrument")).toBeNull();
  });

  it("APK de l'hôpital : ouvre le moteur du serveur et rend l'empreinte reçue", async () => {
    mockAdresseServeur = 'http://192.168.1.50:8000';
    const recu = jest.fn();
    await render(<PhotoIA label="Photographier l'instrument" onEmpreinte={recu} />);
    await fireEvent.press(screen.getByText("Photographier l'instrument"));
    expect(mockVue.uri).toBe('http://192.168.1.50/ia-encodeur?multiple=0&lang=fr');

    // Ce qui n'est pas une empreinte du modèle est ignoré.
    await envoyer('pas du json');
    await envoyer({ vecteur: [1, 2, 3], ms: 5 });
    await envoyer({ vecteur: Array(1024).fill('x'), ms: 5 });
    expect(recu).not.toHaveBeenCalled();

    const vecteur = Array.from({ length: 1024 }, (_, i) => i / 1024);
    await envoyer({ vecteur, ms: 160 });
    expect(recu).toHaveBeenCalledWith(vecteur, 160);
  }, 30000);

  it('APK du jury : prend le site intégré, plusieurs photos pour apprendre', async () => {
    process.env.EXPO_PUBLIC_WEB_URL = 'https://blocnova.example';
    await render(<PhotoIA label="Ajouter des photos" multiple variante="discret" onEmpreinte={() => undefined} />);
    await fireEvent.press(screen.getByText('Ajouter des photos'.toUpperCase()));
    expect(mockVue.uri).toBe('https://blocnova.example/ia-encodeur?multiple=1&lang=fr');
  }, 30000);
});
