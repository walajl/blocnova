import { MaterialIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Button, Card, Input, Row, StatusChip, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import { useTranslation, type TranslationKey } from '@/i18n';
import type { AppRole } from '@/types/domain';
import { color, space, touchTarget } from '@/theme/tokens';

import {
  useAnomalies,
  useChecklistOms,
  useDeclarerAnomalie,
  useDeclarerSallePropre,
  useEnregistrerTemps,
  useResoudreAnomalie,
  useEnregistrerChecklistOms,
  useEnvoyerRemarque,
  useEquipes,
  useItemsOms,
  usePrendrePoste,
  useRecommandations,
  useVigilances,
} from '../hooks/useInterventions';
import type { CategorieAnomalie, MomentOms, Vigilance } from '../services/interventions';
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

const DESTINATAIRES: { role: AppRole; label: TranslationKey }[] = [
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
  const [choisis, setChoisis] = useState<AppRole[]>(['surveillant']);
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
  anomalie_ouverte: 'report-problem',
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

const hhmm = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '--:--';

/** « 08:42 » aujourd'hui, ou null si la saisie est vide ; undefined si illisible. */
function lireHeure(texte: string): Date | null | undefined {
  const brut = texte.trim();
  if (!brut) return null;
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(brut);
  if (!m) return undefined;
  const d = new Date();
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return d;
}

/**
 * Carnet, point 13 : le temps d'opération, mis par l'instrumentiste et par le
 * chirurgien de l'acte. Tout le monde le lit ; la base décide qui l'écrit et
 * refuse une heure future ou une fin avant le début.
 */
export function TempsOperatoireCard({ intervention }: { intervention: Intervention }) {
  const { role, profile } = useAuth();
  const { t } = useTranslation();
  const enregistrer = useEnregistrerTemps(intervention.id);
  const [heure, setHeure] = useState('');
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);

  const monActe = role !== 'chirurgien' || intervention.chirurgien_id === profile?.id;
  const peutEcrire = peut(role, 'temps') && monActe;
  const duree =
    intervention.heure_debut && intervention.heure_fin
      ? Math.round((new Date(intervention.heure_fin).getTime() - new Date(intervention.heure_debut).getTime()) / 60000)
      : null;

  async function noter(moment: 'debut' | 'fin') {
    setRetour(null);
    const h = lireHeure(heure);
    if (h === undefined) {
      setRetour({ ok: false, texte: t('progHeureInvalide') });
      return;
    }
    try {
      await enregistrer.mutateAsync({ moment, heure: h });
      setHeure('');
      setRetour({ ok: true, texte: t('tempsEnregistre') });
    } catch (e) {
      setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
    }
  }

  return (
    <Card style={styles.gap}>
      <Text variant="labelSm" tone="onSurfaceVariant">{t('tempsTitre').toUpperCase()}</Text>
      <Row style={styles.choix}>
        <Text variant="monoData" tone="onSurface">{t('tempsDebut')} {hhmm(intervention.heure_debut)}</Text>
        <Text variant="monoData" tone="onSurface">{t('tempsFin')} {hhmm(intervention.heure_fin)}</Text>
        {duree !== null ? (
          <Text variant="monoData" tone="onSurface">{t('tempsDuree')} {duree} min</Text>
        ) : null}
      </Row>
      {peutEcrire && ['patient_pret', 'en_cours'].includes(intervention.statut) ? (
        <>
          <Input
            label={t('tempsCorrection')}
            placeholder="08:42"
            icon="schedule"
            mono
            value={heure}
            onChangeText={setHeure}
          />
          <Row style={styles.choix}>
            <Button
              label={t('tempsNoterDebut')}
              variant="secondary"
              loading={enregistrer.isPending && enregistrer.variables?.moment === 'debut'}
              onPress={() => void noter('debut')}
            />
            {intervention.statut === 'en_cours' ? (
              <Button
                label={t('tempsNoterFin')}
                loading={enregistrer.isPending && enregistrer.variables?.moment === 'fin'}
                onPress={() => void noter('fin')}
              />
            ) : null}
          </Row>
        </>
      ) : null}
      {retour ? <Text variant="bodyMd" tone={retour.ok ? 'primary' : 'error'}>{retour.texte}</Text> : null}
    </Card>
  );
}

const CATEGORIES: { cle: CategorieAnomalie; label: TranslationKey }[] = [
  { cle: 'materiel', label: 'anomalieMateriel' },
  { cle: 'sterilite', label: 'anomalieSterilite' },
  { cle: 'patient', label: 'anomaliePatient' },
  { cle: 'comptage', label: 'anomalieComptage' },
  { cle: 'autre', label: 'anomalieAutre' },
];

/**
 * Carnet, point 10 : une anomalie pendant l'acte, déclarée et gérée par le
 * panseur et l'instrumentiste. La surveillante et le chirurgien sont prévenus ;
 * elle reste visible jusqu'à sa résolution, écrite.
 */
export function AnomaliesCard({ intervention }: { intervention: Intervention }) {
  const { role } = useAuth();
  const { t } = useTranslation();
  const { data: anomalies } = useAnomalies(intervention.id);
  const declarer = useDeclarerAnomalie(intervention.id);
  const resoudre = useResoudreAnomalie();
  const [categorie, setCategorie] = useState<CategorieAnomalie>('materiel');
  const [description, setDescription] = useState('');
  const [resolutions, setResolutions] = useState<Record<string, string>>({});
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);

  const enCours = ['patient_pret', 'en_cours'].includes(intervention.statut);
  const peutDeclarer = peut(role, 'anomalie') && enCours;
  const peutResoudre = peut(role, 'resoudre');
  const liste = anomalies ?? [];
  if (!peutDeclarer && liste.length === 0) return null;

  async function envoyer() {
    setRetour(null);
    try {
      await declarer.mutateAsync({ categorie, description });
      setDescription('');
      setRetour({ ok: true, texte: t('anomalieDeclaree') });
    } catch (e) {
      setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
    }
  }

  async function clore(id: string) {
    setRetour(null);
    try {
      await resoudre.mutateAsync({ anomalieId: id, resolution: resolutions[id] ?? '' });
      setResolutions((r) => ({ ...r, [id]: '' }));
    } catch (e) {
      setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
    }
  }

  return (
    <Card style={styles.gap}>
      <Text variant="labelSm" tone="onSurfaceVariant">{t('anomalieTitre').toUpperCase()}</Text>
      {liste.map((a) => (
        <View key={a.id} style={styles.gap}>
          <Row style={styles.entete}>
            <StatusChip
              label={t(CATEGORIES.find((c) => c.cle === a.categorie)?.label ?? 'anomalieAutre')}
              tone={a.resolue_at ? 'success' : 'warning'}
              glyph={a.resolue_at ? '✓' : '!'}
            />
            <Text variant="monoData" tone="onSurfaceVariant">{hhmm(a.declaree_at)}</Text>
          </Row>
          <Text variant="bodyMd" tone="onSurface">{a.description}</Text>
          {a.resolue_at ? (
            <Text variant="bodyMd" tone="onSurfaceVariant">
              {t('anomalieResolue')} {hhmm(a.resolue_at)} : {a.resolution}
            </Text>
          ) : peutResoudre ? (
            <>
              <Input
                label={t('anomalieResolution')}
                value={resolutions[a.id] ?? ''}
                onChangeText={(v) => setResolutions((r) => ({ ...r, [a.id]: v }))}
              />
              <Button
                label={t('anomalieResoudre')}
                variant="secondary"
                disabled={!(resolutions[a.id] ?? '').trim()}
                loading={resoudre.isPending && resoudre.variables?.anomalieId === a.id}
                onPress={() => void clore(a.id)}
              />
            </>
          ) : null}
        </View>
      ))}
      {peutDeclarer ? (
        <>
          <Row style={styles.choix}>
            {CATEGORIES.map((c) => (
              <Button
                key={c.cle}
                label={t(c.label)}
                variant={categorie === c.cle ? 'primary' : 'secondary'}
                onPress={() => setCategorie(c.cle)}
              />
            ))}
          </Row>
          <Input
            label={t('anomalieDescription')}
            placeholder={t('anomaliePlaceholder')}
            value={description}
            onChangeText={setDescription}
            multiline
            maxLength={1000}
          />
          <Button
            label={t('anomalieDeclarer')}
            block
            disabled={!description.trim()}
            loading={declarer.isPending}
            onPress={() => void envoyer()}
          />
        </>
      ) : null}
      {retour ? <Text variant="bodyMd" tone={retour.ok ? 'primary' : 'error'}>{retour.texte}</Text> : null}
    </Card>
  );
}

