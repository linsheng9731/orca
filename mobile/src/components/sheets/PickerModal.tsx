import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useState, type ReactNode } from 'react'
import { View } from 'react-native'
import { spacing } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { BottomDrawer } from '../bottom-drawer/BottomDrawer'
import {
  LIST_LEADING_INSET,
  LIST_ROW_PADDING,
  ListGroup,
  ListRow,
  SectionHeader
} from '../list/ListGroup'
import { WebRadioGroup } from '../list/WebRadioGroup'
import { MobileSearchField } from '../controls/MobileSearchField'
import { SheetHeader } from '../nav-bar/SheetHeader'

export type PickerOption<T extends string = string> = {
  value: T
  label: string
  subtitle?: string
  disabled?: boolean
  renderIcon?: (selected: boolean) => ReactNode
  /** Options sharing a section are grouped under its header, in the order they appear. */
  section?: string
}

type Props<T extends string = string> = {
  visible: boolean
  title: string
  subtitle?: string
  options: PickerOption<T>[]
  selected: T
  onSelect: (value: T) => void
  onLongSelect?: (value: T) => void
  onClose: () => void
  onAfterClose?: () => void
  zIndex?: number
  searchable?: boolean
  selectOnFocus?: boolean
}

type PickerModalContentProps<T extends string = string> = Pick<
  Props<T>,
  | 'title'
  | 'options'
  | 'selected'
  | 'onSelect'
  | 'onLongSelect'
  | 'onClose'
  | 'searchable'
  | 'selectOnFocus'
>

export function PickerModal<T extends string = string>({
  visible,
  title,
  subtitle,
  options,
  selected,
  onSelect,
  onLongSelect,
  onClose,
  onAfterClose,
  zIndex,
  searchable,
  selectOnFocus
}: Props<T>) {
  return (
    <BottomDrawer visible={visible} onClose={onClose} onAfterClose={onAfterClose} zIndex={zIndex}>
      <SheetHeader title={title} subtitle={subtitle || undefined} />

      <PickerModalContent
        title={title}
        options={options}
        selected={selected}
        onSelect={onSelect}
        onLongSelect={onLongSelect}
        onClose={onClose}
        searchable={searchable}
        selectOnFocus={selectOnFocus}
      />
    </BottomDrawer>
  )
}

function PickerModalContent<T extends string = string>({
  title,
  options,
  selected,
  onSelect,
  onLongSelect,
  onClose,
  searchable,
  selectOnFocus
}: PickerModalContentProps<T>) {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const [query, setQuery] = useState('')
  const visibleOptions = searchable
    ? options.filter((option) =>
        `${option.label} ${option.subtitle ?? ''}`
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase())
      )
    : options
  // Put option rows in shown child; closed BottomDrawer returns null, avoiding hidden-content rebuilds on parent renders.
  const hasIcons = visibleOptions.some((opt) => opt.renderIcon !== undefined)
  const sections: { title: string | undefined; options: PickerOption<T>[] }[] = []
  for (const opt of visibleOptions) {
    const last = sections.at(-1)
    if (last && last.title === opt.section) {
      last.options.push(opt)
    } else {
      sections.push({ title: opt.section, options: [opt] })
    }
  }
  const enabledOptions = visibleOptions.filter((opt) => !opt.disabled)
  return (
    <View style={styles.content}>
      {searchable ? (
        <MobileSearchField
          value={query}
          onChangeText={setQuery}
          placeholder={t('automations.mobile.searchOptions', 'Search options')}
        />
      ) : null}
      <WebRadioGroup
        label={title}
        dependencyKey={`${selected}:${visibleOptions.length}`}
        selectOnFocus={selectOnFocus ?? selected !== ''}
        onSelectRadio={(index) => {
          const opt = enabledOptions[index]
          if (opt) {
            onSelect(opt.value)
          }
        }}
        style={styles.content}
      >
        {sections.map((section, index) => (
          <View key={section.options[0]?.value}>
            {section.title !== undefined ? (
              <SectionHeader title={section.title} first={index === 0} />
            ) : null}
            <ListGroup separatorInset={hasIcons ? LIST_LEADING_INSET : LIST_ROW_PADDING}>
              {section.options.map((opt) => {
                const isSelected = opt.value === selected
                return (
                  <ListRow
                    key={opt.value}
                    title={opt.label}
                    subtitle={opt.subtitle}
                    leading={opt.renderIcon?.(isSelected)}
                    selected={isSelected}
                    disabled={opt.disabled}
                    accessibilityRole="radio"
                    onPress={() => {
                      onSelect(opt.value)
                      onClose()
                    }}
                    onLongPress={
                      onLongSelect
                        ? () => {
                            onLongSelect(opt.value)
                            onClose()
                          }
                        : undefined
                    }
                  />
                )
              })}
            </ListGroup>
          </View>
        ))}
      </WebRadioGroup>
    </View>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  content: {
    gap: spacing.sm
  }
}))
