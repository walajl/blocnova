@AGENTS.md

# BlocNova — project conventions

Surgical block management for a Tunisian hospital. One Expo codebase serves staff
phones (Android APK) and hospital PCs (static web build), against a self-hosted
Supabase stack on the hospital LAN.

The full blueprint lives at `~/.claude/plans/u-can-use-this-mellow-globe.md`.
**Resuming work? Read the "STATUS" block at the top of that file first**: it says what
is done, what is deployed, what is left, and the working notes that save time (PATH fix
for Git Bash, how migrations are applied, Playwright and adb quirks, demo reset).

Since 30/09/2026 the model also has: a `resident` role (reads everything, writes
nothing), `equipes` (hand-over remarks go to a chosen team), `blocs` (a bloc is made of
rooms: `salles.bloc_id`), operation times through `enregistrer_temps_operatoire()`,
`anomalies` with declare/resolve functions, `rechercher()` (runs as the caller, so RLS
applies) and `recommandations_intervention()`. Suites: `resident`, `temps_anomalies`,
`recherche`.

## Instrument recognition by photo (1.2.0, catalogue and tray scan 1.3.0, retrained 1.4.0 to 1.6.0)

"Scanner la boîte, l'IA détecte les instruments", free and offline. One photo, one
instrument; the model proposes the three closest, the agent confirms, and nothing
enters a tray before that. Web only: the installed application says so and keeps the
code scan (TensorFlow.js is unproven under Hermes, and Android sign-in cannot be tested
on this PC).

- **Model**: `public/models/instruments-v3`, MobileNetV3-Small (Apache-2.0) whose
  weights were retrained (1.4.0 on 16/10/2026, 1.5.0 and 1.6.0 on 17/10) on photos of surgical instruments
  (`ml/instruments/`, its README has the data, the steps and the measurements). Same
  graph, size and speed as the ImageNet original: `ml/instruments/graphe.py` runs the
  TF.js `model.json` op by op in PyTorch with the browser's numbers and writes the
  trained weights back into the same shards. A photo becomes 1 024 numbers, its
  *empreinte*; recognising is finding the nearest learned empreinte (cosine, best photo
  per instrument). No key, no network beyond the application's own server. Prints are
  tagged `blocnova_instruments_v3` (`MODELE`); those of earlier models
  (`mobilenet_v3_small_100_224` up to 1.3.1, `_v1` in 1.4, `_v2` in 1.5) stay in the
  table and are ignored.
- **The hospital teaches its own instruments** (`/sterilisation/apprendre`, opened
  from the recognition card in "Nouvelle boîte", 3 to 5 photos each). `instrument_empreintes` holds the vectors, never the photos; writes go
  through `enregistrer_empreinte()` / `oublier_empreintes()`, and every proposal, kept
  or rejected, is logged by `journaliser_reconnaissance()` into `ai_suggestions`
  (`agent_sterilisation`, `surveillant`: capability `empreinte`, suite `empreintes`).
- **The accuracy on screen is measured**, leave-one-out on the learned photos
  (`precisionMesuree()` in `services/reconnaissance.ts`). Never replace it with a
  quoted figure.
- **WebAssembly, not WebGL.** `services/encodeur.web.ts` runs the model with
  `@tensorflow/tfjs-backend-wasm` (pure-JS CPU as fallback). WebGL was tried first and
  dropped on measurement: its first inference after loading was wrong (cosine 0.23
  against the reference), sometimes for the whole session, so the "measured accuracy"
  changed between two runs on the same photos; it froze the page 52 s compiling
  shaders on an Intel UHD; and its numbers depend on the GPU. An empreinte learned on
  one device must hold on another.
- The three `.wasm` files in `public/tfjs-wasm/` are copies from
  `node_modules/@tensorflow/tfjs-backend-wasm/dist/`. The four `@tensorflow/*` packages
  are pinned to one exact version; after changing it, copy the files again —
  `modele.test.ts` fails until they match, and pins the model files too.
- `scripts/demo/recognition-check.mjs` walks it in a real browser with drawn pictures.
  It refuses to run once instruments have really been learned (it would forget them).
- **Measured accuracy** (`ml/instruments/README.md`). 1.6.0 (36 041 photos, 78 types),
  measured on its twin trained without the kit photos of "Automated Recognition of
  Surgical Instruments", on those kit photos, learned from 10 photos each: 72.8 % first,
  95.5 % in the three (1.5.0: 71.7 %, 1.4.0: 69.8 %, ImageNet: 49.9 %); on the test
  photos of the six Roboflow sets of 17/10, 69.5 % first and 89.2 % in the three (1.5.0:
  40.2 / 56.1 %). "Probable" (cosine >= 0.70 and 0.08 ahead of the next) is right 93 %
  of the time on the kit photos, and an instrument never learned gets it 2 % of the time.
  The print is the mean over the photo and its three mirror images
  (`quatreVues` / `moyenneDesVues`, 160 ms on a PC); prints and photos must be computed
  the same way, so never change one without the other and the reference prints.
- **Catalogue**: 570 instruments, each once, under its French name.
  `supabase/reference/instruments_catalogue.sql` (108 common, French names used in
  Tunisian theatres) and `instruments_holtex.sql` (462 more, read by OCR from the Holtex
  catalogue the department gave as its reference list, codes `HTX-<ref>`). The Holtex
  catalogue prints every article in French, English, Spanish and Portuguese: only the
  French is kept. 1.3.0 listed 625: on 15/10/2026, 53 duplicates (the same article in two
  sections, or already in the base list) and 2 multi-instrument boxes were removed and 360
  OCR names corrected; the file carries the correction for databases loaded with 1.3.0
  (references moved to the kept instrument; a name is fixed only if still the OCR one).
  Both screens that list instruments search it (accents ignored, `services/catalogue.ts`).
  Load both, then the prints, after the seed.
- **Known out of the box** (1.6.0): reference prints (`origine = 'reference'`) for 45
  instruments, from the training photos of the sets that allow it (never Mendeley) and
  78 Wikimedia Commons photos (attributions in `supabase/reference/README.md`), built by
  `ml/instruments/references.py` then `scripts/reference/build_reference_sql.py`. An
  instrument ships a reference only once measured at 50 % or more on at least 10
  held-out photos of its own dataset (most 85-100 % first, see the README). From another source, Mendeley whole photos: scalpel 75 %, dissecting forceps
  51 %, Mayo 34 % first (98 / 96 / 73 % in the three): with 78 types, a plain forceps photo
  often goes to a look-alike (Adson, toothed). They propose but never
  count in the measured accuracy, are not removed by "oublier", and do not count in the
  30-photo cap. Eight instruments with Commons photos were left out: recognised under
  50 %, and a confident wrong name is worse than "not recognised". SID-RAS
  (non-commercial) was deliberately not used.
