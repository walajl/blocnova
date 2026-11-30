import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Input, Row, Screen, SkeletonList, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { useEquipes } from '@/features/interventions/hooks/useInterventions';
import { useCollegues, useEnvoyerMessage, useMarquerLu, useMessages, type Message } from '@/features/messages/messages';
import { peut } from '@/features/navigation/capabilities';
import { ROLE_LABEL } from '@/features/navigation/routes';
import { plier } from '@/features/sterilisation/services/catalogue';
import { useTranslation } from '@/i18n';
import { color, fontFamily, radius, space, touchTarget } from '@/theme/tokens';

/**
 * Messages (maquette du 24/11) : écrire à un collègue ou à une équipe, à propos
 * d'une boîte ou d'une intervention. Ouvert depuis une boîte (`?boite=`) ou
 * depuis « Demander une boîte » (`?texte=&intervention=`), le message arrive
 * déjà commencé. La base décide qui lit quoi.
 */
export default function MessagesScreen() {
  const { t } = useTranslation();
  const { role, profile } = useAuth();
  const { data: messages, isPending, isError } = useMessages();
  const [onglet, setOnglet] = useState<'recus' | 'envoyes'>('recus');
  const rowDirection = useRowDirection();

  const recus = (messages ?? []).filter((m) => m.auteur_id !== profile?.id);
  const envoyes = (messages ?? []).filter((m) => m.auteur_id === profile?.id);
  const liste = onglet === 'recus' ? recus : envoyes;

  return (
    <Screen>
      <View style={styles.entete}>
        <Text variant="headlineMd" tone="onSurface">
          {t('navMessages')}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
          {t('messagesIntro')}
        </Text>
      </View>

      {peut(role, 'message') ? (
        <Rediger />
      ) : (
        <Text variant="bodyMd" tone="onSurfaceVariant">
          {t('messagesReadOnly')}
        </Text>
      )}

      <Row role="tablist" style={[styles.onglets, rowDirection]}>
        {(['recus', 'envoyes'] as const).map((o) => (
          <Pressable
            key={o}
            accessibilityRole="tab"
            aria-selected={onglet === o}
            onPress={() => setOnglet(o)}
            style={[styles.onglet, onglet === o && styles.ongletActif]}
          >
            <Text variant="labelLg" tone={onglet === o ? 'primary' : 'onSurfaceVariant'}>
              {t(o === 'recus' ? 'messagesInbox' : 'messagesOutbox')} · {(o === 'recus' ? recus : envoyes).length}
            </Text>
          </Pressable>
        ))}
      </Row>

      <Card style={styles.liste}>
        {isPending ? (
          <SkeletonList rows={4} />
        ) : isError ? (
          <Text variant="bodyMd" tone="error" role="alert">{t('stateError')}</Text>
        ) : liste.length === 0 ? (
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {t('messagesNone')}
          </Text>
        ) : (
          liste.map((m, i) => <LigneMessage key={m.id} message={m} envoye={onglet === 'envoyes'} premier={i === 0} />)
        )}
      </Card>
    </Screen>
  );
}

