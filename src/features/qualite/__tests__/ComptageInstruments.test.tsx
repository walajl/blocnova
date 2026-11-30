import { fireEvent, render, screen } from '@testing-library/react-native';

import { fr } from '@/i18n/translations';

import { ComptageInstruments } from '../components/ComptageInstruments';

/**
 * Le comptage final ne part d'aucun nombre : un chiffre déjà à l'écran se
 * confirme au lieu de se compter. Rien ne s'enregistre tant qu'une ligne manque.
 */
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null, MaterialIcons: () => null }));
jest.mock('@/i18n', () => ({
  useTranslation: () => ({
    t: (cle: string, v?: Record<string, unknown>) =>
      String(jest.requireActual('@/i18n/translations').fr[cle]).replace(/\{\{(\w+)\}\}/g, (_: string, k: string) => String(v?.[k])),
    isRTL: false,
  }),
}));
jest.mock('@/features/sterilisation/hooks/useSterilisation', () => ({
  useComposition: () => ({
    data: [
      { instrument_id: 'pince', quantite_attendue: 2, instrument: { libelle: 'Pince de Kocher' } },
      { instrument_id: 'ciseaux', quantite_attendue: 1, instrument: { libelle: 'Ciseaux de Mayo' } },
    ],
  }),
}));
const mockCompter = jest.fn(async () => 0);
jest.mock('../qualite', () => ({
  useComptagesInstruments: () => ({ data: [] }),
  useCompterBoite: () => ({ mutateAsync: mockCompter, isPending: false }),
}));

it('final : vide, bloqué tant qu’une ligne manque, puis enregistré ligne par ligne', async () => {
  await render(
    <ComptageInstruments interventionId="cas" boites={[{ boite_id: 'b1', boite: { code: 'B-1', libelle: 'Boîte de base' } }]} />,
  );
  // Initial : prérempli au nombre attendu.
  expect(screen.queryByText('—')).toBeNull();

  await fireEvent.press(screen.getByText(fr.countFinal));
  expect(screen.getAllByText('—')).toHaveLength(2);
  expect(screen.getByText(fr.countEachLine)).toBeTruthy();
  await fireEvent.press(screen.getByText(fr.countSave));
  expect(mockCompter).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByText('attendu : 2'));
  await fireEvent.press(screen.getByText('attendu : 1'));
  expect(screen.queryByText('—')).toBeNull();
  await fireEvent.press(screen.getByText(fr.countSave));
  expect(mockCompter).toHaveBeenCalledWith({
    interventionId: 'cas',
    boiteId: 'b1',
    moment: 'final',
    lignes: [
      { instrument_id: 'pince', compte: 2 },
      { instrument_id: 'ciseaux', compte: 1 },
    ],
  });
}, 30000);
