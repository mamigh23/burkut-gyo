// SF Symbols geometrisini izleyen ince çizgi ikon seti.
//
// Her sembol 24×24 kutuya, 1.6 birim çizgi kalınlığıyla ve yuvarlatılmış
// birleşimlerle çizilir — SF Symbols'ün varsayılan "Regular" ağırlığının
// optik dengesi. Renk `currentColor` ile gelir; böylece sistem renkleri ve
// dolgulu/hiyerarşik varyantlar tek yerden yönetilir.
//
// Kaynak: HIG › SF Symbols — "You can use a symbol to convey an object or
// concept wherever interface icons can appear, such as in toolbars, tab bars,
// context menus, and within text." Symbol adları Apple'ın adlandırma
// düzenine yakın tutuldu (square.grid.2x2, magnifyingglass, heart, …).

import type { SVGProps } from 'react'

type IconName =
  | 'square.grid.2x2' | 'bubble.left.and.bubble.right' | 'person.2' | 'heart' | 'heart.fill'
  | 'magnifyingglass' | 'line.3.horizontal.decrease' | 'arrow.up.arrow.down' | 'chevron.down'
  | 'chevron.right' | 'chevron.left' | 'xmark' | 'checkmark' | 'bell' | 'clock'
  | 'doc.on.doc' | 'square.stack.3d.up' | 'mappin.and.ellipse' | 'house' | 'questionmark.circle'
  | 'gearshape' | 'shield.lefthalf.filled' | 'sparkles' | 'command' | 'arrow.right'
  | 'arrow.down.left' | 'ellipsis' | 'trash' | 'pencil' | 'photo' | 'video'

