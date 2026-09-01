import { useWindowDimensions } from 'react-native';

import { breakpoint, theme, type Theme } from './tokens';

export interface ThemeContext extends Theme {
  /**
   * True on hospital PCs, false on staff phones.
   *
   * Derived from live window width rather than platform, because the same web build
   * is opened both on a ward PC and on a phone browser. Layout should follow the
   * space actually available, not a guess about the device.
   */
  isDesktop: boolean;
}

/**
 * Access design tokens and the current layout mode.
 *
 * Deliberately not a React context: the tokens are static module data, so there is
 * nothing to provide and no re-render to trigger. Only the responsive flag is
 * dynamic, and `useWindowDimensions` already tracks that.
 */
export function useTheme(): ThemeContext {
  const { width } = useWindowDimensions();
  return { ...theme, isDesktop: width >= breakpoint.desktop };
}
