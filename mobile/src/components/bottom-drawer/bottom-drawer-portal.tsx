import { type ReactNode } from 'react'
import { Modal } from 'react-native'

type Props = {
  onRequestClose: () => void
  children: ReactNode
}

export function BottomDrawerPortal({ onRequestClose, children }: Props) {
  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onRequestClose}
    >
      {children}
    </Modal>
  )
}
