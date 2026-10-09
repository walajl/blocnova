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
  // Surfaces — cool greys that separate UI layers without visual vibration.
  // The canvas carries a trace of the brand teal rather than a flat grey.
  surface: '#f3f7f6',
  surfaceDim: '#d5d8dc',
  surfaceBright: '#f8f9fa',
  surfaceContainerLowest: '#ffffff',
  surfaceContainerLow: '#f2f4f7',
  surfaceContainer: '#eef0f3',
  surfaceContainerHigh: '#e5e8eb',
  surfaceContainerHighest: '#dee2e6',
  surfaceVariant: '#dee2e6',
  surfaceTint: '#005e55',
  onSurface: '#101828',
  onSurfaceVariant: '#344054',
  inverseSurface: '#1d2939',
  inverseOnSurface: '#f2f4f7',

  background: '#f3f7f6',
  onBackground: '#101828',

  outline: '#667085',
  outlineVariant: '#d0d5dd',

  // Clinical Teal — primary actions, success, and every "sterile" indicator.
  //
  // The refonte chose #00897b, which reads well on a monitor and fails even AA
  // under white text (4.3:1). These are the same hues taken just dark enough to
  // hold 7:1 — the AAA floor this app promises an operating room. Every pair a
  // screen actually draws is checked in src/theme/__tests__/contrast.test.ts.
  primary: '#005e55',
  onPrimary: '#ffffff',
  // Une étiquette QR : noir et blanc purs, c'est ce que lit un scanner.
  qrDark: '#000000',
  qrLight: '#ffffff',
  primaryContainer: '#005950',
  onPrimaryContainer: '#e0f2f1',
  inversePrimary: '#4db6ac',
  primaryFixed: '#a7ffeb',
  primaryFixedDim: '#64ffda',
  onPrimaryFixed: '#00332c',
  onPrimaryFixedVariant: '#004d40',

  // Deep Indigo — secondary, informational.
  secondary: '#3e4c9f',
  onSecondary: '#ffffff',
  secondaryContainer: '#c5cae9',
  onSecondaryContainer: '#283593',
  secondaryFixed: '#e8eaf6',
  secondaryFixedDim: '#c5cae9',
  onSecondaryFixed: '#1a237e',
  onSecondaryFixedVariant: '#303f9f',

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
  errorContainer: '#ffdad6',
  onErrorContainer: '#93000a',

  // Navigation rail and brand panel: solid ink teal. Real product chrome, not a
  // gradient: the brand frames every screen and the data keeps the colour.
  sidebar: '#0f302c',
  onSidebar: '#ffffff',
  onSidebarMuted: '#b7d2cb',
  sidebarActive: '#1d4a44',
  sidebarAccent: '#5eead4',

  // Chart marks (bars). Validated with the timeline colours; 4.3:1 on white,
  // where a mark needs 3:1. The neon mint it replaces sat near 1.3:1.
  dataMark: '#00897b',

  /**
   * Warning has no equivalent in the Stitch export, but the domain needs a third
   * state: a tray expiring in two days is neither sterile nor contaminated.
   * Collapsing that into "error" would train staff to ignore red.
   */
  warning: '#8a5000',
  onWarning: '#ffffff',
  warningContainer: '#ffddb8',
  onWarningContainer: '#2c1600',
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
  teal: { fond: '#e6f4f1', trait: '#00796b' },
  indigo: { fond: '#e8eaf6', trait: '#3e4c9f' },
  amber: { fond: '#fdf0e1', trait: '#9a5200' },
  rose: { fond: '#fce8e8', trait: '#a51717' },
  slate: { fond: '#eef1f5', trait: '#475467' },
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

/**
 * Type ramp. `monoData` is mandatory for any numeric clinical value — surgical
 * timings, medical record numbers, compress counts — because proportional digits
 * make transpositions easy to miss at a glance.
 */
export const type = {
  displayLg: { fontFamily: fontFamily.bold, fontSize: 48, lineHeight: 56, letterSpacing: -0.96 },
  headlineLg: { fontFamily: fontFamily.semibold, fontSize: 32, lineHeight: 40, letterSpacing: -0.32 },
  headlineMd: { fontFamily: fontFamily.semibold, fontSize: 24, lineHeight: 32, letterSpacing: 0 },
  titleMd: { fontFamily: fontFamily.semibold, fontSize: 20, lineHeight: 28, letterSpacing: 0 },
  bodyLg: { fontFamily: fontFamily.regular, fontSize: 16, lineHeight: 24, letterSpacing: 0 },
  bodyMd: { fontFamily: fontFamily.regular, fontSize: 14, lineHeight: 20, letterSpacing: 0 },
  labelSm: { fontFamily: fontFamily.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.6 },
  monoData: { fontFamily: fontFamily.mono, fontSize: 14, lineHeight: 20, letterSpacing: 0 },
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
