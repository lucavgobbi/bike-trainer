import type { ReactNode } from 'react'

function Svg({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

export function PlusIcon() {
  return (
    <Svg>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  )
}

export function TrashIcon() {
  return (
    <Svg>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </Svg>
  )
}

export function CloseIcon() {
  return (
    <Svg>
      <path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  )
}

export function UndoIcon() {
  return (
    <Svg>
      <path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />
    </Svg>
  )
}

export function BurgerIcon() {
  return (
    <Svg>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </Svg>
  )
}

export function UploadIcon() {
  return (
    <Svg>
      <path d="M12 15V4M7 9l5-5 5 5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
    </Svg>
  )
}

export function SensorsIcon() {
  return (
    <Svg size={18}>
      <path d="M7 7l10 10-5 5V2l5 5L7 17" />
    </Svg>
  )
}

export function DisplayIcon() {
  return (
    <Svg size={18}>
      <path d="M3 5h18v12H3zM8 21h8M12 17v4" />
    </Svg>
  )
}

export function RoutesIcon() {
  return (
    <Svg size={18}>
      <path d="M3 20l6-11 4 6 3-4 5 9z" />
    </Svg>
  )
}

export function WorkoutsIcon() {
  return (
    <Svg size={18}>
      <path d="M4 20v-6M10 20V8M16 20v-9M22 20H2" />
    </Svg>
  )
}

export function HistoryIcon() {
  return (
    <Svg size={18}>
      <path d="M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7M3 4v5h5" />
    </Svg>
  )
}

export function GeneralIcon() {
  return (
    <Svg size={18}>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M8 14v6" />
    </Svg>
  )
}

export function AdvancedIcon() {
  return (
    <Svg size={18}>
      <path d="M8 8l-5 4 5 4M16 8l5 4-5 4M14 5l-4 14" />
    </Svg>
  )
}

export function AboutIcon() {
  return (
    <Svg>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </Svg>
  )
}

/** An open book: the HUD guide. */
export function InfoIcon() {
  return (
    <Svg>
      <path d="M2 5h6a4 4 0 0 1 4 4v11a3 3 0 0 0-3-3H2zM22 5h-6a4 4 0 0 0-4 4v11a3 3 0 0 1 3-3h7z" />
    </Svg>
  )
}

export function GithubIcon() {
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.89 1.52 2.34 1.08 2.9.83.09-.65.35-1.08.63-1.33-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2z" />
    </svg>
  )
}
