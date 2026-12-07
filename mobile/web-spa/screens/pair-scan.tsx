// Standalone browser pairing screen replacing expo-camera QR scanner.
import { useState } from 'react'
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import { useRouter } from 'expo-router'
import { extractPairingCodeFromUrl } from '../../src/pairing/pairing'
import { savePairedHost } from '../../src/host-catalog/host-store'
import { spacing, radii, typography, pressedStyle } from '../../src/theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../src/theme/themed-styles'

function defaultSameOriginWsUrl(): string {
  if (typeof window === 'undefined') return 'ws://127.0.0.1:6768'
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}/ws`
}

export default function PairScanStandaloneWebScreen() {
  const router = useRouter()
  const styles = useThemedStyles(stylesSheet)

  const [pairingInput, setPairingInput] = useState('')
  const [hostName, setHostName] = useState('Orca Local / Mock')
  const [wsUrl, setWsUrl] = useState(defaultSameOriginWsUrl)
  const [publicKeyB64, setPublicKeyB64] = useState('')
  const [deviceToken, setDeviceToken] = useState('mock-device-token')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const handlePairingCode = () => {
    setError(null)
    const trimmed = pairingInput.trim()
    if (!trimmed) {
      setError('请输入配对码或 orca://pair 链接')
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
      setError('请填写 WebSocket 地址、Server Public Key (Base64) 和 Device Token')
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

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.container}>
      <View style={styles.headerRow}>
        <Pressable onPress={() => router.back()} style={({ pressed }) => [styles.backBtn, pressed && pressedStyle]}>
          <Text style={styles.backBtnText}>← 返回</Text>
        </Pressable>
        <Text style={styles.title}>连接 Orca 主机（Web）</Text>
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>方式 1：粘贴配对码 / 配对链接</Text>
        <Text style={styles.hint}>在 Orca Desktop → Settings → Mobile 中复制配对链接或配对码。</Text>
        <TextInput
          value={pairingInput}
          onChangeText={setPairingInput}
          placeholder="orca://pair?code=... 或直接粘贴配对码"
          placeholderTextColor="#777"
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitEditing={handlePairingCode}
          style={styles.input}
        />
        <Pressable onPress={handlePairingCode} style={({ pressed }) => [styles.primaryBtn, pressed && pressedStyle]}>
          <Text style={styles.primaryBtnText}>使用配对码连接</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>方式 2：直连 WebSocket / Mock Server（调试测试用）</Text>
        <Text style={styles.hint}>
          同源反代默认地址为 `/ws`（自动按 http/https 切换 ws/wss），也可填局域网 `ws://127.0.0.1:6768`。
        </Text>

        <Text style={styles.label}>主机名称</Text>
        <TextInput value={hostName} onChangeText={setHostName} style={styles.input} />

        <Text style={styles.label}>WebSocket 地址</Text>
        <TextInput
          value={wsUrl}
          onChangeText={setWsUrl}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />

        <Text style={styles.label}>Server Public Key (Base64)</Text>
        <TextInput
          value={publicKeyB64}
          onChangeText={setPublicKeyB64}
          placeholder="启动 mock-server 后终端打印的 serverPublicKeyB64"
          placeholderTextColor="#777"
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />

        <Text style={styles.label}>Device Token</Text>
        <TextInput
          value={deviceToken}
          onChangeText={setDeviceToken}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />

        <Pressable
          disabled={busy}
          onPress={() => void handleDirectConnect()}
          style={({ pressed }) => [styles.secondaryBtn, pressed && pressedStyle]}
        >
          <Text style={styles.secondaryBtnText}>{busy ? '正在保存…' : '保存并直连主机'}</Text>
        </Pressable>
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
    padding: spacing.lg,
    gap: spacing.lg
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md
  },
  backBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.tile,
    borderWidth: 1,
    borderColor: colors.borderSubtle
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
