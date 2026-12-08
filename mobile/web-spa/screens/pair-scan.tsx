// Standalone browser pairing screen replacing expo-camera QR scanner.
import { useEffect, useRef, useState } from 'react'
import {
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type TextInputInstance
} from 'react-native'
import { useRouter } from 'expo-router'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react-native'
import { extractPairingCodeFromUrl } from '../../src/pairing/pairing'
import { savePairedHost } from '../../src/host-catalog/host-store'
import { useMobileTranslation, useMobileUiLocale } from '../../src/i18n/use-mobile-translation'
import { useRestoreWebRouteFocus } from '../../src/navigation/web-route-focus'
import { spacing, radii, typography, pressedStyle } from '../../src/theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../src/theme/themed-styles'
import { useMobileColors } from '../../src/theme/use-mobile-color-scheme'

function defaultSameOriginWsUrl(): string {
  if (typeof window === 'undefined') return 'ws://127.0.0.1:6768'
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}/ws`
}

export default function PairScanStandaloneWebScreen() {
  const router = useRouter()
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const isZh = useMobileUiLocale().startsWith('zh')
  useRestoreWebRouteFocus('pair-scan')
  const copy = {
    back: t('common.back', 'Back'),
    title: isZh ? '连接 Orca 主机' : t('home.emptyState.pairComputer', 'Pair a computer'),
    enterCodeError: isZh
      ? '请输入配对码或 orca://pair 链接'
      : 'Enter a pairing code or orca://pair link',
    directFieldsError: isZh
      ? '请填写 WebSocket 地址、Server Public Key (Base64) 和 Device Token'
      : 'Fill in WebSocket URL, Server Public Key (Base64), and Device Token',
    pasteTitle: isZh ? '粘贴配对码或配对链接' : 'Paste pairing code or link',
    pasteHint: isZh
      ? '在 Orca Desktop → Settings → Mobile 中复制配对链接或配对码。'
      : 'Copy the pairing link or code from Orca Desktop → Settings → Mobile.',
    codeLabel: isZh ? '配对码 / 配对链接' : 'Pairing code or link',
    codePlaceholder: isZh
      ? 'orca://pair?code=... 或直接粘贴配对码'
      : 'orca://pair?code=... or paste pairing code',
    connectWithCode: isZh ? '使用配对码连接' : 'Connect with pairing code',
    advancedTitle: isZh
      ? '高级选项：直连 WebSocket / 调试服务器'
      : 'Advanced: Direct WebSocket / Debug Server',
    advancedHint: isZh
      ? '仅用于本地开发、自建反代或 Mock Server 调试。'
      : 'For local development, reverse proxy, or Mock Server debugging.',
    wsHint: isZh
      ? '同源反代默认地址为 `/ws`（自动按 http/https 切换 ws/wss），也可填局域网 `ws://127.0.0.1:6768`。'
      : 'Same-origin proxy defaults to `/ws` (auto ws/wss), or enter a LAN address such as `ws://127.0.0.1:6768`.',
    hostNameLabel: isZh ? '主机名称' : 'Computer name',
    hostNamePlaceholder: isZh ? '例如：My MacBook Pro' : 'e.g. My MacBook Pro',
    wsUrlLabel: isZh ? 'WebSocket 地址' : 'WebSocket URL',
    wsUrlPlaceholder: isZh ? 'ws://127.0.0.1:6768 或 /ws' : 'ws://127.0.0.1:6768 or /ws',
    pubKeyPlaceholder: isZh ? '输入服务器 Base64 公钥' : 'Enter server Base64 public key',
    tokenPlaceholder: isZh ? '输入设备访问令牌' : 'Enter device access token',
    saveAndConnect: isZh ? '保存并直连主机' : 'Save and connect',
    saving: isZh ? '正在保存…' : 'Saving…'
  }

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      return
    }
    const previous = document.title
    document.title = `${copy.title} — Orca`
    return () => {
      document.title = previous
    }
  }, [copy.title])

  const [pairingInput, setPairingInput] = useState('')
  const [hostName, setHostName] = useState('Orca Local / Mock')
  const [wsUrl, setWsUrl] = useState(defaultSameOriginWsUrl)
  const [publicKeyB64, setPublicKeyB64] = useState('')
  const [deviceToken, setDeviceToken] = useState('mock-device-token')
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [focusedField, setFocusedField] = useState<string | null>(null)
  const pairingInputRef = useRef<TextInputInstance>(null)
  const disclosureRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (Platform.OS !== 'web' || !disclosureRef.current) {
      return
    }
    disclosureRef.current.setAttribute('aria-expanded', showAdvanced ? 'true' : 'false')
    if (showAdvanced) {
      disclosureRef.current.setAttribute('aria-controls', 'pair-advanced-ws-panel')
    } else {
      disclosureRef.current.removeAttribute('aria-controls')
    }
  }, [showAdvanced])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back()
    } else {
      router.replace('/')
    }
  }

  const handlePairingCode = () => {
    setError(null)
    const trimmed = pairingInput.trim()
    if (!trimmed) {
      setError(copy.enterCodeError)
      requestAnimationFrame(() => {
        pairingInputRef.current?.focus()
      })
      return
    }
    const extracted = extractPairingCodeFromUrl(trimmed) ?? trimmed
    router.replace({ pathname: '/pair-confirm', params: { code: extracted } })
  }

  const handleDirectConnect = async () => {
    setError(null)
    const trimmedUrl = wsUrl.trim()
    const trimmedKey = publicKeyB64.trim()
    const trimmedToken = deviceToken.trim()
    if (!trimmedUrl || !trimmedKey || !trimmedToken) {
      setError(copy.directFieldsError)
      return
    }
    setBusy(true)
    try {
      const hostId = `web-${Date.now()}`
      await savePairedHost({
        id: hostId,
        name: hostName.trim() || 'Orca Host',
        endpoint: trimmedUrl,
        publicKeyB64: trimmedKey,
        deviceToken: trimmedToken,
        lastConnected: Date.now()
      })
      router.replace({ pathname: '/h/[hostId]', params: { hostId } })
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) {
        return
      }
      if (document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      handleBack()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [router])

  const inputStyle = (key: string) => [styles.input, focusedField === key && styles.inputFocused]

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.container}
      showsVerticalScrollIndicator={Platform.OS === 'web'}
    >
      <View style={styles.headerRow}>
        <Pressable
          testID="pair-back-button"
          accessibilityRole="button"
          accessibilityLabel={copy.back}
          onPress={handleBack}
          {...(Platform.OS === 'web' ? ({ dataSet: { orcaHover: 'row' } } as object) : undefined)}
          style={(state) => {
            const hovered =
              Platform.OS === 'web' && (state as { pressed: boolean; hovered?: boolean }).hovered
            return [styles.backBtn, hovered && styles.btnHover, state.pressed && pressedStyle]
          }}
        >
          <ChevronLeft size={16} color={colors.textPrimary} strokeWidth={2.2} />
          <Text style={styles.backBtnText}>{copy.back}</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>
          {copy.title}
        </Text>
      </View>

      {error ? (
        <View style={styles.errorBox} accessibilityRole="alert">
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>{copy.pasteTitle}</Text>
        <Text style={styles.hint}>{copy.pasteHint}</Text>
        <Text nativeID="pair-code-label" style={styles.label}>
          {copy.codeLabel}
        </Text>
        <TextInput
          ref={pairingInputRef}
          testID="pair-code-input"
          value={pairingInput}
          onChangeText={setPairingInput}
          placeholder={copy.codePlaceholder}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={copy.codeLabel}
          aria-labelledby="pair-code-label"
          autoCapitalize="none"
          autoCorrect={false}
          blurOnSubmit={false}
          onFocus={() => setFocusedField('pairing')}
          onBlur={() => setFocusedField(null)}
          onSubmitEditing={handlePairingCode}
          style={inputStyle('pairing')}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.connectWithCode}
          onPress={handlePairingCode}
          {...(Platform.OS === 'web'
            ? ({ dataSet: { orcaHover: 'button' } } as object)
            : undefined)}
          style={({ pressed }) => [styles.primaryBtn, pressed && pressedStyle]}
        >
          <Text style={styles.primaryBtnText}>{copy.connectWithCode}</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Pressable
          ref={
            Platform.OS === 'web'
              ? (node) => {
                  const el = node as unknown as HTMLElement | null
                  disclosureRef.current = el
                  if (el) {
                    el.setAttribute('aria-expanded', showAdvanced ? 'true' : 'false')
                    if (showAdvanced) {
                      el.setAttribute('aria-controls', 'pair-advanced-ws-panel')
                    } else {
                      el.removeAttribute('aria-controls')
                    }
                  }
                }
              : undefined
          }
          accessibilityRole="button"
          accessibilityLabel={copy.advancedTitle}
          accessibilityState={{ expanded: showAdvanced }}
          onPress={() => setShowAdvanced((open) => !open)}
          {...(Platform.OS === 'web' ? ({ dataSet: { orcaHover: 'row' } } as object) : undefined)}
          style={({ pressed }) => [styles.disclosureRow, pressed && pressedStyle]}
        >
          {showAdvanced ? (
            <ChevronDown size={16} color={colors.textSecondary} strokeWidth={2.2} />
          ) : (
            <ChevronRight size={16} color={colors.textSecondary} strokeWidth={2.2} />
          )}
          <View style={styles.disclosureText}>
            <Text style={styles.sectionTitle}>{copy.advancedTitle}</Text>
            <Text style={styles.hint}>{copy.advancedHint}</Text>
          </View>
        </Pressable>

        {showAdvanced ? (
          <View nativeID="pair-advanced-ws-panel" style={styles.advancedBody}>
            <Text style={styles.hint}>{copy.wsHint}</Text>

            <Text nativeID="pair-host-name-label" style={styles.label}>
              {copy.hostNameLabel}
            </Text>
            <TextInput
              value={hostName}
              onChangeText={setHostName}
              placeholder={copy.hostNamePlaceholder}
              placeholderTextColor={colors.textMuted}
              accessibilityLabel={copy.hostNameLabel}
              aria-labelledby="pair-host-name-label"
              onFocus={() => setFocusedField('hostName')}
              onBlur={() => setFocusedField(null)}
              style={inputStyle('hostName')}
            />

            <Text nativeID="pair-ws-url-label" style={styles.label}>
              {copy.wsUrlLabel}
            </Text>
            <TextInput
              value={wsUrl}
              onChangeText={setWsUrl}
              placeholder={copy.wsUrlPlaceholder}
              placeholderTextColor={colors.textMuted}
              accessibilityLabel={copy.wsUrlLabel}
              aria-labelledby="pair-ws-url-label"
              autoCapitalize="none"
              autoCorrect={false}
              onFocus={() => setFocusedField('wsUrl')}
              onBlur={() => setFocusedField(null)}
              style={inputStyle('wsUrl')}
            />

            <Text nativeID="pair-pubkey-label" style={styles.label}>
              Server Public Key (Base64)
            </Text>
            <TextInput
              value={publicKeyB64}
              onChangeText={setPublicKeyB64}
              placeholder={copy.pubKeyPlaceholder}
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Server Public Key (Base64)"
              aria-labelledby="pair-pubkey-label"
              autoCapitalize="none"
              autoCorrect={false}
              onFocus={() => setFocusedField('publicKey')}
              onBlur={() => setFocusedField(null)}
              style={inputStyle('publicKey')}
            />

            <Text nativeID="pair-token-label" style={styles.label}>
              Device Token
            </Text>
            <TextInput
              value={deviceToken}
              onChangeText={setDeviceToken}
              placeholder={copy.tokenPlaceholder}
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Device Token"
              aria-labelledby="pair-token-label"
              autoCapitalize="none"
              autoCorrect={false}
              onFocus={() => setFocusedField('deviceToken')}
              onBlur={() => setFocusedField(null)}
              style={inputStyle('deviceToken')}
            />

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy.saveAndConnect}
              accessibilityState={{ disabled: busy, busy }}
              disabled={busy}
              onPress={() => void handleDirectConnect()}
              {...(Platform.OS === 'web'
                ? ({ dataSet: { orcaHover: 'row' } } as object)
                : undefined)}
              style={({ pressed }) => [styles.secondaryBtn, pressed && pressedStyle]}
            >
              <Text style={styles.secondaryBtnText}>
                {busy ? copy.saving : copy.saveAndConnect}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </ScrollView>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  page: {
    flex: 1,
    backgroundColor: colors.bgBase
  },
  container: {
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
    padding: spacing.xl,
    gap: spacing.lg
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.tile,
    borderWidth: 1,
    borderColor: colors.borderSubtle
  },
  btnHover: {
    backgroundColor: colors.translucentFill
  },
  backBtnText: {
    color: colors.textPrimary,
    fontSize: typography.bodySize
  },
  title: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: '600'
  },
  errorBox: {
    padding: spacing.md,
    borderRadius: radii.control,
    borderWidth: 1,
    borderColor: colors.statusRed
  },
  errorText: {
    color: colors.statusRed,
    fontSize: typography.bodySize
  },
  card: {
    padding: spacing.lg,
    borderRadius: radii.surface,
    backgroundColor: colors.bgPanel,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    gap: spacing.sm
  },
  disclosureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.control
  },
  disclosureText: {
    flex: 1,
    gap: 2
  },
  advancedBody: {
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600'
  },
  hint: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18
  },
  label: {
    color: colors.textSecondary,
    fontSize: 13,
    marginTop: spacing.xs
  },
  input: {
    color: colors.textPrimary,
    backgroundColor: colors.bgBase,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radii.control,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: typography.bodySize
  },
  inputFocused: {
    borderColor: colors.accentBlue
  },
  primaryBtn: {
    marginTop: spacing.xs,
    backgroundColor: colors.accentBlue,
    paddingVertical: spacing.sm,
    borderRadius: radii.control,
    alignItems: 'center'
  },
  primaryBtnText: {
    color: '#ffffff',
    fontWeight: '600',
    fontSize: typography.bodySize
  },
  secondaryBtn: {
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.accentBlue,
    paddingVertical: spacing.sm,
    borderRadius: radii.control,
    alignItems: 'center'
  },
  secondaryBtnText: {
    color: colors.accentBlue,
    fontWeight: '600',
    fontSize: typography.bodySize
  }
}))