/**
 * Carnet, points 8 et 11 : la recommandation pour cet acte, tirée de la
 * mémoire du bloc (les cas clos du même acte). Chaque ligne dit d'où elle vient ;
 * rien n'est déclaré ni commandé à la place de l'équipe.
 */
export function RecommandationsCard({ interventionId }: { interventionId: string }) {
  const { t } = useTranslation();
  const { data: r } = useRecommandations(interventionId);
  if (!r) return null;

  return (
    <Card style={styles.gap}>
      <Text variant="labelSm" tone="onSurfaceVariant">{t('recoTitre').toUpperCase()}</Text>
      <Text variant="bodyMd" tone="onSurfaceVariant">
        {r.suffisant ? t('recoBase', { n: r.cas }) : t('recoInsuffisant', { n: r.cas })}
      </Text>
      {r.suffisant ? (
        <>
          {r.duree_mediane_min !== null ? (
            <Text variant="bodyMd" tone="onSurface">{t('recoDuree', { n: r.duree_mediane_min })}</Text>
          ) : null}
          {r.plateaux.length > 0 ? (
            <Text variant="bodyMd" tone="onSurface">
              {t('recoPlateaux')} {r.plateaux.map((p) => `${p.type} (${p.part} %)`).join(', ')}
            </Text>
          ) : null}
          {r.instruments.length > 0 ? (
            <Text variant="bodyMd" tone="onSurface">
              {t('recoInstruments')} {r.instruments.map((i) => `${i.libelle} ×${i.quantite}`).join(', ')}
            </Text>
          ) : null}
          {r.consommables.length > 0 ? (
            <Text variant="bodyMd" tone="onSurface">
              {t('recoConsommables')} {r.consommables.map((c) => `${c.libelle} ≈ ${c.mediane}`).join(', ')}
            </Text>
          ) : null}
          {r.incidents_pct !== null ? (
            <Text variant="bodyMd" tone="onSurface">{t('recoIncidents', { n: r.incidents_pct })}</Text>
          ) : null}
          <Text variant="labelSm" tone="onSurfaceVariant">{t('recoAvertissement')}</Text>
        </>
      ) : null}
    </Card>
  );
}
