import type { ModernTheme } from '../theme'
import { countryside } from './countryside'
import { waterfront } from './waterfront'

/** Every theme the Modern engine can draw; ids match `modern.themes` in the registry. */
export const MODERN_THEMES: Readonly<Record<string, ModernTheme>> = { [waterfront.id]: waterfront, [countryside.id]: countryside }
export const DEFAULT_MODERN_THEME = waterfront

/** An unknown id (including prototype keys such as 'constructor') gives the default theme. */
export const modernThemeFor = (id: string): ModernTheme => (Object.hasOwn(MODERN_THEMES, id) ? MODERN_THEMES[id] : DEFAULT_MODERN_THEME)