- **Training data** (`ml/instruments/`, attributions in
  `public/models/instruments-v3/NOTICE.txt`; one table `types_instruments.py` maps each
  dataset class to a shared label and a catalogue code): Roboflow "surgical-jhjsm",
  "UR5_Scrub_Nurse", "Surgical Tools Dataset" v2, "plastic surgery instruments",
  "Surgical tools" (surgical-tools-zm293), Yui "instruments", SITI, ASTRA, rsi, and the
  new classes of shibashis "surgical tools" (all CC BY 4.0; Roboflow blocks scripts, so
  they are downloaded in the user's Chrome, signed in to Roboflow, then filed on
  `F:\blocnova-ia\web`), Lavado (ODbL), Multiview (MIT), the kit photos of Kaggle
  `pepechuycg` (CC BY-SA 4.0: the weights are shared under it too), 80 % of Mendeley
  "SURGICAL TOOLS" (CC BY-ND 4.0, the user's decision on 16/10: trained on, no photo or
  print of it ships), and 44 Commons/Flickr photos kept by eye (`ml/instruments/web/`).
  Re-uploads of sets already used are skipped (Manole Elise and others = Mendeley again;
  shibashis's big classes = Lavado again). Product photos from shops and manufacturers
  are never used. Training data and venv live on `F:\blocnova-ia` (not the temp folder).
- **The Holtex drawings do not teach the AI**, measured again on 16/10/2026 with the
  retrained model (`ml/instruments/catalogue/`; the PDF is
  `F:\instruments_de_chirurgie_holtex.pdf` on this PC). 459 drawings cut out and named:
  they find a photo's family only for types the network learned from photos (forceps
  25 % first), training on them does not carry over to types without photos (hemostat
  0 %), and as prints next to 10 learned photos per instrument they drop recognition
  from 62.8 % to 44.9 %. Nothing derived from them goes into the AI. Since 1.4.1 they
  are shown to the agent instead, beside each proposal and on request in Apprendre
  (`DessinCatalogue`, table `instrument_dessins`: 459 drawings, staff-only read, no
  write from the app, loaded by `ml/instruments/catalogue/dessins_sql.py` from the PDF;
  21 pairings found wrong by eye are excluded in `exclus.json`). They are Holtex's
  images: never commit them or put them under `public/`. The
  other ~560 instruments are learned on site (`/sterilisation/apprendre`), and the
  accuracy on screen is measured on those photos.
- **Scan the whole tray** (`decoupage.ts`, `ReconnaissanceBoite`): instruments spread
  on the drape apart from each other are cut out of one photo (tint against the
  drape, two-level threshold), numbered on the photo and confirmed one by one.

## Non-negotiable rules

**Zero-Static.** No catalogue ever lives in a TypeScript array — roles, actes,
instruments, consommables, salles and autoclaves all come from Postgres. Lists render
`<Skeleton />` while pending, never placeholder rows: fake patient data on screen is
indistinguishable from real data for as long as it is visible.

**Defense at the database.** Hiding a button is not access control. Every restriction is
an RLS policy and every invariant is a `SECURITY DEFINER` function that raises. The UI
only reflects what Postgres already enforces.

**Decision-support, never decision-making.** No AI output diagnoses, doses, or overrides
a human count. The physical count always remains authoritative.

## Domain constraints that drive the UI

- Minimum 44px touch targets — staff wear surgical gloves; a mis-tap is a safety event.
- WCAG AAA contrast — screens are read under harsh operating-room lighting.
- `monoData` type ramp for every digit — MRNs, timings, counts. Proportional digits make
  transpositions easy to miss.
- Status is never carried by colour alone; chips pair a tone with a glyph.
- Offline is always a visible state. Staff must know whether a logged count actually
  reached the server.

## Styling

Typed tokens in `src/theme/tokens.ts`, consumed via `useTheme()`. No styling library —
NativeWind v5 is pre-release and was deliberately avoided.

Every colour pair a screen draws is checked in `src/theme/__tests__/contrast.test.ts`:
7:1 for text (AAA), 4.5:1 for 40px figures, 3:1 for marks and icons. A palette change
once dropped the primary buttons to 4.3:1 and the full-screen surgical alert to 3.5:1
while its note claimed AAA; change a colour here and that test decides. New colours go
into the tokens and into that test, never as raw hex in a screen. Timeline status colours
were chosen with a colour-blind separation check, all pairs compared.

React Native does not synthesise font weights: `fontFamily` names the weight
(`Inter_600SemiBold`), and the type ramp carries no `fontWeight`. Setting one silently
falls back to the system font.

Fonts are bundled via `@expo-google-fonts/*`, never fetched from a CDN — the hospital LAN
has no route to the internet.

Layout rules learned the hard way:

- **A row of buttons nested in a wrapping row needs `flexShrink: 1` and
  `maxWidth: '100%'`.** React Native's `flexShrink` defaults to 0, so the inner row keeps
  the width of its buttons side by side and never wraps: 1.2.0 shipped "Nouvelle boîte"
  with a button cut off on phones. The page does not scroll sideways when this happens,
  so `final-check.mjs` now looks, on the phone, for anything drawn past the screen edge.
- **One filled button per screen state.** Repeated or secondary gestures (add photos on
  each row of a list, forget, cancel) use the quiet `Lien` (icon + small caps, 44 px
  target), not twelve outlined buttons.
- **A list is one card with a hairline between rows**, not a card per row; a status is a
  `StatusChip` (tone + glyph + word).
- **A comparison bar has no background track**: the bare bar and its number in mono.
- Paragraphs are capped around 65 characters (`maxWidth: 640`).

## Conventions

- Feature code lives in `src/features/<domain>/{components,hooks,services}/`.
- Import through the `@/` alias, never deep relative paths.
- All user-facing strings go through `useTranslation()`; `src/i18n/translations.ts` types
  Arabic against French, so a missing translation is a compile error.
- `src/types/database.ts` is generated by the Supabase CLI — never hand-edit it.

## Commands

