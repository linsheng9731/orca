import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native'

const useIsomorphicLayoutEffect = Platform.OS === 'web' ? useLayoutEffect : useEffect

type WebRadioGroupProps = {
  label: string
  /** Changes when the selected value or visible option count updates so roving tabindex stays in sync. */
  dependencyKey: string | number
  /** Selection-follows-focus callback for arrow/Home/End keys; when omitted, clicks the target radio. */
  onSelectRadio?: (index: number) => void
  /** When false, arrow/Home/End keys move roving focus without immediately activating the option. */
  selectOnFocus?: boolean
  style?: StyleProp<ViewStyle>
  children: ReactNode
}

/**
 * Exposes a WAI-ARIA `radiogroup` on web with single roving `tabindex`, selection-follows-focus
 * arrow/Home/End navigation, and `Space` activation across descendant `[role="radio"]` controls.
 */
export function WebRadioGroup({
  label,
  dependencyKey,
  onSelectRadio,
  selectOnFocus = true,
  style,
  children
}: WebRadioGroupProps) {
  const groupDomRef = useRef<HTMLElement | null>(null)
  const onSelectRadioRef = useRef(onSelectRadio)
  onSelectRadioRef.current = onSelectRadio
  const selectOnFocusRef = useRef(selectOnFocus)
  selectOnFocusRef.current = selectOnFocus

  useIsomorphicLayoutEffect(() => {
    if (Platform.OS !== 'web') {
      return undefined
    }
    const group = groupDomRef.current
    if (!group) {
      return undefined
    }
    const getRadios = (): HTMLElement[] =>
      Array.from(
        group.querySelectorAll<HTMLElement>('[role="radio"]:not([aria-disabled="true"])')
      ).filter((el) => el.getClientRects().length > 0)

    const ensureRovingTabStop = () => {
      const radios = getRadios()
      if (radios.length === 0) {
        return
      }
      const checked = radios.find((el) => el.getAttribute('aria-checked') === 'true')
      const active =
        checked ??
        (document.activeElement instanceof HTMLElement && radios.includes(document.activeElement)
          ? document.activeElement
          : undefined) ??
        radios.find((el) => el.getAttribute('tabindex') === '0') ??
        radios[0]
      for (const radio of radios) {
        radio.setAttribute('tabindex', radio === active ? '0' : '-1')
      }
    }

    ensureRovingTabStop()
    const frame = requestAnimationFrame(ensureRovingTabStop)

    const onKeyDown = (event: KeyboardEvent) => {
      const isSpace = event.key === ' ' || event.key === 'Spacebar'
      if (
        !isSpace &&
        event.key !== 'ArrowDown' &&
        event.key !== 'ArrowUp' &&
        event.key !== 'ArrowRight' &&
        event.key !== 'ArrowLeft' &&
        event.key !== 'Home' &&
        event.key !== 'End'
      ) {
        return
      }
      const radios = getRadios()
      if (radios.length === 0) {
        return
      }
      const currentIndex = radios.findIndex((el) => el === document.activeElement)
      if (currentIndex === -1) {
        return
      }
      event.preventDefault()
      if (isSpace) {
        radios[currentIndex]?.click()
        return
      }
      let nextIndex = currentIndex
      if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
        nextIndex = (currentIndex + 1) % radios.length
      } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
        nextIndex = (currentIndex - 1 + radios.length) % radios.length
      } else if (event.key === 'Home') {
        nextIndex = 0
      } else if (event.key === 'End') {
        nextIndex = radios.length - 1
      }
      const nextRadio = radios[nextIndex]
      if (!nextRadio) {
        return
      }
      for (const radio of radios) {
        radio.setAttribute('tabindex', radio === nextRadio ? '0' : '-1')
      }
      nextRadio.focus()
      if (!selectOnFocusRef.current) {
        return
      }
      if (onSelectRadioRef.current) {
        onSelectRadioRef.current(nextIndex)
      } else {
        nextRadio.click()
      }
    }

    const observer =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => ensureRovingTabStop())
        : null
    observer?.observe(group, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-checked', 'aria-disabled']
    })

    group.addEventListener('keydown', onKeyDown)
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      group.removeEventListener('keydown', onKeyDown)
    }
  }, [dependencyKey])

  return (
    <View
      ref={
        Platform.OS === 'web'
          ? (node: unknown) => {
              groupDomRef.current = node as HTMLElement | null
            }
          : undefined
      }
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={style}
    >
      {children}
    </View>
  )
}
