import { useWindowDimensions } from 'react-native';

import { breakpoint, columnsForWidth, theme, type Theme } from './tokens';

export type LayoutSize = 'compact' | 'medium' | 'expanded' | 'wide';

export interface ThemeContext extends Theme {
  /** Live viewport width. */
  width: number;
  size: LayoutSize;
  /** Phone-sized: bottom tabs, single column, one-handed reach. */
  isCompact: boolean;
  /**
   * Wide enough for the sidebar shell.
   *
   * Derived from live window width rather than platform, because the same web
   * build is opened both on a ward PC and in a phone browser. Layout should
   * follow the space actually available, not a guess about the device.
   */
  isDesktop: boolean;
  /** Card columns at this width. Grid measures its own container for exact sizing. */
  columns: 1 | 2 | 3 | 4;
  /** Page padding: generous on a monitor, tight where screen space is scarce. */
  gutter: number;
}

function sizeForWidth(width: number): LayoutSize {
  if (width >= breakpoint.wide) return 'wide';
  if (width >= breakpoint.expanded) return 'expanded';
  if (width >= breakpoint.medium) return 'medium';
  return 'compact';
}

/**
 * Access design tokens and the current layout mode.
 *
 * Deliberately not a React context: the tokens are static module data, so there
 * is nothing to provide and no re-render to trigger. Only the responsive values
 * are dynamic, and `useWindowDimensions` already tracks those.
 */
export function useTheme(): ThemeContext {
  const { width } = useWindowDimensions();
  const size = sizeForWidth(width);

  return {
    ...theme,
    width,
    size,
    isCompact: size === 'compact',
    isDesktop: width >= breakpoint.medium,
    columns: columnsForWidth(width),
    gutter: size === 'compact' ? theme.space.md : theme.space.lg,
  };
}
