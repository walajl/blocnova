import { MaterialIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { Avatar, Button, Card, Input, Row, StatusChip, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, space, touchTarget } from '@/theme/tokens';

import {
  useChecklistOms,
  useDeclarerSallePropre,
  useEnregistrerChecklistOms,
  useEnvoyerRemarque,
  useEquipes,
  useItemsOms,
  usePrendrePoste,
  useVigilances,
} from '../hooks/useInterventions';
import type { MomentOms, Vigilance } from '../services/interventions';
import { nomCourt, type Intervention } from '../types';

const TITRE_MOMENT: Record<MomentOms, TranslationKey> = {
  sign_in: 'omsSignIn',
  time_out: 'omsTimeOut',
  sign_out: 'omsSignOut',
};

/**
 * Un temps de la checklist OMS.
 *
 * Les items viennent de la base (Zero-Static), l'état enregistré aussi, et
 * « complet » est calculé par `enregistrer_checklist_oms()` : l'écran coche, la
 * base juge. Au Sign Out, cocher « compte correct » sur un compte faux est
 * refusé avec l'écart en clair — c'est ce message que l'on affiche.
 */
export function ChecklistOmsCard({
  interventionId,
  moment,
  close,
}: {
  interventionId: string;
  moment: MomentOms;
  /** Intervention terminée ou annulée : on montre, on ne modifie plus. */
  close: boolean;
}) {
  const { role } = useAuth();
  const { t, locale } = useTranslation();
  const { data: items } = useItemsOms();
  const { data: faits } = useChecklistOms(interventionId);
  const enregistrer = useEnregistrerChecklistOms(interventionId);

  const enregistre = (faits ?? []).find((f) => f.moment === moment);
  const [coches, setCoches] = useState<Record<string, boolean>>({});
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);

  // Repartir de ce que la base a gardé dès qu'elle répond.
  useEffect(() => {
    if (enregistre) setCoches(enregistre.items);
  }, [enregistre]);

  const lignes = (items ?? []).filter((i) => i.moment === moment);
  const modifiable = peut(role, 'oms') && !close;

  async function valider() {
    setRetour(null);
    try {
      await enregistrer.mutateAsync({ moment, items: coches });
      setRetour({ ok: true, texte: t('omsEnregistre') });
    } catch (e) {
      setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
    }
  }

  return (
    <Card style={styles.gap}>
      <Row style={styles.entete}>
        <Text variant="labelSm" tone="onSurfaceVariant" style={styles.flex}>
          {t('omsTitre').toUpperCase()} · {t(TITRE_MOMENT[moment]).toUpperCase()}
        </Text>
        {enregistre?.complete ? (
          <StatusChip label={t('omsComplet')} tone="success" glyph="✓" />
        ) : (
          <StatusChip label={t('omsAFaire')} tone="warning" glyph="!" />
        )}
      </Row>

      {lignes.map((item) => (
        <Case
          key={item.cle}
          label={locale === 'ar' ? item.libelle_ar : item.libelle_fr}
          value={!!coches[item.cle]}
          disabled={!modifiable}
          onToggle={() => setCoches((c) => ({ ...c, [item.cle]: !c[item.cle] }))}
        />
      ))}

      {retour ? (
        <Text variant="bodyMd" tone={retour.ok ? 'primary' : 'error'}>{retour.texte}</Text>
      ) : null}

      {modifiable ? (
        <Button
          label={t('omsValider')}
          block
          loading={enregistrer.isPending}
          onPress={() => void valider()}
        />
      ) : null}
    </Card>
  );
}

/**
 * L'équipe désignée, et le choix du poste avant l'acte.
 *
 * Le carnet : « instrumentiste et panseur doivent choisir avant l'acte s'ils
 * prennent le rôle d'instrumentiste ou de panseur ». `prendre_poste()` refuse
 * un poste déjà tenu par un collègue et libère l'autre si on change d'avis.
 */
