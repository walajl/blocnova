import { color, timeline, ton } from '../tokens';

/**
 * WCAG contrast of every colour pair a screen actually draws.
 *
 * CLAUDE.md promises AAA — 7:1 for text — because these screens are read under
 * operating-room lighting. A palette change once dropped the primary buttons to
 * 4.3:1 and the full-screen surgical alert to 3.5:1 while its note claimed AAA
 * was preserved. Nothing caught it; this does.
 */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const AAA_TEXT = 7;
const AA_TEXT = 4.5; // placeholder text (WCAG 1.4.3): AAA would make it read as typed text
const NON_TEXT = 3; // icons and control boundaries (WCAG 1.4.11)

const pairs: [string, keyof typeof color, keyof typeof color, number][] = [
  ['primary button, active navigation', 'onPrimary', 'primary', AAA_TEXT],
  ['primary-coloured text on a card', 'primary', 'surfaceContainerLowest', AAA_TEXT],
  ['primary-coloured text on the page', 'primary', 'background', AAA_TEXT],
  ['secondary button label', 'secondary', 'surfaceContainerLowest', AAA_TEXT],
  ['ALERTE BLOC overlay and danger button', 'onTertiary', 'tertiaryContainer', AAA_TEXT],
  ['alert overlay timestamp', 'tertiaryFixed', 'tertiaryContainer', AAA_TEXT],
  ['success chip, confirmation cards', 'onPrimaryFixed', 'primaryFixed', AAA_TEXT],
  ['info chip', 'onSecondaryFixed', 'secondaryContainer', AAA_TEXT],
  ['warning chip', 'onWarningContainer', 'warningContainer', AAA_TEXT],
  ['error chip and refusal cards', 'onErrorContainer', 'errorContainer', AAA_TEXT],
  ['neutral chip', 'onSurfaceVariant', 'surfaceContainerHigh', AAA_TEXT],
  ['tray label QR code (read by a scanner)', 'qrDark', 'qrLight', AAA_TEXT],
  ['tray photo: number of an instrument to confirm', 'onPrimary', 'primary', AAA_TEXT],
  ['tray photo: number of an instrument already decided', 'onPrimary', 'onSurfaceVariant', AAA_TEXT],
  ['body text on a card', 'onSurface', 'surfaceContainerLowest', AAA_TEXT],
  ['secondary text on a card', 'onSurfaceVariant', 'surfaceContainerLowest', AAA_TEXT],
  ['secondary text on the page', 'onSurfaceVariant', 'background', AAA_TEXT],
  ['error text (database refusals)', 'error', 'surfaceContainerLowest', AAA_TEXT],
  ['patient bar: name', 'inverseOnSurface', 'inverseSurface', AAA_TEXT],
  ['patient bar: allergies', 'tertiaryFixedDim', 'inverseSurface', AAA_TEXT],
  ['patient bar: no known allergy', 'primaryFixedDim', 'inverseSurface', AAA_TEXT],
  ['navigation rail', 'onSidebar', 'sidebar', AAA_TEXT],
  ['navigation rail, lower end of its gradient', 'onSidebarMuted', 'sidebarDeep', AAA_TEXT],
  ['navigation rail: active item', 'onSidebar', 'sidebarActive', AAA_TEXT],
  ['navigation rail: secondary text', 'onSidebarMuted', 'sidebar', AAA_TEXT],
  ['navigation rail: active marker', 'sidebarAccent', 'sidebarActive', NON_TEXT],
  ['navigation rail: « Espace » box', 'onSidebar', 'sidebarRaised', AAA_TEXT],
  ['unchecked boxes and outlines', 'outline', 'surfaceContainerLowest', NON_TEXT],
  ['placeholder text in a field', 'placeholder', 'surface', AA_TEXT],
  ['placeholder text on a card', 'placeholder', 'surfaceContainerLowest', AA_TEXT],
  ['chart bars, progress, similarity bars', 'dataMark', 'surfaceContainerLowest', NON_TEXT],
  ['sterile / done chip', 'onSuccessContainer', 'successContainer', AAA_TEXT],
  ['check marks (present, verified)', 'success', 'surfaceContainerLowest', NON_TEXT],
  ['notification badge figure', 'onBadge', 'badge', AAA_TEXT],
  ['blue tiles: label in ink', 'onPrimaryContainer', 'primaryContainer', AAA_TEXT],
  ['dashboard figures on a card', 'onSurface', 'surfaceContainerLowest', AAA_TEXT],
];

describe('contraste des couleurs (WCAG)', () => {
  it.each(pairs)('%s', (_nom, fg, bg, seuil) => {
    expect(ratio(color[fg], color[bg])).toBeGreaterThanOrEqual(seuil);
  });

  // Timeline bars carry their text in ink on the fill, and a coloured edge
  // that must stand out from the fill and from the white track.
  it.each(Object.entries(timeline))('frise %s', (_etat, { fill, edge }) => {
    expect(ratio(color.onSurface, fill)).toBeGreaterThanOrEqual(AAA_TEXT);
    expect(ratio(color.onSurfaceVariant, fill)).toBeGreaterThanOrEqual(AAA_TEXT);
    expect(ratio(edge, fill)).toBeGreaterThanOrEqual(NON_TEXT);
  });

  it.each(Object.entries(ton))('pastille %s', (_nom, { fond, trait }) => {
    expect(ratio(color.onSurface, fond)).toBeGreaterThanOrEqual(AAA_TEXT);
    expect(ratio(trait, fond)).toBeGreaterThanOrEqual(NON_TEXT);
    expect(ratio(trait, color.surfaceContainerLowest)).toBeGreaterThanOrEqual(4.5);
  });
});
