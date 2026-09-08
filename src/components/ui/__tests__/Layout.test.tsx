import { render, screen } from '@testing-library/react-native';
import { Text, View } from 'react-native';

import { Row } from '../Layout';

/**
 * Le sens de lecture, gardé par un test parce qu'il a déjà été cassé deux fois.
 *
 * La première version alignait le texte mais n'inversait aucune rangée : en
 * arabe, chaque icône restait à l'autre bout de sa ligne. La deuxième posait
 * `direction: 'rtl'` sur un conteneur unique — élégant, et sans effet sur
 * Android, où Yoga n'implémente pas cette propriété : `LayoutShadowNode.kt`
 * n'expose que `flexDirection` et `layoutDirection`, et la déclaration Flow du
 * style porte l'annotation `@platform ios`. Le typage TypeScript, lui, ne la
 * porte pas, donc rien n'a signalé que le correctif ne s'appliquait pas à l'APK.
 *
 * Ce test vérifie la seule chose qu'Android sache exécuter : que la rangée porte
 * réellement `flexDirection: 'row-reverse'`. Un retour à `direction` le ferait
 * échouer, ce qui est exactement son objet.
 *
 * `@/i18n` est simulé plutôt que monté : le vrai fournisseur charge
 * AsyncStorage, qui n'existe pas sous Jest, et ce qu'on veut éprouver ici est la
 * règle d'inversion, pas la persistance de la langue.
 */
const état = { isRTL: false };
jest.mock('@/i18n', () => ({
  useTranslation: () => état,
}));

const aplatir = (style: unknown): Record<string, unknown> => {
  if (Array.isArray(style)) return Object.assign({}, ...style.map(aplatir));
  return (style ?? {}) as Record<string, unknown>;
};

const styleDe = (element: { props: { style?: unknown } }) => aplatir(element.props.style);

describe('Row', () => {
  afterEach(() => {
    état.isRTL = false;
  });

  it('rend une rangée normale en français', async () => {
    await render(
      <Row testID="rangee">
        <Text>bonjour</Text>
      </Row>,
    );
    expect(styleDe(screen.getByTestId('rangee')).flexDirection).toBe('row');
  });

  it('inverse par flexDirection, jamais par la propriété direction', async () => {
    état.isRTL = true;
    await render(
      <Row testID="rangee">
        <Text>مرحبا</Text>
      </Row>,
    );
    const style = styleDe(screen.getByTestId('rangee'));
    expect(style.flexDirection).toBe('row-reverse');
    // `direction` fonctionne sur le web et sur iOS, et nulle part sur Android.
    // S'y appuyer est précisément le défaut que ce composant corrige.
    expect(style.direction).toBeUndefined();
  });

  it('laisse la feuille de styles décider de tout sauf du sens', async () => {
    état.isRTL = true;
    await render(
      <Row testID="rangee" style={{ flexDirection: 'row', gap: 8 }}>
        <View />
      </Row>,
    );
    const style = styleDe(screen.getByTestId('rangee'));
    // Une feuille de styles qui déclare `flexDirection: 'row'` ne doit pas
    // reprendre le dessus : sinon la conversion d'un écran resterait sans effet,
    // et personne ne le verrait avant d'ouvrir l'application en arabe.
    expect(style.flexDirection).toBe('row-reverse');
    expect(style.gap).toBe(8);
  });

  it('une rangée déjà inversée redevient naturelle en arabe', async () => {
    état.isRTL = true;
    await render(<Row testID="rangee" reverse />);
    expect(styleDe(screen.getByTestId('rangee')).flexDirection).toBe('row');
  });
});
