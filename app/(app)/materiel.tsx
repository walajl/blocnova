import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

import { Button, Card, Row, Screen, SkeletonList, StatusChip, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import {
  useControlerMateriel as useControler,
  useControles,
  useCreerMateriel,
  useMateriels,
  useRemettreMateriel,
  type CategorieMateriel,
  type Materiel,
} from '@/features/qualite/qualite';
import { useTranslation, type TranslationKey } from '@/i18n';
import { color, fontFamily, radius, space, touchTarget } from '@/theme/tokens';

/** Ce qu'on vérifie, selon le matériel (checklists des notes du service). */
const CHECKLIST: Record<CategorieMateriel, TranslationKey[]> = {
  endoscope: ['chkAspect', 'chkCanaux', 'chkNettoyage'],
  coelioscopie: ['chkOptique', 'chkCables', 'chkInsufflateur', 'chkIsolation'],
  electrochirurgie: ['chkAutotest', 'chkPlaque', 'chkCables', 'chkPedale'],
  aspiration: ['chkVide', 'chkBocal', 'chkTuyaux'],
  instrument: ['chkAspect', 'chkFonctionnement'],
  autre: ['chkAspect', 'chkFonctionnement'],
};
const CATEGORIE: Record<CategorieMateriel, TranslationKey> = {
  endoscope: 'matEndoscope',
  coelioscopie: 'matCoelio',
  electrochirurgie: 'matElectro',
  aspiration: 'matAspiration',
  instrument: 'matInstrument',
  autre: 'ncAutre',
};
const MOMENTS: [string, TranslationKey][] = [
  ['avant_utilisation', 'momentBefore'],
  ['apres_utilisation', 'momentAfter'],
  ['retraitement', 'momentReprocessing'],
  ['maintenance', 'momentMaintenance'],
];

/**
 * Le matériel suivi un à un (Fiche § 2 et § 3, notes du service) : endoscopes,
 * cœlioscopie, électrochirurgie, aspiration, instruments hors boîte. Chaque
 * contrôle suit sa checklist ; un défaut ou un test d'étanchéité raté le met
 * hors service, et seule une remise en service validée le rend disponible. La
 * liste de ses contrôles est sa fiche de vie.
 */
export default function MaterielScreen() {
  const { t } = useTranslation();
  const { role } = useAuth();
  const { data: materiels, isPending } = useMateriels();
  const [ouvert, setOuvert] = useState<string | null>(null);

  return (
    <Screen>
      <View style={styles.entete}>
        <Text variant="headlineMd" tone="onSurface">
          {t('navMateriel')}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
          {t('matIntro')}
        </Text>
      </View>
      {peut(role, 'stock') ? <NouveauMateriel /> : null}
      <Card style={styles.liste}>
        {isPending ? (
          <SkeletonList rows={5} />
        ) : (materiels ?? []).length === 0 ? (
          <Text variant="bodyMd" tone="onSurfaceVariant">
            {t('matNone')}
          </Text>
        ) : (
          (materiels ?? []).map((m, i) => (
            <View key={m.id} style={i > 0 ? styles.filet : undefined}>
              <Fiche materiel={m} ouvert={ouvert === m.id} basculer={() => setOuvert(ouvert === m.id ? null : m.id)} />
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}

function Fiche({ materiel: m, ouvert, basculer }: { materiel: Materiel; ouvert: boolean; basculer: () => void }) {
  const { t } = useTranslation();
  const { role } = useAuth();
  const rowDirection = useRowDirection();
  const { data: controles } = useControles(ouvert ? m.id : undefined);

  return (
    <View style={styles.fiche}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: ouvert }} onPress={basculer} style={[styles.ligne, rowDirection]}>
        <View style={styles.flex}>
          <Text variant="labelLg" tone="onSurface">
            {m.libelle}
          </Text>
          <Text variant="monoData" tone="onSurfaceVariant">
            {m.code} · {t(CATEGORIE[m.categorie])}
            {m.numero_serie ? ` · ${m.numero_serie}` : ''}
          </Text>
        </View>
        {m.statut === 'disponible' ? (
          <StatusChip label={t('matAvailable')} tone="success" glyph="✓" />
        ) : (
          <StatusChip label={t('matOut')} tone="danger" glyph="⊘" />
        )}
      </Pressable>
      {ouvert ? (
        <View style={styles.detail}>
          {m.statut === 'hors_service' ? (
            <>
              <Text variant="bodyMd" tone="error">
                {m.motif_hors_service}
              </Text>
              {peut(role, 'remettre') ? <RemiseEnService id={m.id} /> : null}
            </>
          ) : peut(role, 'controler') ? (
            <Controle materiel={m} />
          ) : null}
          <Text variant="labelLg" tone="onSurface">
            {t('matLife')}
          </Text>
          {!controles ? (
            <SkeletonList rows={2} />
          ) : controles.length === 0 ? (
            <Text variant="bodyMd" tone="onSurfaceVariant">
              {t('matNoCheck')}
            </Text>
          ) : (
            controles.slice(0, 10).map((c) => (
              <Row key={c.id} style={[styles.controle, rowDirection]}>
                <MaterialIcons name={c.conforme ? 'check-circle' : 'cancel'} size={18} color={c.conforme ? color.success : color.error} />
                <Text variant="monoData" tone="onSurfaceVariant">
                  {new Date(c.fait_at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </Text>
                <Text variant="bodyMd" tone="onSurface" style={styles.flex} numberOfLines={2}>
                  {t(MOMENTS.find(([k]) => k === c.moment)?.[1] ?? 'momentMaintenance')}
                  {c.etancheite === null ? '' : ` · ${t(c.etancheite ? 'leakOk' : 'leakFail')}`}
                  {c.commentaire ? ` · ${c.commentaire}` : ''}
                </Text>
                {c.auteur ? (
                  <Text variant="labelSm" tone="onSurfaceVariant">
                    {c.auteur.prenom.charAt(0)}. {c.auteur.nom}
                  </Text>
                ) : null}
              </Row>
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}

function Controle({ materiel: m }: { materiel: Materiel }) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const controler = useControler();
  const [moment, setMoment] = useState('avant_utilisation');
  const [coches, setCoches] = useState<Record<string, boolean>>({});
  const [etancheite, setEtancheite] = useState<boolean | null>(null);
  const [commentaire, setCommentaire] = useState('');
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);
  const items = CHECKLIST[m.categorie];
  const testRequis = m.categorie === 'endoscope';

  async function valider() {
    setRetour(null);
    try {
      const c = (await controler.mutateAsync({
        id: m.id,
        moment,
        items: Object.fromEntries(items.map((k) => [k, !!coches[k]])),
        etancheite: testRequis ? etancheite : null,
        commentaire,
      })) as { conforme: boolean };
      setCoches({});
      setEtancheite(null);
      setCommentaire('');
      setRetour({ ok: c.conforme, texte: t(c.conforme ? 'matCheckOk' : 'matCheckFail') });
    } catch (e) {
      setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
    }
  }

  return (
    <View style={styles.gap}>
      <Row style={[styles.choixLigne, rowDirection]}>
        {MOMENTS.map(([k, label]) => (
          <Pressable key={k} accessibilityRole="radio" accessibilityState={{ selected: moment === k }} onPress={() => setMoment(k)} style={[styles.choix, moment === k && styles.choixActif]}>
            <Text variant="labelSm" tone={moment === k ? 'onPrimary' : 'onSurface'}>
              {t(label)}
            </Text>
          </Pressable>
        ))}
      </Row>
      {items.map((k) => (
        <Pressable key={k} accessibilityRole="checkbox" accessibilityState={{ checked: !!coches[k] }} onPress={() => setCoches((c) => ({ ...c, [k]: !c[k] }))} style={[styles.coche, rowDirection]}>
          <MaterialIcons name={coches[k] ? 'check-box' : 'check-box-outline-blank'} size={24} color={coches[k] ? color.primary : color.outline} />
          <Text variant="bodyMd" tone="onSurface" style={styles.flex}>
            {t(k)}
          </Text>
        </Pressable>
      ))}
      {testRequis ? (
        <Row style={[styles.choixLigne, rowDirection]}>
          <Text variant="labelLg" tone="onSurface">
            {t('leakTest')}
          </Text>
          {([true, false] as const).map((v) => (
            <Pressable key={String(v)} accessibilityRole="radio" accessibilityState={{ selected: etancheite === v }} onPress={() => setEtancheite(v)} style={[styles.choix, etancheite === v && (v ? styles.choixActif : styles.choixKo)]}>
              <Text variant="labelSm" tone={etancheite === v ? 'onPrimary' : 'onSurface'}>
                {t(v ? 'leakOk' : 'leakFail')}
              </Text>
            </Pressable>
          ))}
        </Row>
      ) : null}
      <TextInput
        value={commentaire}
        onChangeText={setCommentaire}
        placeholder={t('matDefect')}
        placeholderTextColor={color.outline}
        accessibilityLabel={t('matDefect')}
        style={styles.saisie}
      />
      {retour ? (
        <Text variant="bodyMd" tone={retour.ok ? 'primary' : 'error'}>
          {retour.texte}
        </Text>
      ) : null}
      <Button label={t('matCheck')} loading={controler.isPending} onPress={() => void valider()} />
    </View>
  );
}

function RemiseEnService({ id }: { id: string }) {
  const { t } = useTranslation();
  const remettre = useRemettreMateriel();
  const [texte, setTexte] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  return (
    <View style={styles.gap}>
      <TextInput value={texte} onChangeText={setTexte} placeholder={t('serviceComment')} placeholderTextColor={color.outline} accessibilityLabel={t('serviceComment')} style={styles.saisie} />
      {erreur ? <Text variant="bodyMd" tone="error">{erreur}</Text> : null}
      <Button
        label={t('serviceBack')}
        disabled={!texte.trim()}
        loading={remettre.isPending}
        onPress={async () => {
          setErreur(null);
          try {
            await remettre.mutateAsync({ id, commentaire: texte.trim() });
          } catch (e) {
            setErreur(e instanceof Error ? e.message : t('stateError'));
          }
        }}
      />
    </View>
  );
}

function NouveauMateriel() {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const creer = useCreerMateriel();
  const [ouvert, setOuvert] = useState(false);
  const [code, setCode] = useState('');
  const [libelle, setLibelle] = useState('');
  const [serie, setSerie] = useState('');
  const [categorie, setCategorie] = useState<CategorieMateriel>('endoscope');
  const [erreur, setErreur] = useState<string | null>(null);
  if (!ouvert) return <Button label={t('matNew')} variant="secondary" onPress={() => setOuvert(true)} />;
  return (
    <Card style={styles.gap}>
      <Text variant="labelLg" tone="onSurface">{t('matNew')}</Text>
      <TextInput value={code} onChangeText={setCode} placeholder={t('colCode')} placeholderTextColor={color.outline} accessibilityLabel={t('colCode')} style={styles.saisie} autoCapitalize="characters" />
      <TextInput value={libelle} onChangeText={setLibelle} placeholder={t('matName')} placeholderTextColor={color.outline} accessibilityLabel={t('matName')} style={styles.saisie} />
      <TextInput value={serie} onChangeText={setSerie} placeholder={t('matSerial')} placeholderTextColor={color.outline} accessibilityLabel={t('matSerial')} style={styles.saisie} />
      <Row style={[styles.choixLigne, rowDirection]}>
        {(Object.keys(CATEGORIE) as CategorieMateriel[]).map((c) => (
          <Pressable key={c} accessibilityRole="radio" accessibilityState={{ selected: categorie === c }} onPress={() => setCategorie(c)} style={[styles.choix, categorie === c && styles.choixActif]}>
            <Text variant="labelSm" tone={categorie === c ? 'onPrimary' : 'onSurface'}>{t(CATEGORIE[c])}</Text>
          </Pressable>
        ))}
      </Row>
      {erreur ? <Text variant="bodyMd" tone="error">{erreur}</Text> : null}
      <Button
        label={t('matCreate')}
        disabled={!code.trim() || !libelle.trim()}
        loading={creer.isPending}
        onPress={async () => {
          setErreur(null);
          try {
            await creer.mutateAsync({ code, libelle, categorie, serie });
            setOuvert(false);
            setCode('');
            setLibelle('');
            setSerie('');
          } catch (e) {
            setErreur(e instanceof Error ? e.message : t('stateError'));
          }
        }}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  entete: { gap: space.xs },
  paragraphe: { maxWidth: 640 },
  flex: { flex: 1 },
  gap: { gap: space.sm },
  liste: { gap: 0 },
  filet: { borderTopColor: color.outlineVariant, borderTopWidth: StyleSheet.hairlineWidth },
  fiche: { paddingVertical: space.xs },
  ligne: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: touchTarget + 8 },
  detail: { gap: space.sm, paddingBottom: space.sm },
  controle: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  coche: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: touchTarget },
  choixLigne: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choix: {
    borderColor: color.outlineVariant,
    borderRadius: radius.full,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: touchTarget,
    paddingHorizontal: space.md,
  },
  choixActif: { backgroundColor: color.primary, borderColor: color.primary },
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
});
