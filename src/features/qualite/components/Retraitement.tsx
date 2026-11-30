import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Row, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import { useComposition } from '@/features/sterilisation/hooks/useSterilisation';
import { ETAPES_RETRAITEMENT, type Boite, type EtapeRetraitement } from '@/features/sterilisation/types';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, fontFamily, radius, space, touchTarget } from '@/theme/tokens';

import { useBloquerBoite, useEtapeRetraitement, useRemettreEnService, useRetraitements } from '../qualite';

export const LIBELLE_ETAPE: Record<EtapeRetraitement, TranslationKey> = {
  retour: 'stepRetour',
  predesinfection: 'stepPredesinfection',
  lavage: 'stepLavage',
  controle: 'stepControle',
  conditionnement: 'stepConditionnement',
};

type Etat = 'ok' | 'manquant' | 'endommage';

/**
 * Le circuit d'une boîte revenue d'intervention, sur sa fiche : les cinq étapes
 * dans l'ordre, le contrôle du contenu ligne à ligne au retour et au contrôle,
 * et la mise hors service (avec sa remise en service) quand quelque chose ne va
 * pas. La base refuse une étape dans le désordre ou sans motif.
 */
export function Retraitement({ boite }: { boite: Boite }) {
  const { t } = useTranslation();
  const { role } = useAuth();
  const { data: passages } = useRetraitements(boite.id);

  const faite = boite.etape_retraitement ? ETAPES_RETRAITEMENT.indexOf(boite.etape_retraitement) : -1;
  const suivante = ETAPES_RETRAITEMENT[faite + 1];
  const peutFaire = suivante === 'retour' ? peut(role, 'retourner') : peut(role, 'retraiter');

  return (
    <Card style={styles.carte}>
      <Row style={styles.titre}>
        <MaterialCommunityIcons name="autorenew" size={20} color={color.primary} />
        <Text variant="labelLg" tone="onSurface">
          {t('reproTitle')}
        </Text>
      </Row>

      {boite.statut === 'contamine' ? (
        <>
          <Row style={styles.etapes}>
            {ETAPES_RETRAITEMENT.map((e, i) => (
              <View key={e} style={[styles.etape, i <= faite && styles.etapeFaite, i === faite + 1 && styles.etapeSuivante]}>
                <Text variant="labelSm" tone={i <= faite ? 'onSuccessContainer' : i === faite + 1 ? 'onPrimary' : 'onSurfaceVariant'}>
                  {i <= faite ? '✓ ' : `${i + 1}. `}
                  {t(LIBELLE_ETAPE[e])}
                </Text>
              </View>
            ))}
          </Row>
          {suivante && peutFaire ? <FaireEtape boite={boite} etape={suivante} /> : null}
          {suivante && !peutFaire ? (
            <Text variant="bodyMd" tone="onSurfaceVariant">
              {t('reproWaiting', { etape: t(LIBELLE_ETAPE[suivante]) })}
            </Text>
          ) : null}
        </>
      ) : boite.statut === 'indisponible' ? (
        <HorsService boite={boite} />
      ) : (
        <>
          <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
            {t('reproNotNeeded')}
          </Text>
          {peut(role, 'bloquer') && boite.statut !== 'en_cours_sterilisation' ? <Bloquer boite={boite} /> : null}
        </>
      )}

      {passages && passages.length > 0 ? (
        <View style={styles.historique}>
          {passages.slice(0, 8).map((p) => (
            <Row key={p.id} style={styles.passage}>
              <MaterialCommunityIcons
                name={p.conforme ? 'check-circle-outline' : 'alert-octagon-outline'}
                size={16}
                color={p.conforme ? color.success : color.error}
              />
              <Text variant="labelSm" tone="onSurface" style={styles.flex}>
                {t(LIBELLE_ETAPE[p.etape])}
                {p.commentaire ? ` — ${p.commentaire}` : ''}
              </Text>
              <Text variant="monoData" tone="onSurfaceVariant">
                {new Date(p.fait_le).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
              </Text>
              {p.auteur ? (
                <Text variant="labelSm" tone="onSurfaceVariant">
                  {p.auteur.prenom.charAt(0)}. {p.auteur.nom}
                </Text>
              ) : null}
            </Row>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

function FaireEtape({ boite, etape }: { boite: Boite; etape: EtapeRetraitement }) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const faire = useEtapeRetraitement();
  const { data: composition } = useComposition(boite.id);
  const [etats, setEtats] = useState<Record<string, Etat>>({});
  const [commentaire, setCommentaire] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  // Au retour et au contrôle, le contenu se vérifie ligne à ligne.
  const avecContenu = etape === 'retour' || etape === 'controle';

  async function valider(conforme: boolean, note: string) {
    setErreur(null);
    try {
      await faire.mutateAsync({ boiteId: boite.id, etape, conforme, commentaire: note });
      setEtats({});
      setCommentaire('');
    } catch (e) {
      setErreur(e instanceof Error ? e.message : t('stateError'));
    }
  }

  function validerContenu() {
    const ecarts = (composition ?? [])
      .filter((l) => (etats[l.instrument_id] ?? 'ok') !== 'ok')
      .map((l) => `${l.instrument.libelle} ${t(etats[l.instrument_id] === 'manquant' ? 'reproMissing' : 'reproDamaged').toLowerCase()}`);
    void valider(ecarts.length === 0, [...ecarts, commentaire.trim()].filter(Boolean).join(', '));
  }

  return (
    <View style={styles.gap}>
      <Text variant="labelLg" tone="onSurface">
        {t('reproNext', { etape: t(LIBELLE_ETAPE[etape]) })}
      </Text>
      {avecContenu ? (
        composition ? (
          composition.map((l, i) => {
            const etat = etats[l.instrument_id] ?? 'ok';
            return (
              <Row key={l.instrument_id} style={[styles.ligne, rowDirection, i > 0 && styles.filet]}>
                <Text variant="bodyMd" tone="onSurface" style={styles.flex} numberOfLines={2}>
                  {l.instrument.libelle} × {l.quantite_attendue}
                </Text>
                {(['ok', 'manquant', 'endommage'] as const).map((e) => (
                  <Pressable
                    key={e}
                    accessibilityRole="radio"
                    aria-checked={etat === e}
                    onPress={() => setEtats((p) => ({ ...p, [l.instrument_id]: e }))}
                    style={[styles.choix, etat === e && (e === 'ok' ? styles.choixOk : styles.choixKo)]}
                  >
                    <Text variant="labelSm" tone={etat === e ? 'onPrimary' : 'onSurface'}>
                      {t(e === 'ok' ? 'reproPresent' : e === 'manquant' ? 'reproMissing' : 'reproDamaged')}
                    </Text>
                  </Pressable>
                ))}
              </Row>
            );
          })
        ) : (
          <SkeletonList rows={3} />
        )
      ) : null}
      <TextInput
        value={commentaire}
        onChangeText={setCommentaire}
        placeholder={t('reproComment')}
        placeholderTextColor={color.placeholder}
        accessibilityLabel={t('reproComment')}
        style={styles.saisie}
      />
      {erreur ? (
        <Text variant="bodyMd" tone="error">
          {erreur}
        </Text>
      ) : null}
      {avecContenu ? (
        <Button label={t('reproValidateStep')} loading={faire.isPending} onPress={validerContenu} />
      ) : (
        <Row style={[styles.boutons, rowDirection]}>
          <Button label={t('reproConform')} loading={faire.isPending} onPress={() => void valider(true, commentaire.trim())} />
          <Button
            label={t('reproNotConform')}
            variant="danger"
            loading={faire.isPending}
            disabled={!commentaire.trim()}
            onPress={() => void valider(false, commentaire.trim())}
          />
        </Row>
      )}
    </View>
  );
}

function Bloquer({ boite }: { boite: Boite }) {
  const { t } = useTranslation();
  const bloquer = useBloquerBoite();
  const [ouvert, setOuvert] = useState(false);
  const [motif, setMotif] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);

  if (!ouvert) return <Button label={t('blockTitle')} variant="secondary" onPress={() => setOuvert(true)} />;
  return (
    <View style={styles.gap}>
      <TextInput
        value={motif}
        onChangeText={setMotif}
        placeholder={t('blockReason')}
        placeholderTextColor={color.placeholder}
        accessibilityLabel={t('blockReason')}
        style={styles.saisie}
      />
      {erreur ? (
        <Text variant="bodyMd" tone="error">
          {erreur}
        </Text>
      ) : null}
      <Button
        label={t('blockConfirm')}
        variant="danger"
        disabled={!motif.trim()}
        loading={bloquer.isPending}
        onPress={async () => {
          setErreur(null);
          try {
            await bloquer.mutateAsync({ boiteId: boite.id, motif: motif.trim() });
          } catch (e) {
            setErreur(e instanceof Error ? e.message : t('stateError'));
          }
        }}
      />
    </View>
  );
}

function HorsService({ boite }: { boite: Boite }) {
  const { t } = useTranslation();
  const { role } = useAuth();
  const remettre = useRemettreEnService();
  const [commentaire, setCommentaire] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);

  return (
    <View style={styles.gap}>
      <Text variant="bodyMd" tone="error">
        {boite.motif_indisponibilite ?? t('boxIndisponible')}
      </Text>
      {peut(role, 'remettre') ? (
        <>
          <TextInput
            value={commentaire}
            onChangeText={setCommentaire}
            placeholder={t('serviceComment')}
            placeholderTextColor={color.placeholder}
            accessibilityLabel={t('serviceComment')}
            style={styles.saisie}
          />
          {erreur ? (
            <Text variant="bodyMd" tone="error">
              {erreur}
            </Text>
          ) : null}
          <Button
            label={t('serviceBack')}
            disabled={!commentaire.trim()}
            loading={remettre.isPending}
            onPress={async () => {
              setErreur(null);
              try {
                await remettre.mutateAsync({ boiteId: boite.id, commentaire: commentaire.trim() });
              } catch (e) {
                setErreur(e instanceof Error ? e.message : t('stateError'));
              }
            }}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: space.sm },
  carte: { gap: space.md },
  titre: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  paragraphe: { maxWidth: 640 },
  etapes: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  etape: {
    backgroundColor: color.surfaceContainer,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  etapeFaite: { backgroundColor: color.successContainer },
  etapeSuivante: { backgroundColor: color.primary },
  ligne: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, paddingVertical: space.xs },
  filet: { borderTopColor: color.outlineVariant, borderTopWidth: StyleSheet.hairlineWidth },
  choix: {
    borderColor: color.outlineVariant,
    borderRadius: radius.full,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: touchTarget,
    paddingHorizontal: space.sm,
  },
  choixOk: { backgroundColor: color.primary, borderColor: color.primary },
  choixKo: { backgroundColor: color.error, borderColor: color.error },
  saisie: {
    borderColor: color.outlineVariant,
    borderRadius: radius.xl,
    borderWidth: 1,
    color: color.onSurface,
    fontFamily: fontFamily.regular,
    fontSize: 14,
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  boutons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  historique: { borderTopColor: color.outlineVariant, borderTopWidth: 1, gap: space.xs, paddingTop: space.sm },
  passage: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
});
