import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Row, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import { useTranslation } from '@/i18n';
import { color, fontFamily, radius, space, touchTarget } from '@/theme/tokens';

import { useEnregistrerImplant, useEnregistrerPrelevement, useImplants, usePrelevements } from '../qualite';

const date = (iso: string) => new Date(iso).toLocaleDateString('fr-FR');

/**
 * Les implants posés (ou ouverts sans être posés) et les prélèvements envoyés,
 * tracés sur l'intervention. La base refuse un implant sans lot ou périmé, et
 * un prélèvement dont la demande ne concorde pas.
 */
export function ImplantsPrelevements({ interventionId }: { interventionId: string }) {
  const { t } = useTranslation();
  const { role } = useAuth();
  const rowDirection = useRowDirection();
  const { data: implants } = useImplants(interventionId);
  const { data: prelevements } = usePrelevements(interventionId);
  const peutTracer = peut(role, 'tracer');

  return (
    <>
      <Card style={styles.carte}>
        <Row style={[styles.titre, rowDirection]}>
          <MaterialCommunityIcons name="bone" size={20} color={color.primary} />
          <Text variant="labelLg" tone="onSurface">
            {t('implantsTitle')}
          </Text>
        </Row>
        {(implants ?? []).map((i) => (
          <Text key={i.id} variant="bodyMd" tone="onSurface">
            {i.designation} · {i.reference} · {t('stockLot', { lot: i.lot })}
            {i.taille ? ` · ${i.taille}` : ''}
            {i.peremption ? ` · ${date(i.peremption)}` : ''} · {t(i.statut === 'pose' ? 'implantPlaced' : 'implantOpened')}
          </Text>
        ))}
        {peutTracer ? <NouvelImplant interventionId={interventionId} /> : null}
      </Card>
      <Card style={styles.carte}>
        <Row style={[styles.titre, rowDirection]}>
          <MaterialCommunityIcons name="test-tube" size={20} color={color.primary} />
          <Text variant="labelLg" tone="onSurface">
            {t('specimensTitle')}
          </Text>
        </Row>
        {(prelevements ?? []).map((p) => (
          <Text key={p.id} variant="bodyMd" tone="onSurface">
            {p.nature} · {p.site} · {p.contenant}
            {p.conservation ? ` · ${p.conservation}` : ''} · {t('specimenSentTo', { a: p.transmis_a })}
          </Text>
        ))}
        {peutTracer ? <NouveauPrelevement interventionId={interventionId} /> : null}
      </Card>
    </>
  );
}

function NouvelImplant({ interventionId }: { interventionId: string }) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const enregistrer = useEnregistrerImplant();
  const [champs, setChamps] = useState({ designation: '', reference: '', lot: '', peremption: '', taille: '' });
  const [pose, setPose] = useState(true);
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);
  const maj = (k: keyof typeof champs) => (v: string) => setChamps((c) => ({ ...c, [k]: v }));
  const iso = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(champs.peremption.trim());
  const peremption = iso ? `${iso[3]}-${iso[2]}-${iso[1]}` : champs.peremption.trim() || null;

  return (
    <View style={styles.formulaire}>
      <Row style={[styles.champs, rowDirection]}>
        <Champ label={t('implantName')} valeur={champs.designation} onChange={maj('designation')} />
        <Champ label={t('implantRef')} valeur={champs.reference} onChange={maj('reference')} />
        <Champ label={t('stockLotLabel')} valeur={champs.lot} onChange={maj('lot')} />
        <Champ label={t('stockExpiry')} valeur={champs.peremption} onChange={maj('peremption')} />
        <Champ label={t('implantSize')} valeur={champs.taille} onChange={maj('taille')} />
      </Row>
      <Row style={[styles.champs, rowDirection]}>
        {([true, false] as const).map((v) => (
          <Pressable key={String(v)} accessibilityRole="radio" accessibilityState={{ selected: pose === v }} onPress={() => setPose(v)} style={[styles.choix, pose === v && styles.choixActif]}>
            <Text variant="labelSm" tone={pose === v ? 'onPrimary' : 'onSurface'}>
              {t(v ? 'implantPlaced' : 'implantOpened')}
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
        label={t('implantSave')}
        variant="secondary"
        disabled={!champs.designation.trim() || !champs.reference.trim() || !champs.lot.trim()}
        loading={enregistrer.isPending}
        onPress={async () => {
          setRetour(null);
          try {
            await enregistrer.mutateAsync({ cas: interventionId, ...champs, peremption, statut: pose ? 'pose' : 'ouvert_non_utilise' });
            setChamps({ designation: '', reference: '', lot: '', peremption: '', taille: '' });
            setRetour({ ok: true, texte: t('stockSaved') });
          } catch (e) {
            setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
          }
        }}
      />
    </View>
  );
}

function NouveauPrelevement({ interventionId }: { interventionId: string }) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const enregistrer = useEnregistrerPrelevement();
  const [champs, setChamps] = useState({ nature: '', site: '', contenant: '', conservation: '', transmisA: '' });
  const [concordante, setConcordante] = useState(false);
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);
  const maj = (k: keyof typeof champs) => (v: string) => setChamps((c) => ({ ...c, [k]: v }));

  return (
    <View style={styles.formulaire}>
      <Row style={[styles.champs, rowDirection]}>
        <Champ label={t('specimenNature')} valeur={champs.nature} onChange={maj('nature')} />
        <Champ label={t('specimenSite')} valeur={champs.site} onChange={maj('site')} />
        <Champ label={t('specimenContainer')} valeur={champs.contenant} onChange={maj('contenant')} />
        <Champ label={t('specimenStorage')} valeur={champs.conservation} onChange={maj('conservation')} />
        <Champ label={t('specimenTo')} valeur={champs.transmisA} onChange={maj('transmisA')} />
      </Row>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: concordante }} onPress={() => setConcordante((v) => !v)} style={[styles.coche, rowDirection]}>
        <MaterialCommunityIcons name={concordante ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={concordante ? color.primary : color.outline} />
        <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
          {t('specimenMatch')}
        </Text>
      </Pressable>
      {retour ? (
        <Text variant="bodyMd" tone={retour.ok ? 'primary' : 'error'}>
          {retour.texte}
        </Text>
      ) : null}
      <Button
        label={t('specimenSave')}
        variant="secondary"
        disabled={!champs.nature.trim() || !champs.site.trim() || !champs.contenant.trim() || !champs.transmisA.trim()}
        loading={enregistrer.isPending}
        onPress={async () => {
          setRetour(null);
          try {
            await enregistrer.mutateAsync({ cas: interventionId, ...champs, concordante });
            setChamps({ nature: '', site: '', contenant: '', conservation: '', transmisA: '' });
            setConcordante(false);
            setRetour({ ok: true, texte: t('stockSaved') });
          } catch (e) {
            setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
          }
        }}
      />
    </View>
  );
}

function Champ({ label, valeur, onChange }: { label: string; valeur: string; onChange: (v: string) => void }) {
  return (
    <View style={styles.champ}>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {label}
      </Text>
      <TextInput value={valeur} onChangeText={onChange} accessibilityLabel={label} style={styles.saisie} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  carte: { gap: space.sm },
  titre: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  formulaire: { borderTopColor: color.outlineVariant, borderTopWidth: 1, gap: space.sm, paddingTop: space.sm },
  champs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  champ: { flexBasis: 150, flexGrow: 1, gap: 2 },
  coche: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget },
  choix: {
    borderColor: color.outlineVariant,
    borderRadius: radius.full,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: touchTarget,
    paddingHorizontal: space.md,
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
