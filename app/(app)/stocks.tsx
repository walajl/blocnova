import { useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Row, Screen, SkeletonList, StatusChip, Text, useRowDirection } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthProvider';
import { peut } from '@/features/navigation/capabilities';
import { CoutsPeriode } from '@/features/qualite/components/Organisation';
import { useEntreeStock, useInventaire, useLots, useSeuil, useStocks, type ArticleStock } from '@/features/qualite/qualite';
import { useTranslation } from '@/i18n';
import { color, fontFamily, radius, space, touchTarget } from '@/theme/tokens';

const JOUR = 86_400_000;
const date = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis', day: '2-digit', month: '2-digit', year: 'numeric' });
/** « 2027-03-31 » ou « 31/03/2027 » → AAAA-MM-JJ ; autre chose → null. */
function lireDate(texte: string): string | null | undefined {
  const t = texte.trim();
  if (!t) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  const fr = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  if (iso) return t;
  if (fr) return `${fr[3]}-${fr[2]}-${fr[1]}`;
  return undefined;
}

/**
 * Le stock des consommables (Fiche, § 4) : la quantité, son seuil d'alerte,
 * les lots qui approchent de leur péremption. Les ouvertures en salle le
 * décomptent d'elles-mêmes ; la surveillante saisit les livraisons et
 * l'inventaire. Un stock négatif n'empêche jamais de soigner : il signale des
 * entrées oubliées.
 */
export default function StocksScreen() {
  const { t } = useTranslation();
  const { role } = useAuth();
  const { data: articles, isPending } = useStocks();
  const { data: lots } = useLots();
  const [ouvert, setOuvert] = useState<string | null>(null);
  const gere = peut(role, 'stock');

  const bientot = (lots ?? []).filter(
    (l) => l.peremption && new Date(l.peremption).getTime() - Date.now() < 60 * JOUR && l.quantite > 0,
  );

  function imprimer() {
    const fenetre = window.open('', '_blank', 'width=900,height=700');
    if (!fenetre || !articles) return;
    const e = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    fenetre.document.write(
      `<!doctype html><meta charset="utf-8"><title>${e(t('navStocks'))}</title>` +
        '<style>body{font-family:sans-serif;margin:1.5cm}table{border-collapse:collapse;width:100%;font-size:10pt}' +
        'th,td{border:1px solid #999;padding:4px 6px;text-align:left}th{background:#eee}</style>' +
        `<h1>${e(t('navStocks'))}</h1><p>${e(new Date().toLocaleString('fr-FR', { timeZone: 'Africa/Tunis' }))}</p><table><tr><th>${e(t('colCode'))}</th>` +
        `<th>${e(t('stockArticle'))}</th><th>${e(t('stockQty'))}</th><th>${e(t('stockThreshold'))}</th></tr>` +
        articles.map((a) => `<tr><td>${e(a.code)}</td><td>${e(a.libelle)}</td><td>${a.stock}</td><td>${a.seuil_alerte}</td></tr>`).join('') +
        '</table><script>window.onload=()=>{window.print();}</script>',
    );
    fenetre.document.close();
  }

  return (
    <Screen>
      <View style={styles.entete}>
        <Text variant="headlineMd" tone="onSurface">
          {t('navStocks')}
        </Text>
        <Text variant="bodyMd" tone="onSurfaceVariant" style={styles.paragraphe}>
          {t('stockIntro')}
        </Text>
      </View>
      {Platform.OS === 'web' && articles ? <Button label={t('reportsPrint')} variant="secondary" onPress={imprimer} /> : null}

      {bientot.length > 0 ? (
        <Card accent="warning" style={styles.gap}>
          <Text variant="labelLg" tone="onSurface">
            {t('stockExpiring')}
          </Text>
          {bientot.map((l, i) => {
            const art = articles?.find((a) => a.id === l.consommable_id);
            return (
              <Text key={`${l.consommable_id}-${l.lot}-${i}`} variant="bodyMd" tone="onSurface">
                {art?.libelle ?? '—'} · {t('stockLot', { lot: l.lot ?? '—' })} · {date(l.peremption!)}
              </Text>
            );
          })}
        </Card>
      ) : null}

      {gere ? <CoutsPeriode /> : null}

      <Card style={styles.liste}>
        {isPending ? (
          <SkeletonList rows={6} />
        ) : (
          (articles ?? []).map((a, i) => (
            <View key={a.id} style={i > 0 ? styles.filet : undefined}>
              <LigneArticle article={a} gere={gere} ouvert={ouvert === a.id} basculer={() => setOuvert(ouvert === a.id ? null : a.id)} />
            </View>
          ))
        )}
      </Card>
    </Screen>
  );
}

