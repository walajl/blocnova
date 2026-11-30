import { MaterialIcons } from '@expo/vector-icons';
import { Redirect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  Button,
  Card,
  Grid,
  Input,
  Row,
  Screen,
  Text,
} from '@/components/ui';
import { AbsenceLigne } from '@/features/absences/AbsenceLigne';
import { aujourdhui, useAbsences } from '@/features/absences/absences';
import { useAuth } from '@/features/auth/AuthProvider';
import { lireDate } from '@/features/documents/NouveauPatient';
import { peut } from '@/features/navigation/capabilities';
import { ROLE_KEYS } from '@/features/interventions/components/EquipesCard';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, radius, space, touchTarget } from '@/theme/tokens';
import { APP_ROLES, type AppRole, type Profile } from '@/types/domain';

interface Service {
  id: string;
  nom: string;
}

type AdminProfile = Profile & { created_at?: string; equipe_id?: string | null };
type Equipe = { id: string; nom: string };

const roleKeys = ROLE_KEYS;
// Ces rôles ne se donnent et ne se gèrent que par un chef de service ou un administrateur (base et fonction admin-users).
const DIRECTION: AppRole[] = ['chef_service', 'administrateur'];

export default function PersonnelScreen() {
  const { client, role } = useAuth();
  const { t } = useTranslation();
  const canAdminister = role === 'chef_service' || role === 'surveillant' || role === 'administrateur';
  const dirige = role === 'chef_service' || role === 'administrateur';
  const [roleEdite, setRoleEdite] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<AdminProfile[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  const [nouvelleEquipe, setNouvelleEquipe] = useState('');
  const [matricule, setMatricule] = useState('');
  const [nom, setNom] = useState('');
  const [prenom, setPrenom] = useState('');
  const [selectedRole, setSelectedRole] = useState<AppRole>('chirurgien');
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Carnet du 15/10 : la surveillante marque les absences, jour par jour.
  const [jourSaisi, setJourSaisi] = useState('');
  const [decalage, setDecalage] = useState(0);
  const jourLu = lireDate(jourSaisi);
  const jour = jourSaisi.trim() ? (jourLu ?? null) : aujourdhui(decalage);
  const { data: absences } = useAbsences(jour);

  const loadDirectory = useCallback(async () => {
    if (!client || !canAdminister) return;
    const [{ data: profileRows, error: profileError }, { data: serviceRows }, { data: equipeRows }] = await Promise.all([
      client.from('profiles').select('id, matricule, nom, prenom, role, service_id, actif, created_at, equipe_id').order('nom'),
      client.from('services').select('id, nom').order('nom'),
      client.from('equipes').select('id, nom').order('nom'),
    ]);
    if (profileError) {
      setError(profileError.message);
      return;
    }
    setProfiles((profileRows ?? []) as AdminProfile[]);
    setServices((serviceRows ?? []) as Service[]);
    setEquipes((equipeRows ?? []) as Equipe[]);
  }, [canAdminister, client]);

  // Carnet, point 7 : les équipes qui se passent le relais. Écritures directes,
  // que RLS réserve à l'administration (et que la base refuse à tout autre).
  const creerEquipe = async () => {
    if (!client || !nouvelleEquipe.trim()) return;
    setBusy(true);
    setError('');
    setMessage('');
    const { error: e } = await client.from('equipes').insert({ nom: nouvelleEquipe.trim() });
    setBusy(false);
    if (e) {
      setError(e.message);
      return;
    }
    setNouvelleEquipe('');
    setMessage(t('personnelTeamCreated'));
    await loadDirectory();
  };

  const affecterEquipe = async (profile: AdminProfile, equipeId: string | null) => {
    if (!client) return;
    setBusy(true);
    setError('');
    setMessage('');
    const { error: e } = await client.from('profiles').update({ equipe_id: equipeId }).eq('id', profile.id);
    setBusy(false);
    if (e) {
      setError(e.message);
      return;
    }
    setMessage(t('personnelUpdated'));
    await loadDirectory();
  };

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const invokeAdmin = useCallback(async (body: Record<string, unknown>) => {
    if (!client) throw new Error(t('personnelServerUnavailable'));
    const result = await client.functions.invoke('admin-users', { body });
    if (result.error) throw new Error(result.error.message || t('personnelActionError'));
    return result.data as { profile?: AdminProfile; temporary_password?: string };
  }, [client, t]);

  const createUser = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    setTemporaryPassword('');
    try {
      const result = await invokeAdmin({
        action: 'create', matricule, nom, prenom, role: selectedRole, service_id: serviceId,
      });
      setTemporaryPassword(result.temporary_password ?? '');
      setMessage(t('personnelCreated'));
      setMatricule('');
      setNom('');
      setPrenom('');
      await loadDirectory();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('personnelActionError'));
    } finally {
      setBusy(false);
    }
  };

  const updateActive = async (profile: AdminProfile) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await invokeAdmin({ action: 'set_active', user_id: profile.id, active: !profile.actif });
      setMessage(t('personnelUpdated'));
      await loadDirectory();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('personnelActionError'));
    } finally {
      setBusy(false);
    }
  };

  const changerRole = async (profile: AdminProfile, nouveau: AppRole) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await invokeAdmin({ action: 'set_role', user_id: profile.id, role: nouveau });
      setMessage(t('personnelUpdated'));
      setRoleEdite(null);
      await loadDirectory();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('personnelActionError'));
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async (profile: AdminProfile) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await invokeAdmin({ action: 'reset_password', user_id: profile.id });
      setTemporaryPassword(result.temporary_password ?? '');
      setMessage(t('personnelPasswordReset'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('personnelActionError'));
    } finally {
      setBusy(false);
    }
  };

  const roleOptions = useMemo(
    () =>
      APP_ROLES.filter((value) => dirige || !DIRECTION.includes(value)).map((value) => ({ value, label: t(roleKeys[value]) })),
    [t, dirige],
  );

  if (!canAdminister) return <Redirect href="/" />;

  return (
    <Screen>
      <Row style={styles.heading}>
        <View style={styles.headingCopy}>
          <Text variant="headlineMd" tone="onSurface">{t('personnelTitle')}</Text>
          <Text variant="bodyMd" tone="onSurfaceVariant">{t('personnelSubtitle')}</Text>
        </View>
        <MaterialIcons name="manage-accounts" size={32} color={color.primary} />
      </Row>

      {message ? <Card accent="primary"><Text tone="primary">{message}</Text></Card> : null}
      {error ? <Card accent="error"><Text tone="error">{error}</Text></Card> : null}
      {temporaryPassword ? (
        <Card accent="warning" style={styles.passwordCard}>
          <Text variant="labelSm" tone="onSurfaceVariant">{t('personnelTemporaryPassword').toUpperCase()}</Text>
          <Text variant="monoData" tone="onSurface">{temporaryPassword}</Text>
          <Text variant="bodyMd" tone="onSurfaceVariant">{t('personnelTemporaryPasswordHint')}</Text>
        </Card>
      ) : null}

      <Grid minColumnWidth={340}>
        <Card style={styles.formCard}>
          <Text variant="titleMd" tone="onSurface">{t('personnelCreate')}</Text>
          <Input label={t('personnelMatricule')} icon="badge" value={matricule} onChangeText={setMatricule} autoCapitalize="characters" placeholder="BN-10013" />
          <Input label={t('personnelPrenom')} icon="person" value={prenom} onChangeText={setPrenom} />
          <Input label={t('personnelNom')} icon="person-outline" value={nom} onChangeText={setNom} />

          <Text variant="labelSm" tone="onSurface">{t('personnelRole')}</Text>
          <View style={styles.options}>
            {roleOptions.map((option) => (
              <Option key={option.value} label={option.label} selected={selectedRole === option.value} onPress={() => setSelectedRole(option.value)} />
            ))}
          </View>

          <Text variant="labelSm" tone="onSurface">{t('personnelService')}</Text>
          <View style={styles.options}>
            <Option label={t('personnelNoService')} selected={!serviceId} onPress={() => setServiceId(null)} />
            {services.map((service) => (
              <Option key={service.id} label={service.nom} selected={serviceId === service.id} onPress={() => setServiceId(service.id)} />
            ))}
          </View>
          <Button label={t('personnelCreateAction')} onPress={() => void createUser()} loading={busy} block />

          <Text variant="titleMd" tone="onSurface">{t('personnelTeams')}</Text>
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {equipes.length > 0 ? equipes.map((e) => e.nom).join(' · ') : t('personnelTeamNone')}
          </Text>
          <Input
            label={t('personnelTeamNew')}
            icon="groups"
            value={nouvelleEquipe}
            onChangeText={setNouvelleEquipe}
            placeholder="Équipe C"
          />
          <Button
            label={t('personnelTeamCreate')}
            variant="secondary"
            onPress={() => void creerEquipe()}
            disabled={busy || !nouvelleEquipe.trim()}
            block
          />
        </Card>

        <Card style={styles.directoryCard}>
          <Text variant="titleMd" tone="onSurface">{t('personnelDirectory')}</Text>
          <Text variant="labelSm" tone="onSurfaceVariant">{t('absDay').toUpperCase()}</Text>
          <View style={styles.options}>
            <Option label={t('absToday')} selected={!jourSaisi.trim() && decalage === 0} onPress={() => { setJourSaisi(''); setDecalage(0); }} />
            <Option label={t('absTomorrow')} selected={!jourSaisi.trim() && decalage === 1} onPress={() => { setJourSaisi(''); setDecalage(1); }} />
          </View>
          <Input
            label={t('absOtherDay')}
            placeholder="jj/mm/aaaa"
            icon="event"
            mono
            value={jourSaisi}
            onChangeText={setJourSaisi}
            error={jourSaisi.trim() && !jourLu ? t('patDateInvalid') : null}
          />
          {jour ? (
            <Text variant="bodyMd" tone="onSurfaceVariant">
              {t('absCount', { n: absences?.size ?? 0, jour: new Date(jour + 'T12:00:00+01:00').toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis', weekday: 'long', day: 'numeric', month: 'long' }) })}
            </Text>
          ) : null}
          {profiles.map((profile) => (
            <View key={profile.id} style={styles.profileRow}>
              <View style={styles.profileCopy}>
                <Text variant="titleMd" tone="onSurface">{profile.prenom} {profile.nom.toUpperCase()}</Text>
                <Text variant="monoData" tone="onSurfaceVariant">{profile.matricule}</Text>
                <Text variant="bodyMd" tone="onSurfaceVariant">{t(roleKeys[profile.role])}{profile.service_id ? ` · ${services.find((item) => item.id === profile.service_id)?.nom ?? ''}` : ''}</Text>
              </View>
              {equipes.length > 0 ? (
                <View style={styles.options}>
                  <Option
                    label={t('personnelTeamNone')}
                    selected={!profile.equipe_id}
                    onPress={() => void affecterEquipe(profile, null)}
                  />
                  {equipes.map((e) => (
                    <Option
                      key={e.id}
                      label={e.nom}
                      selected={profile.equipe_id === e.id}
                      onPress={() => void affecterEquipe(profile, e.id)}
                    />
                  ))}
                </View>
              ) : null}
              {jour ? (
                <AbsenceLigne
                  profileId={profile.id}
                  jour={jour}
                  absence={absences?.get(profile.id)}
                  peutMarquer={peut(role, 'absences')}
                />
              ) : null}
              {roleEdite === profile.id ? (
                <View style={styles.options}>
                  {roleOptions.map((option) => (
                    <Option key={option.value} label={option.label} selected={profile.role === option.value} onPress={() => void changerRole(profile, option.value)} />
                  ))}
                </View>
              ) : null}
              {DIRECTION.includes(profile.role) && !dirige ? null : (
              <View style={styles.profileActions}>
                <Text variant="labelSm" style={{ color: profile.actif ? color.primary : color.error }}>
                  {profile.actif ? t('personnelActive') : t('personnelInactive')}
                </Text>
                <Button label={profile.actif ? t('personnelDeactivate') : t('personnelReactivate')} variant={profile.actif ? 'danger' : 'secondary'} onPress={() => void updateActive(profile)} disabled={busy} />
                <Button label={t('personnelResetPassword')} variant="secondary" onPress={() => void resetPassword(profile)} disabled={busy} />
                <Button label={t('personnelChangeRole')} variant="secondary" onPress={() => setRoleEdite(roleEdite === profile.id ? null : profile.id)} disabled={busy} />
              </View>
              )}
            </View>
          ))}
          {profiles.length === 0 ? <Text tone="onSurfaceVariant">{t('personnelNoStaff')}</Text> : null}
        </Card>
      </Grid>
    </Screen>
  );
}

function Option({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" aria-checked={selected} onPress={onPress} style={[styles.option, selected && styles.optionSelected]}>
      <Text variant="bodyMd" style={{ color: selected ? color.onPrimary : color.onSurface }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heading: { alignItems: 'center', justifyContent: 'space-between' },
  headingCopy: { flex: 1, gap: space.xs },
  passwordCard: { gap: space.xs },
  formCard: { gap: space.md },
  directoryCard: { gap: space.md },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  option: { borderColor: color.outlineVariant, borderRadius: radius.base, borderWidth: 1, minHeight: touchTarget, justifyContent: 'center', paddingHorizontal: space.sm },
  optionSelected: { backgroundColor: color.primary, borderColor: color.primary },
  profileRow: { borderTopColor: color.outlineVariant, borderTopWidth: 1, gap: space.sm, paddingTop: space.md },
  profileCopy: { gap: space.xs },
  profileActions: { alignItems: 'flex-start', gap: space.xs },
});