export function EquipeCard({ intervention }: { intervention: Intervention }) {
  const { role, profile } = useAuth();
  const { t } = useTranslation();
  const prendre = usePrendrePoste(intervention.id);
  const [erreur, setErreur] = useState<string | null>(null);

  const avantActe = intervention.statut === 'planifiee' || intervention.statut === 'patient_pret';
  const moi = profile?.id;

  async function choisir(poste: 'instrumentiste' | 'panseur') {
    setErreur(null);
    try {
      await prendre.mutateAsync(poste);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : t('stateError'));
    }
  }

  const ligne = (label: TranslationKey, p: Intervention['chirurgien'], estMoi: boolean) => (
    <Row style={styles.membre}>
      <Text variant="labelSm" tone="onSurfaceVariant" style={styles.fonction}>
        {t(label).toUpperCase()}
      </Text>
      {p ? <Avatar nom={p.nom} prenom={p.prenom} size={28} /> : null}
      <Text variant="bodyLg" tone="onSurface" style={styles.flex} numberOfLines={1}>
        {nomCourt(p)}
      </Text>
      {estMoi ? <StatusChip label={t('equipeMoi')} tone="info" glyph="●" /> : null}
    </Row>
  );

  return (
    <Card style={styles.gap}>
      <Text variant="labelSm" tone="onSurfaceVariant">{t('equipeTitre').toUpperCase()}</Text>
      {ligne('roleChirurgien', intervention.chirurgien, !!moi && intervention.chirurgien_id === moi)}
      {ligne('roleInstrumentiste', intervention.instrumentiste, !!moi && intervention.instrumentiste_id === moi)}
      {ligne('rolePanseur', intervention.panseur, !!moi && intervention.panseur_id === moi)}

      {peut(role, 'poste') && avantActe ? (
        <>
          <Text variant="bodyMd" tone="onSurfaceVariant">{t('posteIntro')}</Text>
          <Row style={styles.choix}>
            <Button
              label={t('posteInstrumentiste')}
              variant={intervention.instrumentiste_id === moi ? 'primary' : 'secondary'}
              loading={prendre.isPending && prendre.variables === 'instrumentiste'}
              onPress={() => void choisir('instrumentiste')}
            />
            <Button
              label={t('postePanseur')}
              variant={intervention.panseur_id === moi ? 'primary' : 'secondary'}
              loading={prendre.isPending && prendre.variables === 'panseur'}
              onPress={() => void choisir('panseur')}
            />
          </Row>
        </>
      ) : null}
      {erreur ? <Text variant="bodyMd" tone="error">{erreur}</Text> : null}
    </Card>
  );
}

const DESTINATAIRES: { role: string; label: TranslationKey }[] = [
  { role: 'surveillant', label: 'roleSurveillant' },
  { role: 'instrumentiste', label: 'roleInstrumentiste' },
  { role: 'panseur', label: 'rolePanseur' },
  { role: 'chirurgien', label: 'roleChirurgien' },
  { role: 'chef_service', label: 'roleChefService' },
  { role: 'resident', label: 'roleResident' },
];

/**
 * Une remarque à l'équipe : position du patient, matériel, particularité.
 *
 * C'est aussi la passation entre équipes — l'équipe sortante choisit à qui elle
 * s'adresse. Chaque destinataire la reçoit dans ses alertes. Jamais
 * « critique » : l'urgence passe par la checklist, qui déclenche l'alerte bloc.
 */
export function RemarqueCard({ interventionId }: { interventionId: string | null }) {
  const { role } = useAuth();
  const { t } = useTranslation();
  const envoyer = useEnvoyerRemarque(interventionId);
  const { data: equipes } = useEquipes();
  const [choisis, setChoisis] = useState<string[]>(['surveillant']);
  const [equipesChoisies, setEquipesChoisies] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);

  if (!peut(role, 'remarquer')) return null;

  async function valider() {
    setRetour(null);
    try {
      await envoyer.mutateAsync({ destinataires: choisis, equipes: equipesChoisies, message });
      setMessage('');
      setRetour({ ok: true, texte: t('remarqueEnvoyee') });
    } catch (e) {
      setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
    }
  }

  return (
    <Card style={styles.gap}>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {t(interventionId ? 'remarqueTitre' : 'passationTitre').toUpperCase()}
      </Text>
      <Text variant="bodyMd" tone="onSurfaceVariant">{t('remarqueIntro')}</Text>
      <Text variant="labelSm" tone="onSurfaceVariant">{t('remarqueRoles').toUpperCase()}</Text>
      <Row style={styles.choix}>
        {DESTINATAIRES.map((d) => {
          const actif = choisis.includes(d.role);
          return (
            <Button
              key={d.role}
              label={t(d.label)}
              variant={actif ? 'primary' : 'secondary'}
              onPress={() =>
                setChoisis((c) => (actif ? c.filter((r) => r !== d.role) : [...c, d.role]))
              }
            />
          );
        })}
      </Row>
      {/* Carnet, point 7 : l'équipe sortante écrit à l'équipe qui prend la
          relève. Chaque membre de l'équipe choisie la reçoit dans ses alertes. */}
      {(equipes ?? []).length > 0 ? (
        <>
          <Text variant="labelSm" tone="onSurfaceVariant">{t('remarqueEquipes').toUpperCase()}</Text>
          <Row style={styles.choix}>
            {(equipes ?? []).map((e) => {
              const actif = equipesChoisies.includes(e.id);
              return (
                <Button
                  key={e.id}
                  label={e.nom}
                  variant={actif ? 'primary' : 'secondary'}
                  onPress={() =>
                    setEquipesChoisies((c) => (actif ? c.filter((x) => x !== e.id) : [...c, e.id]))
                  }
                />
              );
            })}
          </Row>
        </>
      ) : null}
      <Input
        label={t('remarqueLabel')}
        placeholder={t('remarquePlaceholder')}
        value={message}
        onChangeText={setMessage}
        multiline
        maxLength={1000}
      />
      {retour ? (
        <Text variant="bodyMd" tone={retour.ok ? 'primary' : 'error'}>{retour.texte}</Text>
      ) : null}
      <Button
        label={t('remarqueEnvoyer')}
        block
        loading={envoyer.isPending}
        disabled={!message.trim() || (choisis.length === 0 && equipesChoisies.length === 0)}
        onPress={() => void valider()}
      />
    </Card>
  );
}