const paths: Record<IconName, React.ReactNode> = {
  'square.grid.2x2': <><rect x="3.5" y="3.5" width="7" height="7" rx="1.6" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.6" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.6" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.6" /></>,
  'bubble.left.and.bubble.right': <><path d="M3.5 9.5a2.6 2.6 0 0 1 2.6-2.6h4.6a2.6 2.6 0 0 1 2.6 2.6v2.4a2.6 2.6 0 0 1-2.6 2.6H7.3L4.4 16.9a.6.6 0 0 1-1-.5z" /><path d="M15 8.4h1.9a2.6 2.6 0 0 1 2.6 2.6v2.3a2.6 2.6 0 0 1-2.6 2.6h-.7l-2.1 1.6v-1.7" opacity=".55" /></>,
  'person.2': <><circle cx="9" cy="8.4" r="3.1" /><path d="M3.4 19.2c0-2.9 2.5-4.7 5.6-4.7s5.6 1.8 5.6 4.7" /><path d="M15.6 6.1a2.9 2.9 0 0 1 0 5.6M17.3 14.9c2.1.4 3.4 1.9 3.4 4.1" opacity=".55" /></>,
  heart: <path d="M12 19.4 5.6 13.3a3.9 3.9 0 0 1 5.5-5.5l.9.9.9-.9a3.9 3.9 0 0 1 5.5 5.5z" />,
  'heart.fill': <path d="M12 19.4 5.6 13.3a3.9 3.9 0 0 1 5.5-5.5l.9.9.9-.9a3.9 3.9 0 0 1 5.5 5.5z" fill="currentColor" stroke="none" />,
  magnifyingglass: <><circle cx="10.6" cy="10.6" r="6.1" /><path d="m15.2 15.2 4.3 4.3" /></>,
  'line.3.horizontal.decrease': <><path d="M4 7h16M7 12h13M10.5 17h9.5" /></>,
  'arrow.up.arrow.down': <><path d="M8 4.5v15M8 4.5 5 7.9M8 4.5l3 3.4" /><path d="M16 19.5v-15M16 19.5l-3-3.4M16 19.5l3-3.4" opacity=".55" /></>,
  'chevron.down': <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />,
  'chevron.right': <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />,
  'chevron.left': <path d="M14.5 6.5 9 12l5.5 5.5" />,
  xmark: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  checkmark: <path d="m5.5 12.5 4.3 4.3 8.7-9.6" />,
  bell: <><path d="M18 15.4V11a6 6 0 1 0-12 0v4.4L4.4 17.5h15.2z" /><path d="M9.8 20.3a2.4 2.4 0 0 0 4.4 0" /></>,
  clock: <><circle cx="12" cy="12" r="8.2" /><path d="M12 7.4V12l3.2 1.9" /></>,
  'doc.on.doc': <><rect x="8" y="3.5" width="11" height="14" rx="2.2" /><path d="M16 20.5H6.6A2.1 2.1 0 0 1 4.5 18.4V8" opacity=".55" /></>,
  'square.stack.3d.up': <><path d="m12 3.5 7.6 4.1L12 11.7 4.4 7.6z" /><path d="m4.4 12.3 7.6 4.1 7.6-4.1M4.4 16.4l7.6 4.1 7.6-4.1" opacity=".55" /></>,
  'mappin.and.ellipse': <><path d="M12 20.6s6-5.4 6-10a6 6 0 1 0-12 0c0 4.6 6 10 6 10z" /><circle cx="12" cy="10.3" r="2.3" /></>,
  house: <><path d="m4 10.4 8-6.4 8 6.4V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z" /><path d="M9.7 20.5v-5.9h4.6v5.9" /></>,
  'questionmark.circle': <><circle cx="12" cy="12" r="8.2" /><path d="M9.7 9.6a2.4 2.4 0 1 1 3.5 2.2c-.8.4-1.2 1-1.2 1.9" /><circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none" /></>,
  gearshape: <><circle cx="12" cy="12" r="2.9" /><path d="M19.3 14.2a1.6 1.6 0 0 0 .3 1.8l.1.1a1.9 1.9 0 1 1-2.7 2.7l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5v.3a1.9 1.9 0 0 1-3.8 0v-.2a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a1.9 1.9 0 1 1-2.7-2.7l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1h-.3a1.9 1.9 0 0 1 0-3.8h.2a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a1.9 1.9 0 1 1 2.7-2.7l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5v-.3a1.9 1.9 0 0 1 3.8 0v.2a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a1.9 1.9 0 1 1 2.7 2.7l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1h.3a1.9 1.9 0 0 1 0 3.8h-.2a1.6 1.6 0 0 0-1.5 1z" /></>,
  'shield.lefthalf.filled': <><path d="M12 3.6 5 6.2v5.5c0 4.3 2.9 7.4 7 8.7 4.1-1.3 7-4.4 7-8.7V6.2z" /><path d="M12 3.6v16.8c4.1-1.3 7-4.4 7-8.7V6.2z" fill="currentColor" stroke="none" opacity=".28" /></>,
  sparkles: <><path d="m12 4.2 1.7 4.6 4.6 1.7-4.6 1.7L12 16.8l-1.7-4.6L5.7 10.5l4.6-1.7z" /><path d="m18.4 15.2.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8z" opacity=".55" /></>,
  command: <path d="M8.6 4.5A2.1 2.1 0 1 1 10.7 8v8a2.1 2.1 0 1 1-2.1-2.1h6.8A2.1 2.1 0 1 1 13.3 16V8a2.1 2.1 0 1 1 2.1 2.1H8.6" />,
  'arrow.right': <path d="M4.5 12h14M13.5 7l5 5-5 5" />,
  'arrow.down.left': <><path d="M12.5 12.5 18 18M9.5 19.5l-5-5M4.5 19.5V14.5M4.5 19.5h5M19.5 9.5l-5-5M14.5 4.5h5M19.5 4.5v5" opacity=".55" /></>,
  ellipsis: <><circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none" /></>,
  trash: <><path d="M4.8 7.2h14.4M9.6 7.2V5.4a1.4 1.4 0 0 1 1.4-1.4h2a1.4 1.4 0 0 1 1.4 1.4v1.8" /><path d="M6.6 7.2 7.6 19a1.6 1.6 0 0 0 1.6 1.5h5.6a1.6 1.6 0 0 0 1.6-1.5l1-11.8" /></>,
  pencil: <path d="M4.6 19.4h3.1l10-10a2.19 2.19 0 0 0-3.1-3.1l-10 10zM13.4 6.9l3.7 3.7" />,
  photo: <><rect x="3.6" y="5.4" width="16.8" height="13.2" rx="2.4" /><circle cx="8.7" cy="10.2" r="1.5" /><path d="m4.6 16.6 4.4-4 3 2.8 3.2-3.4 4.2 4.6" /></>,
  video: <><rect x="3" y="6.4" width="12.4" height="11.2" rx="2.4" /><path d="m15.4 11.4 4-2.4a.6.6 0 0 1 .9.5v5a.6.6 0 0 1-.9.5l-4-2.4z" /></>,
}

type SymbolProps = SVGProps<SVGSVGElement> & { name: IconName; size?: number; filled?: boolean }

export default function Symbol({ name, size = 18, filled = false, ...rest }: SymbolProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {paths[filled && name === 'heart' ? 'heart.fill' : name]}
    </svg>
  )
}

export type { IconName }
