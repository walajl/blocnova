import type { TextStyle } from 'react-native';

/**
 * BlocNova design tokens.
 *
 * Ported from the Google Stitch "BlocNova Precision System" export. The Stitch
 * artefact is a reference rather than a contract, but its palette is kept because
 * it was built for this domain: WCAG AAA contrast so text stays legible under harsh
 * operating-room lighting, and a monospace ramp so digits in timings, MRNs and
 * instrument counts cannot be misread.
 *
 * Values live here as plain typed data, consumed through `useTheme()`. No styling
 * library sits in the critical path.
 */

/**
 * Material-3 style role palette. Names describe the *role* a colour plays, not the
 * colour itself, so a future re-theme changes these values without touching screens.
 */
export const color = {
  // Surfaces — the cool blue-grey canvas of the maquette du 24/11, white cards on it.
  surface: '#f1f6fa',
  surfaceDim: '#d3dbe7',
  surfaceBright: '#f8fafd',
  surfaceContainerLowest: '#ffffff',
  surfaceContainerLow: '#f6f8fc',
  surfaceContainer: '#eef2f8',
  surfaceContainerHigh: '#e6ecf5',
  surfaceContainerHighest: '#dbe3ef',
  surfaceVariant: '#dbe3ef',
  surfaceTint: '#144aa6',
  // Navy ink: headings and body text. Slate for secondary text, still AAA on the canvas.
  onSurface: '#0d1f3c',
  onSurfaceVariant: '#3d4a60',
  inverseSurface: '#0d1f3c',
  inverseOnSurface: '#f2f5fb',

  background: '#f1f6fa',
  onBackground: '#0d1f3c',

  outline: '#6b7a90',
  // Placeholder text (« ex : BN-10492 »): text, so 4.5:1 (WCAG 1.4.3) on a field's #f1f6fa,
  // where outline gave 4.0:1; still well lighter than typed text, so it never reads as a value.
  placeholder: '#5b6a80',
  outlineVariant: '#e2ecf5',

  // Royal blue — actions, links, icons. The maquette draws #1565c0, which holds
  // only 5.7:1 under white text; this is the same hue taken dark enough for the
  // 7:1 AAA floor an operating room needs. contrast.test.ts checks every pair.
  primary: '#144aa6',
  onPrimary: '#ffffff',
  // Une étiquette QR : noir et blanc purs, c'est ce que lit un scanner.
  qrDark: '#000000',
  qrLight: '#ffffff',
  primaryContainer: '#e8f0fe',
  onPrimaryContainer: '#123f8f',
  inversePrimary: '#7cb4ff',
  primaryFixed: '#e8f0fe',
  primaryFixedDim: '#9cc2ff',
  onPrimaryFixed: '#123f8f',
  onPrimaryFixedVariant: '#144aa6',

  // Indigo — secondary, informational.
  secondary: '#2f3f8f',
  onSecondary: '#ffffff',
  secondaryContainer: '#e3ecfb',
  onSecondaryContainer: '#123f8f',
  secondaryFixed: '#e8eefc',
  secondaryFixedDim: '#c5d3f2',
  onSecondaryFixed: '#123f8f',
  onSecondaryFixedVariant: '#2f3f8f',

  // Sterile, done, present: green, in the maquette's tinted pills.
  success: '#1e7e3e',
  successContainer: '#e3f5e9',
  onSuccessContainer: '#14592c',

  // High-Alert Crimson — surgical alerts only. Never decorative.
  tertiary: '#d32f2f',
  onTertiary: '#ffffff',
  // The full-screen ALERTE BLOC sits on tertiaryContainer: of all the text in
  // the app, it is the one that must never be hard to read.
  tertiaryContainer: '#992020',
  onTertiaryContainer: '#ffebee',
  tertiaryFixed: '#ffebee',
  tertiaryFixedDim: '#f09f9f',
  onTertiaryFixed: '#b71c1c',
  onTertiaryFixedVariant: '#c62828',

  error: '#a51717',
  onError: '#ffffff',
  errorContainer: '#fde8e8',
  onErrorContainer: '#8f1414',
  // Notification badges (bell, Alertes): a red disc with a white figure.
  badge: '#a51717',
  onBadge: '#ffffff',

  // Navigation rail: the maquette's deep navy, its active item a bright blue pill.
  sidebar: '#0b3b60',
  sidebarDeep: '#0f4c81',
  onSidebar: '#ffffff',
  onSidebarMuted: '#e3edf9',
  sidebarActive: '#145a99',
  sidebarAccent: '#7cb4ff',
  sidebarRaised: '#174d7c',

  // Chart marks (bars, progress): the action blue, 3:1 against white at least.
  dataMark: '#1652b8',

  /**
   * Warning has no equivalent in the Stitch export, but the domain needs a third
   * state: a tray expiring in two days is neither sterile nor contaminated.
   * Collapsing that into "error" would train staff to ignore red.
   */
  warning: '#8a5000',
  onWarning: '#ffffff',
  warningContainer: '#fff1e0',
  onWarningContainer: '#7a4100',
} as const;

