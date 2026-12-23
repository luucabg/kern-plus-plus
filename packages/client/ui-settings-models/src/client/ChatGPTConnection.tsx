/** The host owns the grant and the callback. Only a public connection state is polled. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ModelsOperations } from './operations.ts'
import styles from './ModelsSection.module.css'

export function ChatGPTConnection({ run, configured, occupied, enable }: {
  run: NonNullable<ModelsOperations['chatGPT']>
  configured: boolean
  occupied: boolean
  enable: () => Promise<boolean>
}): ReactNode {
  const [state, setState] = useState('unavailable')
  const [busy, setBusy] = useState(false)
  const [conflict, setConflict] = useState(false)
  const pending = useRef(false)
  const latest = useRef({ configured, enable })
  latest.current = { configured, enable }
  const polling = state === 'pending'
  useEffect(() => {
    let disposed = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async (): Promise<void> => {
      const result = await run('status').catch(() => 'failed')
      if (disposed) return
      if (result === 'pending') {
        setState('pending')
        timer = setTimeout(() => { void poll() }, 900)
        return
      }
      if (pending.current && result === 'connected' && !latest.current.configured) {
        pending.current = false
        setConflict(!await latest.current.enable().catch(() => false))
      }
      pending.current = false
      if (!disposed) setState(result)
    }
    void poll()
    return () => { disposed = true; clearTimeout(timer) }
  }, [run, polling])

  if (state === 'unavailable') return null
  if (occupied) return <p className={styles['advancedHint']}>OpenAI is already configured. Remove its existing profile before connecting a ChatGPT plan.</p>
  const activate = async (): Promise<void> => {
    if (busy) return
    setConflict(false)
    if (state === 'connected' && !configured) {
      setConflict(!await enable().catch(() => false))
      return
    }
    pending.current = state !== 'pending' && state !== 'connected'
    const action = state === 'pending' ? 'cancel' : state === 'connected' ? 'disconnect' : 'start'
    const result = await run(action).catch(() => 'failed')
    if (result.startsWith('https://auth.openai.com/')) {
      window.open(result, '_blank', 'noopener,noreferrer')
      setState('pending')
    } else setState(result)
  }
  return <div className={styles['chatgpt']}>
    <div className={styles['chatgptActions']}>
      <strong>ChatGPT</strong>
      <button type="button" className={styles['secondaryButton']} disabled={busy} onClick={() => {
        setBusy(true)
        void activate().finally(() => { setBusy(false) })
      }}>
        {state === 'pending' ? 'Cancel sign-in' : state === 'connected'
          ? configured ? 'Disconnect ChatGPT' : 'Use ChatGPT' : 'Continue with ChatGPT'}
      </button>
    </div>
    <span role="status" className={styles['advancedHint']}>
      {conflict ? 'Settings changed. Review your providers and try again.'
        : state === 'pending' ? 'Finish signing in through your default browser.'
        : state === 'failed' ? 'ChatGPT could not connect. Close any other sign-in window and retry.'
        : state === 'connected' ? 'ChatGPT connected. Your plan and credits apply.'
        : 'Use an eligible ChatGPT plan or credits. Opens your default browser.'}
    </span>
  </div>
}
