import type { AgentSessionSubscribeEvent } from '../../../../../src/shared/agent-session/agent-session-wire'
import type { StructuredAgentSessionLiveSubscribe } from '../../../../../src/shared/agent-session/view/live-read/structured-agent-session-live-read'
import type { RpcClient } from '../../../transport/rpc/rpc-client-contract'

function isSubscribeEvent(value: unknown): value is AgentSessionSubscribeEvent {
  if (typeof value !== 'object' || value === null || !('type' in value)) {
    return false
  }
  const type = value.type
  return type === 'snapshot' || type === 'batch' || type === 'reset' || type === 'end'
}

export function subscribeTranscriptAfterHold(
  client: RpcClient,
  held: Promise<unknown>,
  isEnded: () => boolean
): StructuredAgentSessionLiveSubscribe {
  let holdSettled = false
  const settled = held
    .finally(() => {
      holdSettled = true
    })
    .catch(() => undefined)

  return async (params, onEvent, onError) => {
    if (isEnded()) {
      return { unsubscribe: () => {} }
    }
    let receivedEvent = false
    let retried = false
    let closed = false
    let close: (() => void) | undefined

    const subscribe = (isRetry: boolean): void => {
      const unsubscribe = client.subscribe('agentSession.subscribe', params, (raw) => {
        if (closed || isEnded() || isRetry !== retried) {
          return
        }
        if (typeof raw === 'object' && raw !== null && 'type' in raw && raw.type === 'error') {
          // Older hosts may reject a subscribe that beats the hold, even though modern hosts accept it.
          if (!holdSettled && !receivedEvent && !retried) {
            retried = true
            close?.()
            close = undefined
            void settled
              .then(() => {
                if (!closed && !isEnded()) {
                  subscribe(true)
                }
              })
              .catch(onError)
            return
          }
          onError('error' in raw && raw.error !== undefined ? raw.error : raw)
          return
        }
        if (isSubscribeEvent(raw)) {
          receivedEvent = true
          onEvent(raw)
        }
      })
      // A transport can report an error before returning its unsubscribe handle.
      if (closed || isRetry !== retried) {
        unsubscribe()
      } else {
        close = unsubscribe
      }
    }

    subscribe(false)
    return {
      unsubscribe: () => {
        closed = true
        close?.()
        close = undefined
      }
    }
  }
}