/**
 * Room-timeline marks: a light fill and a coloured leading edge per state.
 *
 * Colour sits beside a glyph and a label, never alone. The three edge colours
 * were validated as a set with the dataviz palette checker (colour-blind
 * separation, all pairs compared, since any two can sit side by side in a row).
 * Planned cases stay neutral; cancelled cases free their room and are not drawn.
 */
export const timeline = {
  planifiee: { fill: '#ffffff', edge: '#667085' },
  patient_pret: { fill: '#e8eaf6', edge: '#3e4c9f' },
  en_cours: { fill: '#fdf0e1', edge: '#b45f06' },
  terminee: { fill: '#e6f4f1', edge: '#00897b' },
} as const;

/**
 * Accent families for icon badges and initials: a soft wash (`fond`) with the
 * accent drawn in it (`trait`). Text on a wash stays in ink. A `trait` may
 * colour a large figure that needs attention (40px, where AAA asks 4.5:1).
 */
export const ton = {
  bleu: { fond: '#e8f0fe', trait: '#1652b8' },
  teal: { fond: '#e3f5e9', trait: '#1e7e3e' },
  indigo: { fond: '#e8eefc', trait: '#2f3f8f' },
  amber: { fond: '#fff1e0', trait: '#9a5200' },
  rose: { fond: '#fde8e8', trait: '#a51717' },
  slate: { fond: '#eef2f8', trait: '#475467' },
} as const;

export type Ton = keyof typeof ton;

/**
 * Font families as loaded by `expo-font`.
 *
 * React Native does not synthesise weights: `fontWeight` cannot pick between loaded
 * files, so each weight must be named explicitly. Setting `fontFamily: 'Inter'` with
 * `fontWeight: '600'` silently falls back to the system font — which is why the ramp
 * below carries no `fontWeight` at all. The family *is* the weight.
 */
export const fontFamily = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  mono: 'JetBrainsMono_500Medium',
} as const;

/** Chiffres de même largeur (OpenType tnum) : une transposition se voit. */
const tabulaire: NonNullable<TextStyle['fontVariant']> = ['tabular-nums'];

/**
 * Type ramp. `monoData` is mandatory for any numeric clinical value — surgical
 * timings, medical record numbers, compress counts — because proportional digits
 * make transpositions easy to miss at a glance. Since 1.7 it is Inter's tabular
 * figures (the maquette's typeface) rather than a monospace font: every digit
 * keeps the same width, which is what the rule is for.
 */
export const type = {
  displayLg: { fontFamily: fontFamily.bold, fontSize: 48, lineHeight: 56, letterSpacing: -0.96 },
  headlineLg: { fontFamily: fontFamily.semibold, fontSize: 32, lineHeight: 40, letterSpacing: -0.32 },
  headlineMd: { fontFamily: fontFamily.bold, fontSize: 24, lineHeight: 32, letterSpacing: -0.2 },
  titleMd: { fontFamily: fontFamily.semibold, fontSize: 20, lineHeight: 28, letterSpacing: 0 },
  bodyLg: { fontFamily: fontFamily.regular, fontSize: 16, lineHeight: 24, letterSpacing: 0 },
  bodyMd: { fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 20, letterSpacing: 0 },
  labelLg: { fontFamily: fontFamily.semibold, fontSize: 14, lineHeight: 20, letterSpacing: 0 },
  labelSm: { fontFamily: fontFamily.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.2 },
  monoData: { fontFamily: fontFamily.semibold, fontSize: 14, lineHeight: 20, letterSpacing: 0, fontVariant: tabulaire },
  // Les chiffres des cartes du tableau de bord : gras, grands, de même largeur.
  figure: { fontFamily: fontFamily.bold, fontSize: 28, lineHeight: 34, letterSpacing: -0.3, fontVariant: tabulaire },
} as const;

/** 8px base grid. Medical interfaces are dense; the rhythm is what keeps them readable. */
export const space = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 40,
} as const;

/**
 * Soft 4px shapes. Sharp corners read as aggressive in a healthcare context, fully
 * rounded pills read as consumer-grade; 4px reads as engineered.
 */
export const radius = {
  sm: 2,
  base: 4,
  md: 6,
  lg: 8,
  xl: 12,
  // Cards and the banner, as in the maquette.
  card: 16,
  full: 9999,
} as const;

/**
 * Minimum interactive size. A mis-tap during an operation is a safety event, not an
 * annoyance, and staff are often wearing gloves — so this is a floor, never a target.
 */
export const touchTarget = 44;

/**
 * Layout breakpoints.
 *
 * Extra width is spent on more content per row, never on longer rows. Stretching
 * a single column across a 1920px ward monitor would hurt readability; three
 * columns of tray cards use the same space and show three times as much.
 */
export const breakpoint = {
  /** Sidebar replaces bottom tabs from here up. */
  medium: 768,
  expanded: 1200,
  wide: 1600,
} as const;

/** Card columns at each width. Phones stay single-column and one-handed. */
export function columnsForWidth(width: number): 1 | 2 | 3 | 4 {
  if (width >= breakpoint.wide) return 4;
  if (width >= breakpoint.expanded) return 3;
  if (width >= breakpoint.medium) return 2;
  return 1;
}

export const theme = { color, type, space, radius, fontFamily, touchTarget, breakpoint } as const;

export type Theme = typeof theme;
export type ColorToken = keyof typeof color;
export type TypeToken = keyof typeof type;
