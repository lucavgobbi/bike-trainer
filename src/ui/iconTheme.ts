import type { IconAction } from './IconButton'

/** Icon colours per action. Mirrored by the custom properties in IconButton.css. */
export const ICON_COLORS: Record<IconAction, string> = {
  add: '#3fb950',
  remove: '#f85149',
  close: '#9aa7b5',
  cancel: '#9aa7b5',
  upload: '#58a6ff',
}

/** Cancel turns amber on hover and focus. */
export const CANCEL_HOVER = '#d29922'

/** Background of the options and dialog panels. */
export const PANEL_BG = '#131820'