function Case({
  label,
  value,
  disabled,
  onToggle,
}: {
  label: string;
  value: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const rowDirection = useRowDirection();
  return (
    <Pressable
      // `role` et `aria-*`, pas `accessibilityRole` : react-native-web ne rend
      // pas « checkbox » par l'ancienne propriété, et un lecteur d'écran — comme
      // la répétition de la démonstration — ne voyait aucune case.
      role="checkbox"
      aria-checked={value}
      aria-disabled={disabled}
      aria-label={label}
      disabled={disabled}
      onPress={onToggle}
      style={[styles.case, rowDirection]}
    >
      <MaterialIcons
        name={value ? 'check-box' : 'check-box-outline-blank'}
        size={24}
        color={value ? color.primary : color.outline}
      />
      <Text variant="bodyLg" tone="onSurface" style={styles.flex}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  flex: { flex: 1 },
  entete: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  case: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget },
  membre: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget },
  fonction: { minWidth: 120 },
  choix: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
});

/**
 * Les vigilances du moment : heure proche, plateau encore en stérilisation,
 * salle non déclarée propre. La base choisit ce que chaque rôle voit ; l'écran
 * n'affiche rien quand tout va bien — une carte vide habitue à l'ignorer.
 */
export function VigilancesCard() {
  const { t } = useTranslation();
  const { data } = useVigilances();
  if (!data || data.length === 0) return null;

  return (
    <Card accent="warning" style={styles.gap}>
      <Text variant="labelSm" tone="onSurfaceVariant">{t('vigilancesTitre').toUpperCase()}</Text>
      {data.map((v, n) => (
        <Row key={`${v.genre}-${v.intervention_id ?? v.salle_id}-${n}`} style={styles.membre}>
          <MaterialIcons name={ICONE_VIGILANCE[v.genre]} size={20} color={color.warning} />
          <Text variant="bodyMd" tone="onSurface" style={styles.flex}>{v.message}</Text>
        </Row>
      ))}
    </Card>
  );
}

const ICONE_VIGILANCE: Record<Vigilance['genre'], keyof typeof MaterialIcons.glyphMap> = {
  intervention_proche: 'schedule',
  plateau_en_sterilisation: 'sanitizer',
  salle_non_nettoyee: 'cleaning-services',
};

/** Déclarer la salle propre après l'acte — ceux qui sont en salle. */
export function SallePropreButton({ salleId, code }: { salleId: string; code: string }) {
  const { role } = useAuth();
  const { t } = useTranslation();
  const declarer = useDeclarerSallePropre();
  const [erreur, setErreur] = useState<string | null>(null);
  if (!peut(role, 'nettoyer')) return null;

  return (
    <>
      <Button
        label={t('sallePropre', { salle: code })}
        variant="secondary"
        block
        loading={declarer.isPending}
        onPress={() => {
          setErreur(null);
          declarer.mutateAsync(salleId).catch((e: unknown) =>
            setErreur(e instanceof Error ? e.message : t('stateError')),
          );
        }}
      />
      {erreur ? <Text variant="bodyMd" tone="error">{erreur}</Text> : null}
    </>
  );
}