function LigneMessage({ message: m, envoye, premier }: { message: Message; envoye: boolean; premier: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const rowDirection = useRowDirection();
  const marquer = useMarquerLu();
  // A team message is read per person (message_lectures), a personal one by its lu_at.
  const nonLu = !envoye && (m.equipe_id ? !(m.lectures ?? []).length : !m.lu_at);
  const qui = envoye
    ? (m.destinataire ? `${m.destinataire.prenom} ${m.destinataire.nom}` : (m.equipe?.nom ?? ''))
    : m.auteur
      ? `${m.auteur.prenom} ${m.auteur.nom} · ${t(ROLE_LABEL[m.auteur.role])}`
      : '';

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => nonLu && marquer.mutate(m.id)}
      style={[styles.message, !premier && styles.filet, nonLu && styles.nonLu]}
    >
      <Row style={[styles.messageTete, rowDirection]}>
        {nonLu ? <View style={styles.point} accessibilityLabel={t('messagesUnread')} /> : null}
        <Text variant="labelLg" tone="onSurface" style={styles.flex} numberOfLines={1}>
          {envoye ? '→ ' : ''}
          {qui}
        </Text>
        <Text variant="monoData" tone="onSurfaceVariant">
          {new Date(m.created_at).toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
        </Text>
      </Row>
      <Text variant="bodyMd" tone="onSurface" style={styles.paragraphe}>
        {m.corps}
      </Text>
      {m.boite ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push(`/boites/${m.boite!.id}` as never)}
          style={[styles.lien, rowDirection]}
        >
          <MaterialCommunityIcons name="cube-outline" size={16} color={color.primary} />
          <Text variant="labelSm" tone="primary">
            {t('messagesAbout', { code: m.boite.code })}
          </Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

function Rediger() {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const { profile } = useAuth();
  const params = useLocalSearchParams<{ texte?: string; boite?: string; intervention?: string; a?: string }>();
  const { data: collegues } = useCollegues();
  const { data: equipes } = useEquipes();
  const envoyer = useEnvoyerMessage();

  const [mode, setMode] = useState<'personne' | 'equipe'>('personne');
  const [cherche, setCherche] = useState('');
  const [personne, setPersonne] = useState<string | null>(params.a ?? null);
  const [equipe, setEquipe] = useState<string | null>(null);
  const [corps, setCorps] = useState(params.texte ?? '');
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);

  // Une demande de boîte va d'abord aux agents de stérilisation.
  const proposes = useMemo(() => {
    const autres = (collegues ?? []).filter((c) => c.id !== profile?.id);
    const terme = plier(cherche.trim());
    const filtres = terme ? autres.filter((c) => plier(`${c.prenom} ${c.nom} ${c.matricule}`).includes(terme)) : autres;
    return [...filtres].sort((a, b) => Number(b.role === 'agent_sterilisation') - Number(a.role === 'agent_sterilisation')).slice(0, 8);
  }, [collegues, cherche, profile?.id]);

  async function envoi() {
    setRetour(null);
    if (mode === 'personne' ? !personne : !equipe) {
      setRetour({ ok: false, texte: t('messagesChooseRecipient') });
      return;
    }
    try {
      await envoyer.mutateAsync({
        corps,
        destinataireId: mode === 'personne' ? (personne ?? undefined) : undefined,
        equipeId: mode === 'equipe' ? (equipe ?? undefined) : undefined,
        boiteId: params.boite,
        interventionId: params.intervention,
      });
      setCorps('');
      setRetour({ ok: true, texte: t('messagesSent') });
    } catch (e) {
      setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
    }
  }

  const choisi = (actif: boolean) => [styles.choix, actif && styles.choixActif];

  return (
    <Card style={styles.rediger}>
      <Text variant="labelLg" tone="onSurface">
        {t('messagesCompose')}
      </Text>
      <Row role="tablist" style={[styles.choixLigne, rowDirection]}>
        {(['personne', 'equipe'] as const).map((m) => (
          <Pressable key={m} accessibilityRole="tab" aria-selected={mode === m} onPress={() => setMode(m)} style={choisi(mode === m)}>
            <Text variant="labelLg" tone={mode === m ? 'onPrimary' : 'onSurface'}>
              {t(m === 'personne' ? 'messagesToPerson' : 'messagesToTeam')}
            </Text>
          </Pressable>
        ))}
      </Row>

      {mode === 'personne' ? (
        <View style={styles.gap}>
          <Input label={t('messagesSearchPerson')} icon="search" value={cherche} onChangeText={setCherche} autoCorrect={false} />
          <Row style={[styles.choixLigne, rowDirection]}>
            {proposes.map((c) => (
              <Pressable key={c.id} accessibilityRole="radio" aria-checked={personne === c.id} onPress={() => setPersonne(c.id)} style={choisi(personne === c.id)}>
                <Text variant="labelSm" tone={personne === c.id ? 'onPrimary' : 'onSurface'}>
                  {c.prenom} {c.nom} · {t(ROLE_LABEL[c.role])}
                </Text>
              </Pressable>
            ))}
          </Row>
        </View>
      ) : (
        <Row style={[styles.choixLigne, rowDirection]}>
          {(equipes ?? []).map((e) => (
            <Pressable key={e.id} accessibilityRole="radio" aria-checked={equipe === e.id} onPress={() => setEquipe(e.id)} style={choisi(equipe === e.id)}>
              <Text variant="labelSm" tone={equipe === e.id ? 'onPrimary' : 'onSurface'}>
                {e.nom}
              </Text>
            </Pressable>
          ))}
        </Row>
      )}

      <TextInput
        value={corps}
        onChangeText={setCorps}
        placeholder={t('messagesBody')}
        placeholderTextColor={color.placeholder}
        accessibilityLabel={t('messagesBody')}
        multiline
        maxLength={1000}
        style={styles.corps}
      />
      {retour ? (
        <Text variant="bodyMd" tone={retour.ok ? 'primary' : 'error'}>
          {retour.texte}
        </Text>
      ) : null}
      <Button label={t('messagesSend')} loading={envoyer.isPending} disabled={!corps.trim()} onPress={() => void envoi()} />
    </Card>
  );
}

const styles = StyleSheet.create({
  entete: { gap: space.xs },
  paragraphe: { maxWidth: 640 },
  flex: { flex: 1 },
  gap: { gap: space.sm },
  onglets: { borderBottomColor: color.outlineVariant, borderBottomWidth: 1, flexDirection: 'row', gap: space.lg },
  onglet: { borderBottomColor: 'transparent', borderBottomWidth: 2, justifyContent: 'center', marginBottom: -1, minHeight: touchTarget },
  ongletActif: { borderBottomColor: color.primary },
  liste: { gap: 0 },
  message: { gap: space.xs, paddingHorizontal: space.xs, paddingVertical: space.md },
  filet: { borderTopColor: color.outlineVariant, borderTopWidth: StyleSheet.hairlineWidth },
  nonLu: { backgroundColor: color.surfaceContainerLow },
  messageTete: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  point: { backgroundColor: color.primary, borderRadius: radius.full, height: 10, width: 10 },
  lien: { alignItems: 'center', flexDirection: 'row', gap: space.xs, minHeight: 32 },
  rediger: { gap: space.md },
  choixLigne: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choix: {
    borderColor: color.outlineVariant,
    borderRadius: radius.full,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  choixActif: { backgroundColor: color.primary, borderColor: color.primary },
  corps: {
    borderColor: color.outlineVariant,
    borderRadius: radius.xl,
    borderWidth: 1,
    color: color.onSurface,
    fontFamily: fontFamily.regular,
    fontSize: 14,
    minHeight: 100,
    padding: space.md,
    textAlignVertical: 'top',
  },
});