```bash
npm run typecheck              # tsc --noEmit
npx expo start --web           # dev server
npx expo export --platform web # static build → dist/, what nginx serves
npm run db:start               # local Supabase stack (needs Docker)
npm run db:verify              # migrations + seed + pgTAP suite (needs Docker)
npm run db:types               # regenerate src/types/database.ts from the live schema
bash scripts/verify/run.sh     # same checks against stock PostgreSQL, no Docker
```

`scripts/verify/run.sh` builds a throwaway `blocnova_verify` database, applies a
Supabase compatibility shim, then every migration, the seed, the schema
assertions and every domain suite — `sterilisation`, `preop`, `intraop`,
`recall`, `alertes`, `programme`, `carnet`, `vigilances`, `resident`,
`temps_anomalies`, `recherche`, `empreintes`, `capacites` and `bypass`. It
requires a Postgres reachable as `postgres@127.0.0.1` without a password prompt
(or `BLOCNOVA_VERIFY_URL`). Each suite also runs directly against the hosted
project, since every one rolls back.

The local PostgreSQL on this PC asks for a password, so the script hangs there.
Point it at the hosted project instead: it builds its throwaway
`blocnova_verify` database beside the live one (ten to fifteen minutes), and
`drop database blocnova_verify with (force)` removes it afterwards.

```bash
set -a; . ./.env; set +a
BLOCNOVA_VERIFY_URL="postgresql://postgres.${SUPABASE_PROJECT_REF}:${SUPABASE_DB_PASSWORD}@aws-1-eu-west-1.pooler.supabase.com:5432/postgres" \
  bash scripts/verify/run.sh < /dev/null
```

Without psql (none on this PC), one suite runs against the hosted project with
`node scripts/verify/psql-lite.mjs scripts/verify/<suite>.sql` (it understands `\echo`,
`\set`, one-line `\gset` and `:'var'`; every suite rolls back). All passed on 25/11/2026,
bypass included. Demo data must never reuse a suite's fixed ids (grep the prefix first).

`capacites.sql` pins which roles each gated function admits, and
`src/features/navigation/__tests__/capabilities.test.ts` checks
`capabilities.ts` against that same contract: change a `has_role(...)` guard and
both sides must follow.

`bypass.sql` is the one to run after touching any RLS policy. It attacks each
safety invariant from the position of a clinician holding a valid token rather
than through the UI, because that is the position an attacker actually occupies.
It found three real holes when it was written: closure by direct `UPDATE`,
self-promotion to `chef_service` through `profiles_update_self`, and signature
forgery through `comptes_rendus_write`. Unlike the other suites it reports every
failure before aborting, so one run shows the whole picture. It carries positive
controls: a suite that only proves writes are refused would pass just as well if
the guards refused everything.
It is the fallback while Docker is unavailable, and it is worth keeping regardless:
passing on stock PostgreSQL proves the migrations rely on documented Postgres
behaviour rather than undeclared Supabase specifics.

## Spring Boot service (`backend/`)

A hand-written service layer in front of the same PostgreSQL. The client picks
which back-end to use:

```bash
EXPO_PUBLIC_API_BACKEND=spring
EXPO_PUBLIC_SPRING_URL=http://localhost:9099
```

Supabase stays the default because the deployed demonstration and the APK
already distributed reach it over HTTPS from anywhere; the Spring service runs
on the hospital network.

**`RlsTemplate` is the piece that matters.** A service that connects as the
schema owner would have PostgreSQL grant it everything, the 48 RLS policies
would stop applying to anyone, and the whole security model would silently move
into Java — with nothing failing to signal it. Instead every transaction opens
with `SET LOCAL ROLE authenticated` and the caller's claims, so the policies
apply exactly as they do through PostgREST. `SET LOCAL` ends at commit, so a
pooled connection never carries the previous request's identity.

Run it:

```bash
set -a; . ./.env; set +a
export MAVEN_OPTS="-Djavax.net.ssl.trustStore=$(pwd)/android/truststore.jks -Djavax.net.ssl.trustStorePassword=changeit"
export BLOCNOVA_DB_URL="jdbc:postgresql://aws-1-eu-west-1.pooler.supabase.com:5432/postgres"
export BLOCNOVA_DB_USER="postgres.${SUPABASE_PROJECT_REF}"
export BLOCNOVA_DB_PASSWORD="${SUPABASE_DB_PASSWORD}"
export BLOCNOVA_JWT_SECRET="$(openssl rand -hex 32)"   # >= 32 bytes for HS256
cd backend && mvn spring-boot:run     # 21 tests: mvn test
```

Maven hits the same Avast TLS interception as Gradle — without the truststore
every dependency download fails with a PKIX error. The pom pins
`project.build.sourceEncoding` to UTF-8: Maven otherwise compiles with the
platform default (cp1252 here) and every accented literal is mis-decoded.

Stop the running service before `mvn test`. Supabase's pooler has a limited
allowance and the dev server holds ten connections, so the tests otherwise fail
with "Failed to obtain JDBC Connection" — which reads like a defect in the code
rather than in the setup.

## Development backend

Development runs against a Supabase Cloud project (`vxfygqwgmisboybkugrh`, eu-west-1).
The hospital deployment is self-hosted; the migrations are identical and only
`EXPO_PUBLIC_SUPABASE_URL` differs.

Connect through the **pooler**, not the direct hostname: `db.<ref>.supabase.co` is
IPv6-only and does not resolve on this machine.

```bash
# credentials live in .env (gitignored)
set -a; . ./.env; set +a
DBURL="postgresql://postgres.${SUPABASE_PROJECT_REF}:${SUPABASE_DB_PASSWORD}@aws-1-eu-west-1.pooler.supabase.com:5432/postgres"

npx supabase db push --db-url "$DBURL"     # apply migrations
psql "$DBURL" -f supabase/seed.sql          # catalogues, staff, synthetic history
```

**The access-token hook is optional.** `auth_role()` prefers the `user_role` JWT claim
when present, and otherwise resolves the role from `profiles` via `auth.uid()`. Enabling
the hook (dashboard → Authentication → Hooks) is therefore a performance optimisation
that saves one indexed lookup per policy evaluation, not a prerequisite.

It was made optional deliberately: on a hosted project that toggle cannot be
version-controlled, so making every policy in the database depend on it meant a fresh
deployment silently returned zero rows for every user until someone remembered to click
it. The fallback also revokes access faster — deactivating a profile takes effect on the
next query rather than at the next token refresh.

`npx supabase gen types typescript` needs Docker even with `--db-url`, so
`src/types/database.ts` is not generated yet and the client stays untyped. The
alternative is `--project-id`, which needs a Supabase personal access token.

