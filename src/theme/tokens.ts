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
  surface: '#f8f9fa',
  surfaceDim: '#d9dadb',
  surfaceBright: '#f8f9fa',
  surfaceContainerLowest: '#ffffff',
  surfaceContainerLow: '#f3f4f5',
  surfaceContainer: '#edeeef',
  surfaceContainerHigh: '#e7e8e9',
  surfaceContainerHighest: '#e1e3e4',
  surfaceVariant: '#e1e3e4',
  surfaceTint: '#016b54',
  onSurface: '#191c1d',
  onSurfaceVariant: '#3e4944',
  inverseSurface: '#2e3132',
  inverseOnSurface: '#f0f1f2',

  background: '#f8f9fa',
  onBackground: '#191c1d',

  outline: '#6f7a74',
  outlineVariant: '#bec9c3',

  // Clinical Emerald — primary actions, success, and every "sterile" indicator.
  primary: '#00513f',
  onPrimary: '#ffffff',
  primaryContainer: '#006b54',
  onPrimaryContainer: '#94e8cb',
  inversePrimary: '#82d7ba',
  primaryFixed: '#9ef3d6',
  primaryFixedDim: '#82d7ba',
  onPrimaryFixed: '#002118',
  onPrimaryFixedVariant: '#00513f',

  // Deep Navy — secondary, informational.
  secondary: '#505f78',
  onSecondary: '#ffffff',
  secondaryContainer: '#d0e1fe',
  onSecondaryContainer: '#54637c',
  secondaryFixed: '#d4e3ff',
  secondaryFixedDim: '#b7c7e4',
  onSecondaryFixed: '#0b1c31',
  onSecondaryFixedVariant: '#38485f',

  // High-Alert Crimson — surgical alerts only. Never decorative.
  tertiary: '#92000f',
  onTertiary: '#ffffff',
  tertiaryContainer: '#b91a20',
  onTertiaryContainer: '#ffccc7',
  tertiaryFixed: '#ffdad6',
  tertiaryFixedDim: '#ffb3ac',
  onTertiaryFixed: '#410003',
  onTertiaryFixedVariant: '#930010',

  error: '#ba1a1a',
  onError: '#ffffff',
  errorContainer: '#ffdad6',
  onErrorContainer: '#93000a',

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
