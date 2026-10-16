import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { Button, Row, StatusChip, Text, useRowDirection } from '@/components/ui';
import { useTranslation } from '@/i18n';
import { color, radius, space } from '@/theme/tokens';

import { confiance, proposer, type Empreinte, type Proposition } from '../services/reconnaissance';
import type { Instrument } from '../types';
import { DessinCatalogue } from './DessinCatalogue';
import { Lien } from './Lien';
import { PhotoBoite, type BoiteAnalysee } from './PhotoBoite';

/** Largeur de l'aperçu numéroté ; la hauteur suit la photo. */
const APERCU = 480;

interface Ligne {
  propositions: Proposition[];
  /** `null` tant que l'agent n'a pas tranché ; l'instrument confirmé, ou `false` s'il l'a écarté. */
  decision: Instrument | false | null;
}

/**
 * « Scanner la boîte, l'IA détecte les instruments » : une photo de la boîte
 * étalée, chaque instrument trouvé numéroté sur la photo, et la même règle
 * qu'une photo seule — l'IA propose, l'agent confirme chaque instrument, rien
 * n'entre dans la boîte sans son geste. Chaque proposition va au journal.
 */
export function ReconnaissanceBoite({
  instruments,
  empreintes,
  onConfirmer,
  journal,
}: {
  instruments: Map<string, Instrument>;
  empreintes: Empreinte[];
  onConfirmer: (instrument: Instrument) => void;
  journal: (propositions: Proposition[], ms: number, instrumentId: string | null) => void;
}) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const [boite, setBoite] = useState<{ photo: BoiteAnalysee; lignes: Ligne[] } | null>(null);
  // Ce qui reste sans réponse quand une nouvelle photo arrive n'a pas été retenu.
  const enCours = useRef(boite);
  enCours.current = boite;

  // La photo tient une URL d'objet : rendue dès qu'une autre la remplace.
  useEffect(() => {
    const uri = boite?.photo.uri;
    return () => {
      if (uri) URL.revokeObjectURL(uri);
    };
  }, [boite?.photo.uri]);

  function onBoite(photo: BoiteAnalysee) {
    const precedente = enCours.current;
    if (precedente) {
      const ms = Math.round(precedente.photo.ms / Math.max(1, precedente.lignes.length));
      for (const l of precedente.lignes) if (l.decision === null) journal(l.propositions, ms, null);
    }
    const ms = Math.round(photo.ms / Math.max(1, photo.instruments.length));
    const lignes = photo.instruments.map(({ vecteur }): Ligne => {
      const propositions = proposer(vecteur, empreintes);
      // Non reconnu : journalisé d'emblée, l'agent n'a rien à trancher.
      if (confiance(propositions) === 'inconnue') {
        journal(propositions, ms, null);
        return { propositions, decision: false };
      }
      return { propositions, decision: null };
    });
    setBoite({ photo, lignes });
  }

  function trancher(index: number, instrument: Instrument | null) {
    if (!boite) return;
    const ligne = boite.lignes[index];
    if (!ligne || ligne.decision !== null) return;
    const ms = Math.round(boite.photo.ms / Math.max(1, boite.lignes.length));
    journal(ligne.propositions, ms, instrument?.id ?? null);
    if (instrument) onConfirmer(instrument);
    setBoite({
      ...boite,
      lignes: boite.lignes.map((l, i) => (i === index ? { ...l, decision: instrument ?? false } : l)),
    });
  }

  const restantes = boite ? boite.lignes.filter((l) => l.decision === null).length : 0;

  return (
    <View style={styles.section}>
      <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
        {t('iaTrayHint')}
      </Text>
      <PhotoBoite label={t('iaTrayPhoto')} variante={boite && restantes > 0 ? 'secondary' : 'primary'} onBoite={onBoite} />

      {boite ? (
        boite.lignes.length === 0 ? (
          <Text variant="bodyMd" tone="onSurface" style={styles.paragraphe}>
            {t('iaTrayNone')}
          </Text>
        ) : (
          <View style={styles.section}>
            <Text variant="bodyMd" tone="onSurface">
              {restantes > 0 ? t('iaTrayFound', { n: boite.lignes.length }) : t('iaTrayAll')}
            </Text>
            <Apercu photo={boite.photo} lignes={boite.lignes} />

            {boite.lignes.map((ligne, i) => {
              const premier = ligne.propositions[0];
              const probable = confiance(ligne.propositions) === 'probable';
              return (
                <View key={i} style={[styles.ligne, i > 0 && styles.separee]}>
                  <Row style={styles.niveau}>
                    <Text variant="labelSm" tone="onSurfaceVariant">
                      {t('iaTrayZone', { n: i + 1 }).toUpperCase()}
                    </Text>
                    {ligne.decision ? (
                      <StatusChip tone="success" glyph="✓" label={ligne.decision.libelle} />
                    ) : ligne.decision === false ? (
                      <StatusChip
                        tone="neutral"
                        glyph="○"
                        label={premier && confiance(ligne.propositions) === 'inconnue' ? t('iaChipUnknown') : t('iaTrayIgnored')}
                      />
                    ) : (
                      <StatusChip
                        tone={probable ? 'success' : 'warning'}
                        glyph={probable ? '✓' : '?'}
                        label={t(probable ? 'iaChipProbable' : 'iaChipUncertain')}
                      />
                    )}
                  </Row>

                  {ligne.decision === null ? (
                    <View style={styles.propositions}>
                      {ligne.propositions.map((p, rang) => {
                        const instrument = instruments.get(p.instrument_id);
                        if (!instrument) return null;
                        return (
                          <View key={p.instrument_id} style={[styles.proposition, rowDirection]}>
                            <DessinCatalogue instrumentId={instrument.id} libelle={instrument.libelle} taille={56} />
                            <View style={styles.fill}>
                              <Text variant="bodyLg" tone="onSurface" numberOfLines={2}>
                                {instrument.libelle}
                              </Text>
                              <Text variant="monoData" tone="onSurfaceVariant">
                                {instrument.code} · {p.score.toFixed(2)}
                              </Text>
                            </View>
                            <Button
                              label={t('iaConfirm')}
                              variant={rang === 0 ? 'primary' : 'secondary'}
                              accessibilityLabel={`${t('iaConfirm')} : ${t('iaTrayZone', { n: i + 1 })}, ${instrument.libelle}`}
                              onPress={() => trancher(i, instrument)}
                            />
                          </View>
                        );
                      })}
                      <Lien label={t('iaNone')} icon="close" onPress={() => trancher(i, null)} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )
      ) : null}
    </View>
  );
}

/**
 * La photo, chaque instrument trouvé encadré et numéroté. Le numéro est écrit :
 * l'état ne se lit pas à la couleur du cadre seule.
 */
function Apercu({ photo, lignes }: { photo: BoiteAnalysee; lignes: Ligne[] }) {
  const { t } = useTranslation();
  // Les cadres sont en pourcentages de la photo : l'aperçu garde ses proportions
  // exactes, à toute largeur d'écran, et chaque cadre reste sur son instrument.
  return (
    <View style={[styles.apercu, { aspectRatio: photo.largeur / photo.hauteur }]}>
      <Image
        source={{ uri: photo.uri }}
        accessibilityLabel={t('iaPhotoAlt')}
        style={StyleSheet.absoluteFill}
        resizeMode="stretch"
      />
      {photo.instruments.map(({ zone }, i) => {
        const ligne = lignes[i];
        const fait = ligne?.decision !== null;
        return (
          <View
            key={i}
            pointerEvents="none"
            style={[
              styles.cadre,
              {
                left: `${(100 * zone.x) / photo.largeur}%`,
                top: `${(100 * zone.y) / photo.hauteur}%`,
                width: `${(100 * zone.w) / photo.largeur}%`,
                height: `${(100 * zone.h) / photo.hauteur}%`,
                borderColor: fait ? color.onSurfaceVariant : color.primary,
              },
            ]}
          >
            <View style={[styles.numero, { backgroundColor: fait ? color.onSurfaceVariant : color.primary }]}>
              <Text variant="monoData" style={styles.numeroTexte}>
                {i + 1}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.md },
  paragraphe: { maxWidth: 640 },
  fill: { flex: 1 },
  niveau: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  ligne: { gap: space.sm, paddingTop: space.sm, maxWidth: 640 },
  separee: { borderTopColor: color.outlineVariant, borderTopWidth: 1 },
  propositions: { gap: space.sm },
  proposition: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  apercu: {
    backgroundColor: color.surfaceContainer,
    borderRadius: radius.base,
    maxWidth: APERCU,
    overflow: 'hidden',
    width: '100%',
    position: 'relative',
  },
  cadre: { borderRadius: radius.sm, borderWidth: 3, position: 'absolute' },
  numero: { alignItems: 'center', left: 0, minWidth: 24, paddingHorizontal: 4, position: 'absolute', top: 0 },
  numeroTexte: { color: color.onPrimary },
});