Seeded staff are `BN-10001`…`BN-10013`, password `BlocNova2026!`; `BN-10001` to
`BN-10006` are one per role, `BN-10013` is the résident.

## Environment note: Avast intercepts TLS

Avast Antivirus performs HTTPS inspection on this machine, presenting its own
root CA ("Avast Web/Mail Shield Root", thumbprint EB91E7CF…). Windows trusts it,
so browsers, PowerShell and `curl` all work — but Java ships its own truststore
and does not, so **every Gradle dependency download fails** with
`unable to find valid certification path to requested target`.

Do not fix this by editing the system JDK's `cacerts`; that changes TLS
validation for every Java program on the machine. Use a project-local copy:

```bash
JDK="/c/Program Files/Microsoft/jdk-21.0.2.13-hotspot"
# export the CA from the Windows store, then:
cp "$JDK/lib/security/cacerts" android/truststore.jks
"$JDK/bin/keytool" -importcert -trustcacerts -noprompt -alias avast-web-shield   -file android/avast-root.cer -keystore android/truststore.jks -storepass changeit
export GRADLE_OPTS="-Djavax.net.ssl.trustStore=$(pwd)/android/truststore.jks -Djavax.net.ssl.trustStorePassword=changeit"
```

The same interception is why `git config --global http.sslBackend schannel` was
needed, and it left a corrupt half-downloaded Gradle distribution under
`~/.gradle/wrapper/dists` that had to be re-fetched with PowerShell.

## Web deployment (Vercel)

