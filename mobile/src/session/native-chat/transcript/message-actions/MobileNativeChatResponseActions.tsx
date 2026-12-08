import { useContext } from 'react'
import { Pressable, View } from 'react-native'
import { Ellipsis, Quote } from 'lucide-react-native'
import type { NativeChatMessage } from '../../../../../../src/shared/native-chat/native-chat-types'
import {
  MobileSourceCopyButton,
  paddedIconButton
} from '../../../../components/code-presentation/MobileSourceCopyButton'
import { pressedStyle, spacing } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { MobileNativeChatRowOverlaysContext } from './mobile-native-chat-row-overlays'
import {
  consumeSelectedChatQuoteText,
  KEEP_QUOTE_SELECTION_PROPS,
  MobileNativeChatQuoteContext
} from '../../composer/quotes/mobile-native-chat-quote-context'

/** Copy, Quote, then ⋯ for the rest (time, select, fork), under an agent's reply. */
export function MobileNativeChatResponseActions({
  message,
  copyText
}: {
  message: NativeChatMessage
  copyText: string
}): React.JSX.Element {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const { openActions } = useContext(MobileNativeChatRowOverlaysContext)
  const quoteText = useContext(MobileNativeChatQuoteContext)
  return (
    <View style={styles.actions}>
      {copyText.length > 0 ? (
        <MobileSourceCopyButton
          key={message.id}
          text={copyText}
          padded
          accessibilityLabel={t('chat.message.copyMessage', 'Copy message')}
        />
      ) : null}
      {quoteText && copyText.length > 0 ? (
        <Pressable
          testID="message-quote-button"
          style={({ pressed }) => [paddedIconButton, pressed && pressedStyle]}
          accessibilityRole="button"
          accessibilityLabel={t('chat.selectionQuote.action', 'Quote')}
          accessibilityHint={t(
            'chat.selectionQuote.hint',
            'Adds the selected text to your message as a quote'
          )}
          onPress={() => quoteText(consumeSelectedChatQuoteText() ?? copyText)}
          {...KEEP_QUOTE_SELECTION_PROPS}
        >
          <Quote size={16} color={colors.textMuted} />
        </Pressable>
      ) : null}
      <Pressable
        style={({ pressed }) => [paddedIconButton, pressed && pressedStyle]}
        accessibilityRole="button"
        accessibilityLabel={t('chat.message.moreActions', 'More actions')}
        onPress={() => openActions(message, 'press')}
      >
        <Ellipsis size={16} color={colors.textMuted} />
      </Pressable>
    </View>
  )
}

const stylesSheet = themedStyleSheet(() => ({
  // 32 pt boxes 12 apart: their 44 pt targets meet without overlapping.
  actions: {
    flexDirection: 'row',
    gap: spacing.md
  }
}))
