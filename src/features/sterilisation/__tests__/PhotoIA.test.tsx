import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { fr } from '@/i18n/translations';

import { PhotoIA } from '../components/PhotoIA';

/**
 * L'application installée ne reconnaît pas les instruments, et doit le dire.
 *
 * Ce test est tout ce qui éprouve ce repli avant qu'un téléphone le montre : la
 * connexion ne passe pas sur l'émulateur de ce poste, donc l'écran qui porte ce
 * composant n'y est jamais atteint. Jest résout ici `PhotoIA.tsx`, le fichier
 * que l'APK embarque — pas `PhotoIA.web.tsx`.
 */
// La bibliothèque d'icônes charge des polices que Jest ne sait pas résoudre, et
// ce composant n'en dessine aucune.
jest.mock('@expo/vector-icons', () => ({ MaterialIcons: () => null }));

jest.mock('@/i18n', () => ({
  useTranslation: () => ({
    t: (cle: string) => jest.requireActual('@/i18n/translations').fr[cle],
    isRTL: false,
  }),
}));

// L'adresse du serveur en cours : vide sur le cloud, celle de l'API sur l'APK de l'hôpital.
let mockAdresseServeur = '';
jest.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => ({ serverUrl: mockAdresseServeur }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null, setItem: async () => undefined }));

describe("PhotoIA dans l'application installée", () => {
  afterEach(() => {
    delete process.env.EXPO_PUBLIC_WEB_URL;
    mockAdresseServeur = '';
    jest.restoreAllMocks();
  });

  it('dit où se fait la reconnaissance, et ne propose pas de photo', async () => {
    await render(<PhotoIA label="Photographier l'instrument" onEmpreinte={() => undefined} />);
    expect(screen.getByText(fr.iaWebOnly)).toBeTruthy();
    expect(screen.queryByText("Photographier l'instrument")).toBeNull();
    expect(screen.queryByText(fr.iaOpenWeb)).toBeNull();
  });

  it("ouvre l'application web quand son adresse est connue", async () => {
    process.env.EXPO_PUBLIC_WEB_URL = 'https://blocnova.example';
    const ouvrir = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<PhotoIA label="Photographier l'instrument" onEmpreinte={() => undefined} />);
    await fireEvent.press(screen.getByText(fr.iaOpenWeb));
    expect(ouvrir).toHaveBeenCalledWith('https://blocnova.example');
    // Le premier rendu d'un bouton animé charge une bonne part de React Native.
  }, 30000);

  it("APK de l'hôpital : ouvre le site du serveur, sans adresse web intégrée", async () => {
    mockAdresseServeur = 'http://192.168.1.50:8000';
    const ouvrir = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<PhotoIA label="Photographier l'instrument" onEmpreinte={() => undefined} />);
    await fireEvent.press(screen.getByText(fr.iaOpenWeb));
    expect(ouvrir).toHaveBeenCalledWith('http://192.168.1.50');
  }, 30000);
});