Production (https://blocnova.vercel.app) redeploys on every push to `master`
through Vercel's Git integration, in about three minutes: the build is
`npx expo export --platform web --clear`, with `EXPO_PUBLIC_*` taken from the
Vercel project's settings.

`vercel deploy --prod` from this folder works too, but the CLI does not read
`.gitignore`: it uploads everything `.vercelignore` does not name. Without that
file it sent `.env` along and was refused for the 130 MB APK in `deploy/www`.
Keep `.vercelignore` in step with anything large or secret added at the root.

After a deployment, run `final-check.mjs`, `rehearsal.mjs` (reset before and
after) and `recognition-check.mjs` with `BASE_URL=https://blocnova.vercel.app`.

## Build profiles (`eas.json`)

`preview` produces the sideloadable **APK** for staff phones: `distribution:
internal` means no app store and no Play Console — the file is downloaded from
the hospital machine and installed directly. `production` produces an app
bundle for the day this goes to a store, and is not the sideload path.

Both profiles inline the Supabase URL and publishable key as `env`, because EAS
builds on its own workers and never sees the local `.env`. Do not add `"//"`
comment keys to `eas.json`: its schema rejects unknown properties and
`eas init` fails with "is not valid" before anything is built.

## Android build status

`expo prebuild` succeeds and Gradle runs, but `assembleRelease` fails while
applying `com.facebook.react.rootproject` with "the filename, directory name, or
volume label syntax is incorrect" — a Windows path bug inside the React Native
Gradle plugin, not in this project's configuration. Confirmed unrelated to the
truststore workaround by reproducing it with the setting removed.

Prefer **EAS Build** for the APK: it compiles on Expo's Linux workers, so none
of this machine's Windows-specific problems apply, and Android builds need no
paid Apple-style account.

## Environment note: WSL / Docker

`npm run db:start` requires Docker Desktop, which requires a working WSL2.

This machine had the `Microsoft-Windows-Subsystem-Linux` Windows feature **disabled**
while `VirtualMachinePlatform` was enabled. That combination is deceptive: `wsl.exe`
runs and lists distros normally, but no VM can ever start, so Docker fails with
`HCS_E_CONNECTION_TIMEOUT` on CreateVm and its API proxy reports `no connected NIC`.

The feature has been enabled. If the symptom returns, check it first:

```powershell
Get-WindowsOptionalFeature -Online -FeatureName Microsoft-Windows-Subsystem-Linux
Enable-WindowsOptionalFeature -Online -FeatureName Microsoft-Windows-Subsystem-Linux -All
```

Restarting `com.docker.service`, `hns`, `vmcompute` and `wsl --shutdown` do not help,
and neither does stopping BlueStacks or Nox, despite both being plausible suspects.

## Carnet du 09/10/2026 (1.3.0)

- **Tray QR**: every tray has a printable QR label (`EtiquetteQr`, `toqr`, drawn on
  the device; the secret never leaves it). The browser scans with the camera
  (expo-camera web; zxing's WebAssembly is served from `public/zxing/`, pinned by
  `modele.test.ts` — copy it again after upgrading `barcode-detector`).
- **Patient prêt** calls the case's surgeon, instrumentiste and panseur by name
  (`alertes.destinataire_id`), full screen until acknowledged. A personal alert is
  acknowledged by its recipient only; nobody may rewrite an alert beyond its
  acknowledgement. Suite `patient_pret`.
- **Compress count**: compresses opened during the case add to the total opened
  (`quantite_initiale`, trigger on `intervention_consommations`); the final count is
  on the table (`quantite_sur_table`) + in the packet (`quantite_restante`), which
  must equal the total opened exactly, or closure is refused.
- **Surgeon's operative report** (`comptes_rendus_operatoires`), apart from the
  report assembled from the record: written and signed by the case's surgeon, then
  immutable. **Patients and their record** (`creer_patient`, `documents_patient`:
  analyses and imaging photographed, compressed on the device, ≤ 2 MB, stored in the
  database) for chef de service and surveillante. **Autoclave trace** per closed
  cycle (`traces_cycle`). Each tray lists who sterilised it, each time. The dashboard
  lists each team; the Alertes screen sends as well as receives. Suite `dossiers`.
- Regenerate `src/types/database.ts` after a migration:
  `npx supabase gen types typescript --project-id vxfygqwgmisboybkugrh --schema public`.

## Absences du personnel (15/10/2026)

The surveillante marks absences, one person and one day at a time, with a reason
(`marquer_absence` / `annuler_absence`, capability `absences`), from Personnel
(day picker: today, tomorrow, any date). The database refuses to put an absent
person on an operation that day (trigger on `interventions`, Tunis time); the
programme and the dashboard's team lists show who is absent. Chef de service and
surveillante read all absences, everyone else only their own. Suite `absences`.

## Tray QR that works anywhere (1.6.1, 24/11/2026)

- **A label holds a link**: `<origin>/b#<secret>` (`contenuEtiquette`, `services/qr.ts`).
  The secret sits after the `#`, which a browser never sends to the server, so it
  reaches no log. A phone's own camera opens the tray's record; labels printed before
  1.6.1 (the bare 64-hex secret) still scan. Every scan goes through `lireEtiquette`,
  inside `scannerBoite()`, the one function all scans pass.
- **`/scanner`** (every role) opens **`/boites/[id]`**, the tray's record: status and
  expiry, contents, autoclave passages, the cases it served (no patient), the label for
  those who compose trays. « Associer à une intervention » appears only after a real
  label read (`secretLu`, memory only): a typed tray code opens the record read-only,
  since a code can be guessed and the scan RPC needs the secret as proof of reading.
  Signed out, `/b` keeps the secret in `sessionStorage` through sign-in.
- **Demo trays expire**: sterile ones last 27–28 days after `scripts/demo/reset.sql`.
  On 24/11/2026 every scan failed because all 15 had expired and no case was dated
  today. Run the reset before any demo (Node `pg` runner; strip its `\set` line).
- **Free Supabase pauses after a week without activity.** A daily Vercel Cron
  (`vercel.json` → `api/keepalive.js` → `public.ping()`, callable by `anon`) keeps it
  awake. Remove both on a paid plan or the hospital's own server.
- **New tables need explicit grants.** Since 30/10/2026, Supabase no longer exposes a
  new `public` table to the API by itself (changelog #45329): every new table's
  migration carries `grant … to authenticated` next to its RLS.
- Migrations are applied with the `pg` runner and recorded by hand in
  `supabase_migrations.schema_migrations` (no Supabase CLI on this PC).

## The maquette du 24/11 (1.7.0)

Every screen follows the user's maquette: navy rail (`Rail`, gradient on web), top bar
with search, Scanner, bell, clock and profile menu (`BarreHaute`), compact header and
bottom tabs on phones (`src/features/navigation/components/Coquille.tsx`).

- **Palette** (`tokens.ts`, the user's brief): rail gradient `#0b3b60` → `#0f4c81`, canvas
  `#f1f6fa`, white cards radius 16 with border `#e2ecf5`, actions `#144aa6`. Two shades
  differ from the brief for AAA: the active rail pill is `#145a99` (the brief's `#1d76bc`
  holds 4.8:1 under white) and the rail's secondary text is `#e3edf9` (the lighter end of
  the gradient). Secondary text `#3d4a60`. `contrast.test.ts` holds every pair.
- **Digits**: `monoData` and `figure` are Inter's tabular figures now (the maquette's
  face); the fixed-width rule still holds.
- **Menus per role** exactly as drawn (`routes.ts`, MaterialCommunityIcons outline
  names); `barre: true` items (Recherche, Scanner) sit in the top bar on a PC. Every
  role lands on `/`, whose content is its own (`DashboardChirurgien`,
  `DashboardInstrumentiste` — panseur too —, `DashboardAgent`; chef, surveillante and
  résident keep the supervision view). The agent's dashboard shows no patient.
- **Photos**: `assets/images/` — public-domain operating-room and sterile-processing
  photos in the maquette's blue duotone (credits in `NOTICE.txt`): pale fade under the
  greeting, dense blue under the white quote (measured 7:1 on every pixel, so the banner
  keeps the image's 2400×360 ratio and drops the quote when narrower than 880 px);
  the sign-in panel fades into the navy. The cube logo.
- **Readable numbers**: `cycles_autoclave.numero` (« C-1082 ») and
  `interventions.numero` (« INT-0261 »), identity columns.
- **New screens**: `/boites` (every tray, filters), `/rapports` (printable cycle
  register), `/messages` (table `messages`, `envoyer_message()`/`marquer_message_lu()`,
  résident reads only; suite `messages`, capability `message`). `activite_recente()`
  feeds the agent's « Dernières activités » (security invoker).
- Grants on a new table: Supabase's default privileges still hand `anon` and
  `authenticated` every right (TRUNCATE included) when the migration runs as
  `postgres`; `revoke all … from anon, authenticated` then grant what is meant. The
  realtime role adds column INSERT/UPDATE grants that only RLS stops.
- Dashboards need a signed-in user, so they were checked by typecheck, tests and the
  export, and by eye only on the deployed site by the user; the sign-in screen was
  screenshot at 1440 and 390 px from the local export.

## Priorité 1 of the Recommandations (1.8.0, 24/11/2026)

Migrations `20261124110000_p1_valeurs.sql` (enum values, alone: Postgres cannot use a
value in the transaction that adds it) and `20261124120000_priorite1.sql`; suite
`priorite1` (33 checks, positive controls). `carnet.sql` now counts the tray before
closing, as the floor must.

- **Instrument count** (`compter_boite`, table `comptages_instruments`, screen per-op):
  each associated tray at « initial », « intermédiaire », « final », every composition
  line counted. A final gap opens a critical « comptage » non-conformity;
  `verifier_cloture()` refuses closure without a final count per tray or with a gap
  open; a clean recount closes it. Needles and blades are consumables
  (`aiguille`, `lame`), reconciled like compresses.
- **Reprocessing** (`etape_retraitement`, table `boite_retraitements`,
  `boites.etape_retraitement`): retour → prédésinfection → lavage → contrôle →
  conditionnement, in order; content checked line by line (présent / manquant /
  endommagé) at retour and contrôle. A used tray reaches « à stériliser » only through
  conditionnement (trigger `boites_retraitement_requis`; the demo reset, run as the
  owner, is exempt).
- **Out of service**: box status `indisponible` + `motif_indisponibilite`
  (`bloquer_boite`, `remettre_en_service` → back to the start of reprocessing). Before
  associating a tray, « emballage intact » and « indicateur viré » are ticked; « non »
  blocks it.
- **Biological indicator read later**: `cloturer_cycle_attente_bi` → trays
  `en_attente_liberation` (not scannable); `lire_indicateur_biologique` once → sterile
  with expiry from the cycle end, or contaminated + critical non-conformity + alert.
  `guard_verdict_cycle` allows exactly that one late verdict.
- **Non-conformities** (`anomalies` + `boite_id`, `cycle_id`, `gravite`, `assigne_a`,
  `echeance`, `action_corrective`; `signaler_non_conformite`, `assigner_anomalie`,
  `cloturer_anomalie`; screen `/non-conformites`). The agent reads those about trays and
  cycles, never those of a case.
- **Needs and preparation**: `acte_besoins` (tray types per acte, pre-filled from past
  cases, edited by chef and surveillante); `preparation_jour(date)` (definer, no
  patient) feeds « Boîtes nécessaires » and the agent's « Préparation de demain »
  (prête / à préparer / bloquante, `besoins.ts`).
- The surgeon's dashboard follows the second maquette: banner and figures full width,
  table with « Voir tout », one « Détails de l'intervention » card with the QR, a
  vertical day timeline, 2×2 access tiles, the ECG line in the rail. Banner text stays
  on the pale 35 % (navy measured ≥ 11:1), the white quote on the dense blue (≥ 7:1).

## Before launch (1.9.0, 24/11/2026)

- **Room cleaning checklist** (`valider_nettoyage`, table `nettoyages_salle`): waste,
  surfaces, floor, equipment, linen; the room is `libre` only when all are ticked, with
  time and person. `declarer_salle_propre` now refuses and points to the checklist;
  `SallePropreButton` renders `ChecklistNettoyage` on its three screens. Suite
  `vigilances` updated.
- **Tray location** (`boites.emplacement`, `ranger_boite`, table `boite_mouvements`):
  last place and the history of moves on the tray's record.
- **Relève** (`/releve`): cases in progress, trays out of circuit, open
  non-conformities, rooms to clean, then the hand-over remark to a team.
- **Journal d'audit** (`/journal`, chef de service; `audit_logs` has no foreign key to
  `profiles`, names come from the staff list).
- AI disclaimer on the recognition card; « Développé / À venir » card in Paramètres
  (`EtatDuProjet`); the demo access code is no longer printed in the demo guide
  (`scripts/docs/guide_demo.py`, PDF rebuilt; reportlab installed in
  `F:\blocnova-ia\.venv`, pip bootstrapped with `ensurepip`).

## Priorité 2 (2.0.0, 24/11/2026)

Migration `20261124140000_priorite2.sql`, suite `priorite2` (21 checks, positive controls).

- **Stocks** (`/stocks`, capability `stock`: chef de service, surveillante):
  `consommables.stock`, `seuil_alerte`, `prix_unitaire`; movements in
  `stock_mouvements`. Opening a consumable in theatre decrements it (trigger
  `stock_apres_ouverture`); crossing below the threshold alerts the surveillante. Deliveries
  with lot and expiry (`entree_stock`, an expired lot is refused), inventory
  (`inventaire_stock` replaces the computed figure), threshold (`seuil_stock`). A negative
  stock never blocks care: it is shown as « À régulariser ».
- **Tracked equipment** (`/materiel`, table `materiels`, `controles_materiel`):
  endoscopes, coelio column, electrosurgery, suction, out-of-tray instruments.
  `controler_materiel` (capability `controler`) requires the leak test for an endoscope
  after use or in reprocessing; a failure or a defect puts it `hors_service` and opens a
  critical non-conformity (`anomalies.materiel_id`). Back in service only through
  `remettre_materiel_en_service` (capability `remettre`), which closes it. Six demo devices
  in `reset.sql`.
- **Implants and specimens** on the per-op screen (`ImplantsPrelevements`, capability
  `tracer`): an implant needs reference and lot and must be unexpired; a specimen is
  refused unless it matches the request.
- **Gardes** (`/gardes`, every role reads; `planifier_garde`/`annuler_garde`, surveillante
  only): seven days, day / night / on-call; an absent person cannot be put on duty.
- Still to come, and listed as such in Paramètres: training mode, offline mode, automatic
  reports, the Administrateur role, delay analysis.

## Organisation (2.1.0, 24/11/2026)

Migration `20261124150000_organisation.sql`, suite `organisation` (21 checks).

- **Reservation** (`reservations_boite`, `reserver_boite` / `annuler_reservation`, capability
  `reserver`; card on the intervention page): a tray reserved (not as spare) for a case is
  refused to any other case the same Tunis day, at reservation and at scan
  (`scanner_boite_intervention` now calls `reservation_concurrente`).
- **Replacement** (`remplacements_possibles`: sterile trays of the same type or sachets
  sharing an instrument, not reserved today; `remplacer_boite` with a reason moves the
  reservation and is logged in `remplacements_boite`). A sachet is a tray of type
  `sachet`.
- **Composition versions**: trigger `boite_instruments_historique` logs every change,
  direct writes included, into `composition_historique`; `modifier_composition` requires
  a reason (passed through `blocnova.motif`).
- **Tray history** `historique_boite(id)`: status changes (audit), reprocessing, cycles,
  cases, moves, non-conformities, composition, replacements; `JournalBoite` on the
  tray's record.
- **Sterilisation tasks** `taches_sterilisation()` (trays to process, most needed first,
  « immobilisée » after 24 h) and `prendre_boite` (« Je m'en occupe »,
  `boites.pris_par`), on the agent's dashboard.
- **Costs** `couts_periode` / `consommation_periode` (chef, surveillante; prices entered by
  the hospital, missing prices shown, never guessed), on Stocks. No autoclave cost exists
  in the data, so there is no cost per cycle.
- `capacites.sql` builds its contract in two `jsonb_build_object` calls: Postgres caps a
  call at 100 arguments.

## Pilotage (2.2.0, 24/11/2026)

Migration `20261124160000_pilotage.sql`, suite `pilotage` (20 checks).

- **Delays**: `interventions.motif_retard` (fixed list) + `retard_commentaire`,
  `declarer_retard` (capability `retard`); `RetardCard` on the intervention page once the
  start is more than 15 min late. `statistiques_retards` (chef, surveillante) by cause,
  room and acte, **never by person**; shown on Pilote.
- **18:00 alert**: `alerter_preparation_demain()` (anon-callable, idempotent per day and
  case, no patient name) via Vercel Cron `api/preparation.js` at 17:00 UTC. It uses
  `preparation_jour_interne` (no role check, not granted to anyone). System alerts have
  no sender: `alertes.emetteur_id` is nullable, and trigger `alertes_emetteur` stamps the
  session's own id on every insert (a client can no longer sign an alert as someone else).
- **Workload** `charge_personnel(jour)`: who is present, cases that day, duty; the Gardes
  planner ranks by it and disables absent people.
- **Non-conformity photos** (`anomalie_photos`, ≤ 3, `joindre_photo_anomalie`, capability
  `signaler`; read follows `anomalies` RLS through the policy's subquery).
- **Anonymisation** `anonymiser_patients(avant)` (chef de service, date at least one year
  back, typed confirmation in Paramètres): identity and documents of old patients without
  a recent case are removed, and stripped from `audit_logs` too (the audit trigger copies
  identities). The retention period is the hospital's decision, not the app's.

## Administrateur (2.3.0, 24/11/2026)

Migrations `20261124170000_admin_valeur.sql` (enum value alone) and
`20261124171000_administrateur.sql`; suite `administrateur` (22 checks).

- **Role `administrateur`**: accounts, roles and settings (salles, blocs, equipes, services,
  autoclaves, actes, consommables: one `*_administrateur` policy each), audit log limited to
  non-patient tables. **No patient data**: every patient table reads through
  `is_care_team()`, which names the clinical roles one by one. `is_admin()` is deliberately
  not widened: it also opens patient and intervention writes. Menu: dashboard
  (`DashboardAdministrateur`), Personnel, Journal, Paramètres.
- **Management roles** (chef de service, administrateur) are given, removed and managed only
  by a chef de service or an administrateur, in `guard_profile_identity` and in the
  `admin-users` edge function (new action `set_role`; « Changer le rôle » in Personnel).
  Before 2.3 a surveillante could name a chef de service. Nobody changes their own role.
- **Supabase CLI**: logged in on this PC (`npx --no-install supabase`, 2.120): `functions deploy
  admin-users --project-ref vxfygqwgmisboybkugrh --use-api` (no Docker) and `gen types
  typescript --project-id vxfygqwgmisboybkugrh --schema public` both work. The types were
  regenerated on 24/11; `sterilisation.ts` narrows `etape_retraitement` / `bi_statut` (text +
  CHECK in the base) with `as` at its seven returns.
- The first administrator is created by a chef de service from Personnel.

## Formation (2.4.0, 24/11/2026)

`/formation` (every role but the administrator), no database change, nothing recorded:
photothèque (instruments that have a catalogue drawing, searchable), quiz (a drawing, four
names, score kept on screen only), tray sheets (reference composition with drawings, one
tray per name, sachets excluded), the six reprocessing steps (text in the translations).
Marked « non officielle » on screen. The drawings are Holtex's, read from
`instrument_dessins` as in Apprendre: never copied under `public/`.

## Connection state (2.5.0, 24/11/2026)

The shell shows `SyncIndicator` (until then only on the design-system page): always in the
PC top bar, under the phone header when offline or when writes are waiting (`useConnexion`
in `Coquille.tsx`: TanStack `onlineManager` + paused mutations). Full offline work (cache
persisted on the device, checklists queued offline) was **deliberately not built**:
`query-client.ts` keeps clinical data in memory only so that no patient identity stays on a
lost or shared device. Paramètres says so in « À venir ».

## Accessibility (audit of 26/11/2026)

- **States are `aria-*` props** (`aria-checked`, `aria-selected`, `aria-expanded`, `aria-disabled`,
  `aria-busy`), never `accessibilityState`: React Native Web 0.21 drops `accessibilityState`
  silently, so no tab, radio or menu state reached a screen reader on the web until then.
  React Native reads the same props on Android. A radio states `aria-checked`, a tab `aria-selected`.
- **Titles are headings**: `Text` makes `headlineLg`/`headlineMd` an h1 and `titleMd` an h2;
  a text that only looks like a title passes `role="none"` (the clock, the sign-in tagline).
- **Landmarks** in the shell: rail `navigation`, top bar and phone header `banner`, screen
  `main`; a row of `tab`s is a `tablist`. **Page title** « Écran · BlocNova » from the menus
  (`titrePourChemin`), and `<html lang>` follows the chosen language (it said `en`).
- **Placeholder text** uses `color.placeholder` (4.5:1 on a field), not `outline` (borders).
- `npm run demo:a11y`: the full check plus axe-core (WCAG 2.0 to 2.2 A/AA) on every page, report
  in `output/a11y/axe.json` (never committed: it holds page HTML). The public pages (sign-in,
  server address) were at 0 violations on 26/11 at 1440 and 390 px.

## Dependencies (audit of 26/11/2026)

`npm audit`: 18 advisories, all in Expo's build and dev tooling (Expo CLI, Metro, react-devtools,
postcss) except one chain that ships: expo-router → query-string 7 → decode-uri-component 0.2
(a malformed link can freeze the tab that opens it; the patched module is ESM-only, so the fix
is expo-router 58 = **SDK 58**). Licences: 913 packages, no GPL/AGPL/unknown (fonts OFL-1.1;
lightningcss and axe-core MPL-2.0, build/dev only). The dependency-auditor skill's scanner and
licence checker read the ranges declared inside node_modules, not what is installed: its 24
CVEs and 7 727 "unknown" licences were false positives.

Deliberately left for after the defence, since 311/311 was verified on these exact versions:
`npx expo install --fix` (13 packages behind their SDK 57 patches), then SDK 58 and
`npm audit fix`; `expo-network` was removed on 30/11 (never imported; the next APK build drops it);
Spring Boot 3.4.1 in `backend/`; a `requirements.txt` frozen from `F:\blocnova-ia\.venv` for the
AI training. Done: Supabase CLI pinned to 2.120.0 in CI (an unpinned « latest » broke the
deploy on 24/11), and the third-party Pages action pinned to its commit (it holds a token).

## Hospital server, first real install (30/11/2026)

The `deploy/` kit was run end to end on a fresh Ubuntu VM (VMware, 8 GB, 192.168.136.129):
eight services, `installer-base.sh`, `premier-chef.sh`, the web build pointed at the VM, then
`scripts/demo/vm-check.mjs` (one account per role created through Personnel's function, every
page opened by every role: 223/223). It found what the cloud never could:
- Alpine's `date` does not read "tomorrow 02:00": the backup loop dumped the base every second.
  It now sleeps by arithmetic until 01:00 UTC (02:00 Tunis).
- Auth needs `API_EXTERNAL_URL`; the API roles need the server's password at first start
  (`deploy/sql/roles.sql`, mounted as an init script: only roles this trimmed stack creates);
  `kong.yml` had an `acls` block with no acl plugin, and its template expansion strips double
  quotes (`_format_version: '2.1'`).
- `pilotage.sql` still had `as $` (the cloud had a correct copy): a fresh install stopped there.
- `scripts/verify/charge10ans.sql` builds its own synthetic year on a base without history;
  at 51 100 cases every screen query is under 12 ms once `recherche_rapide` (search 1.16 s → 73 ms).
- 34 migrations of 03/09–16/10 were live on the cloud but not recorded in
  `supabase_migrations.schema_migrations`; recorded on 30/11/2026 (77/77, no SQL replayed).

## One install for every hospital (30/11/2026)

- `sudo bash deploy/installer.sh` does the whole server install (Docker, secrets, services, base,
  first chef via prompts or CHEF_MATRICULE/CHEF_PRENOM/CHEF_NOM, web build in a node:22
  container). Run end to end on a fresh copy on the VM: exit 0, then vm-check.
- **No key in hospital builds.** Built without `EXPO_PUBLIC_SUPABASE_ANON_KEY`, the app reads
  `http://<server>/blocnova.json` (`{url, anonKey}`, written by the installer) through
  `getServer()`/`changeServer()` in `src/lib/server-config.ts` (5 s timeout, last answer
  remembered, retried every 10 s). One web build and one APK (eas profile `hopital`,
  `BLOCNOVA_HOPITAL=1`: cleartext http allowed by a config plugin in `app.config.js`) serve
  every hospital. The cloud demo keeps its built-in key and never reads the file.
- Plain http on the LAN: the browser's live camera (webcam QR) needs https. PCs scan with a USB
  2D reader (Enter now submits the typed field) or staff use the APK's native camera. AI photos
  use a file input, which works over http; the APK runs the same engine in a WebView (below).
- **Tunis time everywhere** (`src/lib/tunis.ts`): every date display, the timeline, the day
  bounds, typed hours and the report dates follow Africa/Tunis whatever the device zone.
- Final instrument count starts empty: each line counted or « attendu » tapped, save locked
  until all are. Multi-file upload names what was added and what was refused.
- Backups: `set -o pipefail` (a failed pg_dump was recorded as a good backup), called as
  `sh /scripts/backup.sh` and the scripts are +x in git (they were 100644: on a git clone the
  nightly backup would have been refused every night). Restore tested: everything comes back
  except the pg_cron schedule, re-created after a restore (guide, `essai-restauration.sh`).
- Code review of 30/11 (020c538..HEAD) fixed: hospital-build startup without server,
  blocnova.json timeout, backup false OK, keyboard row selection on the surgeon's table,
  « server unreachable » message, translated size units, Système in the surveillante's menu,
  `sante_systeme` without a full count of audit_logs (migration 20261130110000, test VM only
  until the user says « apply the migration »).
- Restore tested for real on the VM (backup → wipe → empty server → restore): identical except
  the pg_cron schedule (re-created) and, before the fix, Kong pointing at auth's old address
  (502 on sign-in). `KONG_DNS_VALID_TTL: "10"` makes Kong re-resolve: auth moved address and
  sign-in kept working within 5 s with nothing touched.
- **Live alerts on the hospital server** were broken until 30/11: Realtime takes its tenant
  from the host it is called on and only `realtime-dev` exists, so Kong now calls it as
  `realtime-dev.supabase-realtime` (network alias in compose). Tested with
  `scripts/demo/realtime-check.mjs` (SUBSCRIBED, alert received live). The edge function's
  module cache is a volume (`deno-cache`): recreated with esm.sh blocked, admin-users still
  answers; without it, « worker boot error ».
- 30/11 night: hospital APK built (EAS profile `hopital`, build 2bb07006): manifest has
  usesCleartextTraffic, bundle carries no cloud URL or key. Served by the VM at
  http://192.168.1.22/app.apk (VM switched to bridged; .env and blocnova.json moved to that
  address; vm-check 223/223 there, live alerts OK). The phone test itself is the user's.

