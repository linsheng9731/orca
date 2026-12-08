import { useContext } from 'react'
import { Pressable, View } from 'react-native'
import { Quote } from 'lucide-react-native'
import type { NativeChatMessage } from '../../../../../../src/shared/native-chat/native-chat-types'
import { nativeChatMessageCopyText } from '../../../../../../src/shared/native-chat/transcript/messages/native-chat-message-copy-text'
import { deriveNativeChatRowContent } from '../../../../../../src/shared/native-chat/transcript/row-content/native-chat-row-content'
import { MobileNativeChatRewindButton } from '../message-actions/MobileNativeChatRewindButton'
import { MobileNativeChatResponseActions } from '../message-actions/MobileNativeChatResponseActions'
import {
  MobileSourceCopyButton,
  paddedIconButton
} from '../../../../components/code-presentation/MobileSourceCopyButton'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { pressedStyle } from '../../../../theme/mobile-theme'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'
import { stylesSheet } from './mobile-native-chat-message-styles'
import { useThemedStyles } from '../../../../theme/themed-styles'
import {
  consumeSelectedChatQuoteText,
  KEEP_QUOTE_SELECTION_PROPS,
  MobileNativeChatQuoteContext
} from '../../composer/quotes/mobile-native-chat-quote-context'

/** A reply's copy, quote and ⋯ (its time, fork and the rest); your own message shows Rewind while the chat can, Quote, then Copy. */
export function MobileNativeChatMessageMeta({
  message,
  rewindable
}: {
  message: NativeChatMessage
  rewindable?: true
}): React.JSX.Element | null {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const quoteText = useContext(MobileNativeChatQuoteContext)
  if (message.role === 'user') {
    // Desktop's copy beside Rewind, with the same words; an image-only message has none to copy.
    const copyText = nativeChatMessageCopyText(message)
    return rewindable || copyText.length > 0 ? (
      <View style={styles.meta}>
        <View style={styles.metaActions}>
          {rewindable ? <MobileNativeChatRewindButton itemId={message.id} /> : null}
          {quoteText && copyText.length > 0 ? (
            <Pressable
              testID="message-quote-button"
              style={({ pressed }) => [paddedIconButton, pressed && pressedStyle]}
              accessibilityRole="button"
              accessibilityLabel={t('chat.selectionQuote.action', 'Quote')}
              onPress={() => quoteText(consumeSelectedChatQuoteText() ?? copyText)}
              {...KEEP_QUOTE_SELECTION_PROPS}
            >
              <Quote size={16} color={colors.textMuted} />
            </Pressable>
          ) : null}
          {/* Last, on the bubble's edge, so Rewind coming or going never moves it. */}
          {copyText.length > 0 ? (
            <MobileSourceCopyButton
              key={message.id}
              text={copyText}
              padded
              accessibilityLabel={t('chat.message.copyMessage', 'Copy message')}
            />
          ) : null}
        </View>
      </View>
    ) : null
  }
  // A row of tool work alone says nothing to act on; an image or visual reply still has ⋯.
  const content = deriveNativeChatRowContent(message.blocks)
  if (!content.hasText && !content.hasImages) {
    return null
  }
  return (
    <View style={[styles.meta, styles.metaReply]}>
      <View style={styles.metaReplyActions}>
        <MobileNativeChatResponseActions
          message={message}
          copyText={nativeChatMessageCopyText(message)}
        />
      </View>
    </View>
  )
}
