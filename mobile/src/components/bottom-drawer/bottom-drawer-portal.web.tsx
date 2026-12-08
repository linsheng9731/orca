import { type ReactNode } from 'react'
import { createPortal } from 'react-dom'

type Props = {
  onRequestClose: () => void
  children: ReactNode
}

// Portal directly into document.body on web, bypassing RNW <Modal>'s ModalFocusTrap which steals focus into exiting drawers and drops focus to BODY on unmount.
export function BottomDrawerPortal({ children }: Props) {
  if (typeof document === 'undefined') {
    return null
  }
  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        pointerEvents: 'none',
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      {children}
    </div>,
    document.body
  )
}