## Expo SDK 58 (30/11/2026)

Upgraded on branch `fin-projet` (worktree), merged only after the jury's own checks passed on
the Vercel preview: 310/310, plus 264/264 jest in UTC, typecheck, web export, vm-check 223/223
and live alerts on the hospital VM, and the hospital APK rebuilt (EAS build 9eb3ab5f). React
Native 0.88.1, React 19.3, expo-router 58, Jest 30. The `overrides` entry pins
`@react-native/jest-preset` to the React Native version: it said 0.86.0 and broke every render
test after the upgrade (« Could not locate module react-native/react-private-interface »);
bump it with React Native. The advisory chain that reached the app (expo-router → query-string
→ decode-uri-component) is gone; the 22 remaining `npm audit` lines are glob/minimatch inside
build tools (@expo/fingerprint, Jest), not shipped code. Vercel previews are protected by
Vercel Authentication: turn it off for a preview check, then back on.

## HTTPS on the hospital LAN (30/11/2026)

`deploy/scripts/certificat.sh <ip>` (run by the installer) makes a local authority
(`deploy/certs/`, 20 years, gitignored) and a server certificate for the IP (10 years, redone if
the IP changes). nginx answers on 443 too and passes `/(auth|rest|realtime|functions)/v1/` to Kong
(Docker DNS re-read every 10 s); over https its `/blocnova.json` is `blocnova-https.json` (url
`https://<ip>`), over http it stays `:8000`, so phones and PCs without the authority are unchanged.
Each PC installs `http://<ip>/blocnova-ca.crt` once (guide, step 6) and gets the webcam.
vm-check over https: 231/231 with `caméra disponible` for all 8 roles; realtime-check OK over wss.
Avast on this PC re-signs LAN https with its own untrusted root: pin the leaf it serves (VM_SPKI)
and NODE_TLS_REJECT_UNAUTHORIZED=0 for the test; the guide tells hospitals to add an exception.

