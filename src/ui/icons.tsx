import type { SVGProps } from 'react'

type P = SVGProps<SVGSVGElement>

function Base({ children, ...p }: P) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...p}>
      {children}
    </svg>
  )
}

export const IconCalendar = (p: P) => (
  <Base {...p}><path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" /></Base>
)
export const IconUsers = (p: P) => (
  <Base {...p}><path d="M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM21 19v-1a4 4 0 0 0-3-3.9M15.5 4.1a3 3 0 0 1 0 5.8" /></Base>
)
export const IconChart = (p: P) => (
  <Base {...p}><path d="M4 19V10M10 19V5M16 19v-6M22 19H2" /></Base>
)
export const IconPlus = (p: P) => (
  <Base {...p}><path d="M12 5v14M5 12h14" /></Base>
)
export const IconX = (p: P) => (
  <Base {...p}><path d="M6 6l12 12M18 6 6 18" /></Base>
)
export const IconCheck = (p: P) => (
  <Base {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></Base>
)
export const IconChevronLeft = (p: P) => (
  <Base {...p}><path d="m15 18-6-6 6-6" /></Base>
)
export const IconChevronRight = (p: P) => (
  <Base {...p}><path d="m9 18 6-6-6-6" /></Base>
)
export const IconClock = (p: P) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Base>
)
export const IconWallet = (p: P) => (
  <Base {...p}><path d="M4 7a2 2 0 0 1 2-2h11v4M4 7v10a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H6a2 2 0 0 1-2-2Z" /><circle cx="16" cy="14" r="1" fill="currentColor" /></Base>
)
export const IconPackage = (p: P) => (
  <Base {...p}><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3ZM4 7.5l8 4.5 8-4.5M12 12v9" /></Base>
)
export const IconTarget = (p: P) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><path d="M12 12h.01" /></Base>
)
export const IconUndo = (p: P) => (
  <Base {...p}><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></Base>
)
export const IconArrows = (p: P) => (
  <Base {...p}><path d="M7 4v16M7 4 4 7M7 4l3 3M17 20V4M17 20l-3-3M17 20l3-3" /></Base>
)
export const IconInfo = (p: P) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></Base>
)
export const IconPhone = (p: P) => (
  <Base {...p}><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" /></Base>
)
export const IconSend = (p: P) => (
  <Base {...p}><path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z" /></Base>
)
export const IconPencil = (p: P) => (
  <Base {...p}><path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" /></Base>
)
export const IconTrash = (p: P) => (
  <Base {...p}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></Base>
)
export const IconArchive = (p: P) => (
  <Base {...p}><path d="M3 5h18v4H3zM5 9v10h14V9M10 13h4" /></Base>
)
export const IconSparkles = (p: P) => (
  <Base {...p}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" /></Base>
)
export const IconBan = (p: P) => (
  <Base {...p}><circle cx="12" cy="12" r="9" /><path d="m6 6 12 12" /></Base>
)
export const IconUserX = (p: P) => (
  <Base {...p}><path d="M15 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM17 8l4 4M21 8l-4 4" /></Base>
)
export const IconSettings = (p: P) => (
  <Base {...p}><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></Base>
)
export const IconNote = (p: P) => (
  <Base {...p}><path d="M5 4h10l4 4v12H5V4Z" /><path d="M15 4v4h4M8 12h8M8 16h5" /></Base>
)
export const IconSearch = (p: P) => (
  <Base {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></Base>
)
export const IconGift = (p: P) => (
  <Base {...p}><path d="M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7S10.5 3 8 4s0 3 4 3ZM12 7s1.5-4 4-3 0 3-4 3Z" /></Base>
)
