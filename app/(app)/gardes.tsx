import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Row, Screen, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { aujourdhui } from '@/features/absences/absences';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import { ROLE_LABEL } from '@/features/navigation/routes';
import { useAnnulerGarde, useChargePersonnel, useGardes, usePlanifierGarde, type Garde } from '@/features/qualite/qualite';
import { plier } from '@/features/sterilisation/services/catalogue';
import { useTranslation, type TranslationKey } from '@/i18n';
import type { AppRole } from '@/types/domain';
import { color, fontFamily, radius, space, touchTarget } from '@/theme/tokens';

const TYPES: [Garde['type'], TranslationKey][] = [
  ['jour', 'guardDay'],
  ['nuit', 'guardNight'],
  ['astreinte', 'guardOnCall'],
];

/**
 * Le planning des gardes (Fiche § 5) sur sept jours : tout le monde le lit,
 * la surveillante le compose. La base refuse de mettre de garde une personne
 * marquée absente ce jour-là.
 */
export default function GardesScreen() {
  const { t, locale } = useTranslation();
  const { role } = useAuth();
  const rowDirection = useRowDirection();
  const { data: gardes, isPending } = useGardes();
  const annuler = useAnnulerGarde();
  // Two taps to remove a duty: the first arms it, the second removes it.
  const [aRetirer, setARetirer] = useState<string | null>(null);
  const compose = peut(role, 'gardes');
  const jours = Array.from({ length: 7 }, (_, i) => aujourdhui(i));
  const libelleJour = (j: string) =>
    new Date(`${j}T12:00:00+01:00`).toLocaleDateString(locale === 'ar' ? 'ar-TN' : 'fr-FR', { timeZone: 'Africa/Tunis', weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <Screen>
      <View style={styles.entete}>
        <Text variant="headlineMd" tone="onSurface">
          {t('navGardes')}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
          {t('guardIntro')}
        </Text>
      </View>
      {compose ? <Planifier jours={jours} libelleJour={libelleJour} /> : null}
      {annuler.error ? (
        <Text variant="bodyMd" tone="error" role="alert">{annuler.error.message}</Text>
      ) : null}
      {isPending ? (
        <SkeletonList rows={7} />
      ) : (
        jours.map((j) => {
          const duJour = (gardes ?? []).filter((g) => g.jour === j);
          return (
            <Card key={j} style={styles.jour}>
              <Text variant="labelLg" tone="onSurface" style={styles.capitale}>
                {libelleJour(j)}
              </Text>
              {duJour.length === 0 ? (
                <Text variant="bodyMd" tone="onSurfaceVariant">
                  {t('guardNone')}
                </Text>
              ) : (
                TYPES.map(([type, label]) => {
                  const liste = duJour.filter((g) => g.type === type);
                  return liste.length === 0 ? null : (
                    <Row key={type} style={[styles.ligne, rowDirection]}>
                      <Text variant="labelSm" tone="onSurfaceVariant" style={styles.type}>
                        {t(label)}
                      </Text>
                      <Row style={[styles.personnes, rowDirection]}>
                        {liste.map((g) => (
                          <Pressable
                            key={g.id}
                            accessibilityRole="button"
                            accessibilityHint={compose ? t('guardRemove') : undefined}
                            disabled={!compose}
                            onPress={() => {
                              if (aRetirer !== g.id) return setARetirer(g.id);
                              setARetirer(null);
                              annuler.mutate(g.id);
                            }}
                            style={styles.personne}
                          >
                            <Text variant="labelSm" tone="onPrimaryContainer">
                              {g.personne
                                ? `${g.personne.prenom} ${g.personne.nom} · ${t(ROLE_LABEL[g.personne.role as AppRole])}`
                                : '—'}
                              {compose ? (aRetirer === g.id ? `  · ${t('guardRemoveConfirm')}` : '  ✕') : ''}
                            </Text>
                          </Pressable>
                        ))}
                      </Row>
                    </Row>
                  );
                })
              )}
            </Card>
          );
        })
      )}
    </Screen>
  );
}

function Planifier({ jours, libelleJour }: { jours: string[]; libelleJour: (j: string) => string }) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const planifier = usePlanifierGarde();
  const [jour, setJour] = useState(jours[0]!);
  const [type, setType] = useState<Garde['type']>('nuit');
  const [cherche, setCherche] = useState('');
  const [qui, setQui] = useState<string | null>(null);
  // Les présents d'abord, les moins chargés ce jour-là en tête (charge_personnel).
  const { data: charge } = useChargePersonnel(jour);
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);
  const proposes = useMemo(() => {
    const terme = plier(cherche.trim());
    return (charge ?? []).filter((c) => !terme || plier(`${c.prenom} ${c.nom}`).includes(terme)).slice(0, 8);
  }, [charge, cherche]);
  const puce = (actif: boolean) => [styles.choix, actif && styles.choixActif];

  return (
    <Card style={styles.gap}>
      <Text variant="labelLg" tone="onSurface">
        {t('guardPlan')}
      </Text>
      <Row style={[styles.choixLigne, rowDirection]}>
        {jours.map((j) => (
          <Pressable key={j} accessibilityRole="radio" aria-checked={jour === j} onPress={() => setJour(j)} style={puce(jour === j)}>
            <Text variant="labelSm" tone={jour === j ? 'onPrimary' : 'onSurface'} style={styles.capitale}>
              {libelleJour(j).split(' ').slice(0, 2).join(' ')}
            </Text>
          </Pressable>
        ))}
      </Row>
      <Row style={[styles.choixLigne, rowDirection]}>
        {TYPES.map(([k, label]) => (
          <Pressable key={k} accessibilityRole="radio" aria-checked={type === k} onPress={() => setType(k)} style={puce(type === k)}>
            <Text variant="labelSm" tone={type === k ? 'onPrimary' : 'onSurface'}>
              {t(label)}
            </Text>
          </Pressable>
        ))}
      </Row>
      <TextInput
        value={cherche}
        onChangeText={setCherche}
        placeholder={t('messagesSearchPerson')}
        placeholderTextColor={color.placeholder}
        accessibilityLabel={t('messagesSearchPerson')}
        style={styles.saisie}
      />
      <Row style={[styles.choixLigne, rowDirection]}>
        {proposes.map((c) => (
          <Pressable
            key={c.profile_id}
            accessibilityRole="radio"
            aria-checked={qui === c.profile_id} aria-disabled={c.absent}
            disabled={c.absent}
            onPress={() => setQui(c.profile_id)}
            style={puce(qui === c.profile_id)}
          >
            <Text variant="labelSm" tone={qui === c.profile_id ? 'onPrimary' : c.absent ? 'onSurfaceVariant' : 'onSurface'}>
              {c.prenom} {c.nom} · {t(ROLE_LABEL[c.role as AppRole])} · {c.absent ? t('guardAbsent') : t('guardLoad', { n: c.interventions })}
              {c.garde ? ` · ${t('guardAlready')}` : ''}
            </Text>
          </Pressable>
        ))}
      </Row>
      {retour ? (
        <Text variant="bodyMd" tone={retour.ok ? 'primary' : 'error'}>
          {retour.texte}
        </Text>
      ) : null}
      <Button
        label={t('guardAdd')}
        disabled={!qui}
        loading={planifier.isPending}
        onPress={async () => {
          if (!qui) return;
          setRetour(null);
          try {
            await planifier.mutateAsync({ personne: qui, jour, type });
            setRetour({ ok: true, texte: t('stockSaved') });
          } catch (e) {
            setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
          }
        }}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  entete: { gap: space.xs },
  paragraphe: { maxWidth: 640 },
  gap: { gap: space.sm },
  capitale: { textTransform: 'capitalize' },
  jour: { gap: space.xs },
  ligne: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  type: { minWidth: 96 },
  personnes: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  personne: {
    backgroundColor: color.primaryContainer,
    borderRadius: radius.full,
    justifyContent: 'center',
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  choixLigne: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choix: {
    borderColor: color.outlineVariant,
    borderRadius: radius.full,
    borderWidth: 1,
    justifyContent: 'center',
    // Un nom long (« … · déjà de garde ») revient à la ligne au lieu de sortir de l'écran du téléphone.
    maxWidth: '100%',
    minHeight: touchTarget,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  choixActif: { backgroundColor: color.primary, borderColor: color.primary },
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
});