## AI in the installed app, offline screens (30/11/2026)

- **Photo recognition in the APK** (`PhotoIA.tsx`): a WebView opens the server's own
  `/ia-encodeur` page (`app/ia-encodeur.tsx`, no session, reads no data), which runs the same
  WebAssembly model as the browser and posts back only the print (1 024 numbers, checked
  before use). Same engine, so the same numbers: prints learned on a PC hold on the phone.
  The recognition card and Apprendre now work on the phone; the whole-tray scan stays web
  (canvas). Checked in an emulated Pixel: Arabic label, print of norm 1, identical twice,
  63 ms after loading. The jury APK built before this still shows « open the web app ».
- **Offline screens on the phone** (`src/lib/cache-hors-ligne.ts`; `.web.ts` is a no-op, PCs
  are shared): the TanStack cache is saved encrypted (XChaCha20-Poly1305, `@noble/ciphers`
  1.3.0 CJS; key in SecureStore), one file per person (buster = user id), 12 h at most,
  erased in `clearSensitiveCache` (every sign-out path). gcTime is 12 h on native so the copy
  holds every screen seen. The profile is kept too (`['profil', id]`) so an app opened
  without Wi-Fi still has its menu. Paused writes are never stored (a count or closure
  replayed after a restart is what the mutation retry rule forbids).
