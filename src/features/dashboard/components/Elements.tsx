import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useMemo, useState, type ReactNode } from 'react';
import { Image, ImageBackground, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { Card, Row, Text, useRowDirection } from '@/components/ui';
import type { NavIcon } from '@/features/navigation/routes';
import { contenuEtiquette, matriceQr } from '@/features/sterilisation/services/qr';
import { color, fontFamily, radius, space, ton as TON, touchTarget, type Ton } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';

/*
 * Les pièces des tableaux de bord, telles que la maquette du 24/11 les dessine.
 * Chaque chiffre affiché vient de la base ; ces pièces ne savent que le montrer.
 */

const PHOTOS = {
  bloc: { banniere: require('../../../../assets/images/banniere-bloc.jpg'), bande: require('../../../../assets/images/bande-bloc.jpg') },
  sterilisation: {
    banniere: require('../../../../assets/images/banniere-sterilisation.jpg'),
    bande: require('../../../../assets/images/bande-sterilisation.jpg'),
  },
} as const;

/**
 * Le bleu très clair du bord gauche, celui de la maquette, cuit sous le texte.
 * La photo est en bichromie bleue comme la maquette ; à droite, sous la
 * citation, un bleu assez dense pour que le blanc tienne 7:1 sur chaque pixel
 * (mesuré à la fabrication : 7,6 et 7,2).
 */
const FOND_BANNIERE = '#ecf6ff';
const ECG = require('../../../../assets/images/ecg-banniere.png');

/**
 * La bannière d'accueil : une photo du bloc (ou de la stérilisation), le
 * bonjour et sa phrase à gauche sur le voile clair, une citation à droite.
 * Sur téléphone la photo devient une bande au-dessus du texte.
 */
export function Banniere({
  titre,
  sousTitre,
  citation,
  photo = 'bloc',
}: {
  titre: string;
  sousTitre: string;
  citation?: string;
  photo?: keyof typeof PHOTOS;
}) {
  const { isDesktop } = useTheme();
  const rowDirection = useRowDirection();
  // Les proportions de l'image (2400 × 360) : la zone bleue de la citation reste
  // alors exactement sous elle. Trop étroite, la bannière garde le texte seul.
  const [largeur, setLargeur] = useState(0);
  const avecCitation = !!citation && largeur >= 880;

  if (!isDesktop) {
    return (
      <View style={styles.banniereMobile}>
        <Image source={PHOTOS[photo].bande} style={styles.bande} resizeMode="cover" accessibilityIgnoresInvertColors />
        <View style={styles.banniereMobileTexte}>
          <Text variant="headlineMd" tone="onSurface">
            {titre} 👋
          </Text>
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {sousTitre}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <ImageBackground
      source={PHOTOS[photo].banniere}
      resizeMode="cover"
      onLayout={(e) => setLargeur(e.nativeEvent.layout.width)}
      style={[styles.banniere, avecCitation && styles.banniereProportions, rowDirection]}
      imageStyle={styles.banniereImage}
      accessibilityIgnoresInvertColors
    >
      {/* Le texte reste sur les 35 % clairs : marine à 11:1 au moins, mesuré pixel par pixel. */}
      <View style={styles.banniereTexte}>
        <Text variant="headlineMd" tone="onSurface">
          {titre} 👋
        </Text>
        <Text variant="bodyMd" tone="onSurface">
          {sousTitre}
        </Text>
      </View>
      {avecCitation ? (
        <View style={styles.citation}>
          <Text variant="bodyMd" style={styles.citationTexte}>
            {citation}
          </Text>
          <Image source={ECG} style={styles.pouls} resizeMode="contain" accessibilityIgnoresInvertColors />
        </View>
      ) : null}
    </ImageBackground>
  );
}

/** Une carte chiffrée : l'icône dans son carré bleu clair, le titre, le grand chiffre, le détail. */
export function CarteStat({
  icone,
  titre,
  valeur,
  detail,
  ton = 'bleu',
  detailTon,
  onPress,
}: {
  icone: NavIcon;
  titre: string;
  valeur: string | number;
  detail?: string;
  ton?: Ton;
  /** Le détail prend une couleur quand il appelle un geste (« À préparer »). */
  detailTon?: 'warning' | 'success';
  onPress?: () => void;
}) {
  const rowDirection = useRowDirection();
  const contenu = (
    <Card style={styles.stat}>
      <Row style={[styles.statLigne, rowDirection]}>
        <View style={[styles.tuile, { backgroundColor: TON[ton].fond }]}>
          <MaterialCommunityIcons name={icone} size={26} color={TON[ton].trait} />
        </View>
        <View style={styles.flex}>
          <Text variant="labelLg" tone="onSurface" numberOfLines={2}>
            {titre}
          </Text>
          <Text variant="figure" tone="onSurface">
            {valeur}
          </Text>
          {detail ? (
            <Text
              variant="labelSm"
              numberOfLines={2}
              tone={detailTon === 'warning' ? 'onWarningContainer' : detailTon === 'success' ? 'onSuccessContainer' : 'onSurfaceVariant'}
            >
              {detail}
            </Text>
          ) : null}
        </View>
      </Row>
    </Card>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.flex, pressed && styles.appuye]}>
      {contenu}
    </Pressable>
  ) : (
    contenu
  );
}