function LigneArticle({ article: a, gere, ouvert, basculer }: { article: ArticleStock; gere: boolean; ouvert: boolean; basculer: () => void }) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const etat = a.stock < 0 ? 'regulariser' : a.seuil_alerte > 0 && a.stock < a.seuil_alerte ? 'bas' : 'ok';

  return (
    <View style={styles.article}>
      <Pressable accessibilityRole="button" disabled={!gere} onPress={basculer} style={[styles.ligne, rowDirection]}>
        <View style={styles.flex}>
          <Text variant="labelLg" tone="onSurface">
            {a.libelle}
          </Text>
          <Text variant="monoData" tone="onSurfaceVariant">
            {a.code} · {t('stockThresholdIs', { n: a.seuil_alerte })}
          </Text>
        </View>
        <Text variant="figure" tone="onSurface" style={styles.quantite}>
          {a.stock}
        </Text>
        {etat === 'ok' ? (
          <StatusChip label={t('stockOk')} tone="success" glyph="✓" />
        ) : etat === 'bas' ? (
          <StatusChip label={t('stockLow')} tone="warning" glyph="▼" />
        ) : (
          <StatusChip label={t('stockFix')} tone="danger" glyph="!" />
        )}
      </Pressable>
      {ouvert ? <Gestes article={a} /> : null}
    </View>
  );
}

function Gestes({ article }: { article: ArticleStock }) {
  const { t } = useTranslation();
  const rowDirection = useRowDirection();
  const entree = useEntreeStock();
  const inventaire = useInventaire();
  const seuil = useSeuil();
  const [quantite, setQuantite] = useState('');
  const [lot, setLot] = useState('');
  const [peremption, setPeremption] = useState('');
  const [retour, setRetour] = useState<{ ok: boolean; texte: string } | null>(null);

  async function faire(geste: () => Promise<unknown>) {
    setRetour(null);
    try {
      await geste();
      setQuantite('');
      setLot('');
      setPeremption('');
      setRetour({ ok: true, texte: t('stockSaved') });
    } catch (e) {
      setRetour({ ok: false, texte: e instanceof Error ? e.message : t('stateError') });
    }
  }
  const n = Number.parseInt(quantite, 10);
  const datePer = lireDate(peremption);

  return (
    <View style={styles.gestes}>
      <Row style={[styles.champs, rowDirection]}>
        <Champ valeur={quantite} onChange={setQuantite} label={t('stockQty')} clavier="number-pad" />
        <Champ valeur={lot} onChange={setLot} label={t('stockLotLabel')} />
        <Champ valeur={peremption} onChange={setPeremption} label={t('stockExpiry')} />
      </Row>
      {datePer === undefined ? (
        <Text variant="labelSm" tone="error">
          {t('stockDateFormat')}
        </Text>
      ) : null}
      <Row style={[styles.champs, rowDirection]}>
        <Button
          label={t('stockIn')}
          disabled={!(n > 0) || datePer === undefined}
          loading={entree.isPending}
          onPress={() => void faire(() => entree.mutateAsync({ id: article.id, quantite: n, lot, peremption: datePer ?? null }))}
        />
        <Button
          label={t('stockCount')}
          variant="secondary"
          disabled={!(n >= 0) || quantite.trim() === ''}
          loading={inventaire.isPending}
          onPress={() => void faire(() => inventaire.mutateAsync({ id: article.id, quantite: n }))}
        />
        <Button
          label={t('stockSetThreshold')}
          variant="secondary"
          disabled={!(n >= 0) || quantite.trim() === ''}
          loading={seuil.isPending}
          onPress={() => void faire(() => seuil.mutateAsync({ id: article.id, seuil: n }))}
        />
      </Row>
      {retour ? (
        <Text variant="bodyMd" tone={retour.ok ? 'primary' : 'error'}>
          {retour.texte}
        </Text>
      ) : null}
    </View>
  );
}

function Champ({ valeur, onChange, label, clavier }: { valeur: string; onChange: (v: string) => void; label: string; clavier?: 'number-pad' }) {
  return (
    <View style={styles.champ}>
      <Text variant="labelSm" tone="onSurfaceVariant">
        {label}
      </Text>
      <TextInput
        value={valeur}
        onChangeText={onChange}
        keyboardType={clavier}
        accessibilityLabel={label}
        style={styles.saisie}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  entete: { gap: space.xs },
  paragraphe: { maxWidth: 640 },
  flex: { flex: 1 },
  gap: { gap: space.xs },
  liste: { gap: 0 },
  filet: { borderTopColor: color.outlineVariant, borderTopWidth: StyleSheet.hairlineWidth },
  article: { paddingVertical: space.xs },
  ligne: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: touchTarget + 8 },
  quantite: { minWidth: 72, textAlign: 'right' },
  gestes: { gap: space.sm, paddingBottom: space.sm },
  champs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  champ: { flexBasis: 160, flexGrow: 1, gap: 2 },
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
