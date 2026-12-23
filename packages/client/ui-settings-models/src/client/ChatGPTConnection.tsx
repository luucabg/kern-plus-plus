/** The host owns the grant and the callback. Only a public connection state is polled. */
import { useEffect, useState, type ReactNode } from 'react'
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
      setState(result)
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
    const action = state === 'pending' ? 'cancel' : state === 'connected' ? 'disconnect' : 'start'
    const result = await run(action, action === 'start' && !configured && !occupied
      ? () => changeProfile(true) : undefined).catch(() => 'failed')
    if (action === 'disconnect' && result === 'idle') {
      setConflict(!await changeProfile(false).catch(() => false))
    }
    if (result.startsWith('https://auth.openai.com/')) {
      window.open(result, '_blank', 'noopener,noreferrer')
      setState('pending')
    } else setState(result)
  }
  const connected = state === 'connected'
  const message = conflict ? 'Settings changed. Review your providers and try again.'
    : polling ? 'Finish in your browser. You can close Settings.'
    : state === 'failed' ? 'Could not connect. Try signing in again.'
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