/** Une rangée de cartes chiffrées qui passe à la ligne sur les écrans étroits. */
export function RangeeStats({ children }: { children: ReactNode }) {
  return <View style={styles.rangee}>{children}</View>;
}

/** Une carte titrée : son icône, son titre, une action à droite. */
export function Section({
  icone,
  titre,
  action,
  children,
  style,
}: {
  icone: NavIcon;
  titre: string;
  action?: ReactNode;
  children: ReactNode;
  style?: ViewStyle;
}) {
  const rowDirection = useRowDirection();
  return (
    <Card style={[styles.section, style]}>
      <Row style={[styles.sectionTete, rowDirection]}>
        <MaterialCommunityIcons name={icone} size={20} color={color.primary} />
        <Text variant="labelLg" tone="onSurface" style={styles.flex}>
          {titre}
        </Text>
        {action}
      </Row>
      {children}
    </Card>
  );
}

export interface ActionRapide {
  icone: NavIcon;
  label: string;
  onPress: () => void;
}

/** Les tuiles d'actions rapides : l'icône dans son carré, le libellé dessous. */
export function ActionsRapides({ actions }: { actions: ActionRapide[] }) {
  return (
    <View style={styles.actions}>
      {actions.map((a) => (
        <Pressable
          key={a.label}
          accessibilityRole="button"
          onPress={a.onPress}
          style={(etat) => [
            styles.action,
            (etat as { hovered?: boolean }).hovered && styles.actionSurvol,
            etat.pressed && styles.appuye,
          ]}
        >
          <View style={[styles.tuile, styles.tuileAction]}>
            <MaterialCommunityIcons name={a.icone} size={26} color={TON.bleu.trait} />
          </View>
          <Text variant="labelSm" tone="onSurface" numberOfLines={2} style={styles.actionTexte}>
            {a.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** « Accès rapide » : des lignes bleu très clair, une icône et un libellé. */
export function ListeAcces({ liens }: { liens: ActionRapide[] }) {
  const rowDirection = useRowDirection();
  return (
    <View style={styles.acces}>
      {liens.map((l) => (
        <Pressable
          key={l.label}
          accessibilityRole="link"
          onPress={l.onPress}
          style={({ pressed }) => [styles.accesLigne, rowDirection, pressed && styles.appuye]}
        >
          <MaterialCommunityIcons name={l.icone} size={20} color={color.primary} />
          <Text variant="labelLg" tone="onPrimaryContainer" style={styles.flex}>
            {l.label}
          </Text>
          <MaterialCommunityIcons name="chevron-right" size={18} color={color.primary} />
        </Pressable>
      ))}
    </View>
  );
}

/** « Accès rapide » de la maquette : quatre tuiles en deux colonnes, l'icône au-dessus du libellé. */
export function TuilesAcces({ tuiles }: { tuiles: ActionRapide[] }) {
  return (
    <View style={styles.tuiles}>
      {tuiles.map((a) => (
        <Pressable
          key={a.label}
          accessibilityRole="link"
          onPress={a.onPress}
          style={(etat) => [styles.tuileAcces, (etat as { hovered?: boolean }).hovered && styles.actionSurvol, etat.pressed && styles.appuye]}
        >
          <MaterialCommunityIcons name={a.icone} size={24} color={TON.bleu.trait} />
          <Text variant="labelSm" tone="onSurface" numberOfLines={2} style={styles.actionTexte}>
            {a.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Un rappel de bonne pratique, avec son bouclier. */
export function Conseil({ texte }: { texte: string }) {
  const rowDirection = useRowDirection();
  return (
    <Card style={styles.conseil}>
      <Row style={[styles.conseilLigne, rowDirection]}>
        <View style={[styles.tuile, { backgroundColor: TON.bleu.fond }]}>
          <MaterialCommunityIcons name="shield-check-outline" size={24} color={TON.bleu.trait} />
        </View>
        <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
          {texte}
        </Text>
      </Row>
    </Card>
  );
}

/** Une ligne de vérification : l'icône du sujet, son libellé, son état, la coche ou l'alerte. */
export function LigneVerifiee({ icone, titre, detail, ok, ton = 'bleu' }: { icone: NavIcon; titre: string; detail: string; ok: boolean; ton?: Ton }) {
  const rowDirection = useRowDirection();
  return (
    <Row style={[styles.verifiee, rowDirection]}>
      <View style={[styles.tuilePetite, { backgroundColor: TON[ton].fond }]}>
        <MaterialCommunityIcons name={icone} size={20} color={TON[ton].trait} />
      </View>
      <View style={styles.flex}>
        <Text variant="labelLg" tone="onSurface">
          {titre}
        </Text>
        <Text variant="labelSm" tone="onSurfaceVariant">
          {detail}
        </Text>
      </View>
      {/* La coche ou le triangle : l'état se lit sans la couleur. */}
      <MaterialCommunityIcons
        name={ok ? 'check-bold' : 'alert-outline'}
        size={22}
        color={ok ? color.success : color.warning}
        accessibilityLabel={ok ? 'OK' : '!'}
      />
    </Row>
  );
}

/**
 * Le QR d'une boîte en petit, pour les tableaux de bord : le même texte que
 * l'étiquette imprimée (`contenuEtiquette`), en pixels entiers.
 */
export function QrMini({ secret, taille = 96 }: { secret: string; taille?: number }) {
  const texte = contenuEtiquette(secret, globalThis.location?.origin ?? null);
  const { cote, cases } = useMemo(() => matriceQr(texte), [texte]);
  const module = Math.max(2, Math.floor(taille / cote));
  return (
    <View style={[styles.qr, { padding: module * 2 }]} accessible role="img" accessibilityLabel="QR">
      {Array.from({ length: cote }, (_, y) => (
        <View key={y} style={styles.qrLigne}>
          {Array.from({ length: cote }, (_, x) => (
            <View
              key={x}
              style={{ width: module, height: module, backgroundColor: cases[y * cote + x] ? color.qrDark : color.qrLight }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

/**
 * L'avancement d'un cycle : la barre sur sa piste, comme la maquette, et le
 * pourcentage. (Les barres qui comparent, elles, restent sans piste.)
 */
export function Progression({ valeur }: { valeur: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(valeur)));
  return (
    <Row style={styles.progression}>
      <View style={styles.piste}>
        <View style={[styles.barre, { width: `${pct}%` }]} />
      </View>
      <Text variant="monoData" tone="onSurface">
        {pct} %
      </Text>
    </Row>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  appuye: { opacity: 0.85 },
  banniere: {
    alignItems: 'center',
    backgroundColor: FOND_BANNIERE,
    borderColor: color.outlineVariant,
    borderRadius: radius.card,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 132,
    overflow: 'hidden',
    paddingHorizontal: space.lg,
    paddingVertical: space.lg,
  },
  banniereProportions: { aspectRatio: 2400 / 360, minHeight: 0 },
  banniereImage: { borderRadius: radius.card },
  banniereTexte: { gap: space.xs, maxWidth: '35%' },
  citation: { gap: space.xs, position: 'absolute', right: '2.5%', top: '20%', width: '17%' },
  citationTexte: { color: color.onSidebar, fontFamily: fontFamily.medium, fontSize: 13, lineHeight: 19 },
  pouls: { alignSelf: 'stretch', height: 24, width: '100%' },
  banniereMobile: {
    backgroundColor: color.surfaceContainerLowest,
    borderColor: color.outlineVariant,
    borderRadius: radius.card,
    borderWidth: 1,
    overflow: 'hidden',
  },
  bande: { height: 96, width: '100%' },
  banniereMobileTexte: { gap: space.xs, padding: space.md },
  rangee: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  stat: { flexBasis: 220, flexGrow: 1, minHeight: 112 },
  statLigne: { alignItems: 'center', flexDirection: 'row', gap: space.md },
  tuile: {
    alignItems: 'center',
    backgroundColor: TON.bleu.fond,
    borderRadius: radius.xl,
    height: 52,
    justifyContent: 'center',
    width: 52,
  },
  tuilePetite: { alignItems: 'center', borderRadius: radius.lg, height: 38, justifyContent: 'center', width: 38 },
  tuileAction: { height: 48, width: 48 },
  section: { gap: space.md },
  sectionTete: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: {
    alignItems: 'center',
    backgroundColor: color.surfaceContainerLowest,
    borderColor: color.outlineVariant,
    borderRadius: radius.xl,
    borderWidth: 1,
    flexBasis: 120,
    flexGrow: 1,
    gap: space.sm,
    minHeight: touchTarget * 2,
    padding: space.md,
  },
  actionSurvol: { borderColor: color.primary },
  actionTexte: { textAlign: 'center' },
  acces: { gap: space.sm },
  tuiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tuileAcces: {
    alignItems: 'center',
    backgroundColor: color.surfaceContainerLowest,
    borderColor: color.outlineVariant,
    borderRadius: radius.xl,
    borderWidth: 1,
    flexBasis: '46%',
    flexGrow: 1,
    gap: space.xs,
    justifyContent: 'center',
    minHeight: 84,
    padding: space.sm,
  },
  accesLigne: {
    alignItems: 'center',
    backgroundColor: color.primaryContainer,
    borderRadius: radius.lg,
    flexDirection: 'row',
    gap: space.sm,
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  // Le bandeau bleu de rappel sécurité.
  conseil: { backgroundColor: color.primaryContainer, borderColor: color.primaryContainer },
  conseilLigne: { alignItems: 'center', flexDirection: 'row', gap: space.md },
  verifiee: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget },
  qr: { alignSelf: 'flex-start', backgroundColor: color.qrLight },
  qrLigne: { flexDirection: 'row' },
  progression: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  piste: { backgroundColor: color.surfaceContainerHigh, borderRadius: radius.full, flex: 1, height: 8, overflow: 'hidden' },
  barre: { backgroundColor: color.dataMark, borderRadius: radius.full, height: 8 },
});
