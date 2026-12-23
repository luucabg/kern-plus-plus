/** The host owns the grant and the callback. Only a public connection state is polled. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ModelsOperations } from './operations.ts'
import styles from './ModelsSection.module.css'

export function ChatGPTConnection({ run, configured, occupied, changeProfile }: {
  run: NonNullable<ModelsOperations['chatGPT']>
  configured: boolean
  occupied: boolean
  changeProfile: (enabled: boolean) => Promise<boolean>
}): ReactNode {
  const [state, setState] = useState('unavailable')
  const [busy, setBusy] = useState(false)
  const [conflict, setConflict] = useState(false)
  const pending = useRef(false)
  const latest = useRef({ configured, occupied, changeProfile })
  latest.current = { configured, occupied, changeProfile }
  const polling = state === 'pending'
  useEffect(() => {
    let disposed = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async (): Promise<void> => {
      const result = await run('status').catch(() => 'failed')
      if (disposed) return
      if (result === 'pending') {
        pending.current = true
        setState('pending')
        timer = setTimeout(() => { void poll() }, 900)
        return
      }
      if (pending.current && result === 'connected' && !latest.current.configured && !latest.current.occupied) {
        pending.current = false
        setConflict(!await latest.current.changeProfile(true).catch(() => false))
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
      setConflict(!await changeProfile(true).catch(() => false))
      return
    }
    pending.current = state !== 'pending' && state !== 'connected'
    const action = state === 'pending' ? 'cancel' : state === 'connected' ? 'disconnect' : 'start'
    const result = await run(action).catch(() => 'failed')
    if (action === 'disconnect' && result === 'idle') {
      setConflict(!await latest.current.changeProfile(false).catch(() => false))
    }
    if (result.startsWith('https://auth.openai.com/')) {
      window.open(result, '_blank', 'noopener,noreferrer')
      setState('pending')
    } else setState(result)
  }
  const connected = state === 'connected'
  const message = conflict ? 'Settings changed. Review your providers and try again.'
    : polling ? 'Finish signing in through your default browser.'
    : state === 'failed' ? 'Sign-in failed. Close the other sign-in window and try again.'
    : connected ? configured ? 'Your ChatGPT plan and credits apply.' : 'Signed in. Enable your plan to use its models.'
    : 'Use your plan or credits. Sign in through your browser.'
  return (
    <div className={styles['chatgpt']}>
      <div className={styles['planCopy']}>
        <div className={styles['planLabel']}>
          <strong>ChatGPT</strong>
          {connected && configured && (
            <span className={styles['accountStatus']}>
              <span className={`${styles['credentialDot']} ${styles['credentialDotConfigured']}`} aria-hidden="true" />
              Connected
            </span>
          )}
        </div>
        <span aria-live="polite" className={styles['planStatus']}>{message}</span>
      </div>
      <button type="button" className={styles['planAction']} data-primary={!polling && !(connected && configured)}
        disabled={busy} onClick={() => {
          setBusy(true)
          void activate().finally(() => { setBusy(false) })
        }}>
        {polling ? 'Cancel sign-in' : connected
          ? configured ? 'Disconnect ChatGPT' : 'Use ChatGPT' : 'Continue with ChatGPT'}
      </button>
    </div>
  )
}
