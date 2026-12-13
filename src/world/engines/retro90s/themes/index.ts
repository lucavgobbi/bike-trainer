import type { RetroTheme } from '../theme'
import { waterfront } from './waterfront'

/** Every theme the 90s engine can draw; ids match `retro90s.themes` in the registry. */
export const RETRO_THEMES: Readonly<Record<string, RetroTheme>> = { [waterfront.id]: waterfront }
export const DEFAULT_RETRO_THEME = waterfront
