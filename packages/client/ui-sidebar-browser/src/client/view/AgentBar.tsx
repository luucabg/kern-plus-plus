/** Trusted browser chrome for explicit, short-lived sharing with the foreground conversation. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { BrowserAccessMode, DesktopBrowserAgentState, DesktopBrowserControl } from '../../types.ts'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import css from './Browser.module.css'

interface AgentBarProps {
  useRoute: (id: string) => ModelDirectoryState | undefined
  state: DesktopBrowserAgentState
  url: string | undefined
  session: string
  ready: boolean
  visible: boolean
  children: ReactNode
  decide: (decision: DesktopBrowserControl) => Promise<boolean>
}

const modes = {
  observe: { label: 'Observe only', detail: 'Read visible text and scroll. Clicks, typing and screenshots are blocked.' },
  review: { label: 'Ask first', detail: 'Read and scroll freely. Review each click, text entry and screenshot.' },
  navigate: { label: 'Read links', detail: 'Read, scroll and open eligible documentation and article links on this site. Review other clicks, typing and screenshots.' },
} satisfies Record<BrowserAccessMode, { label: string; detail: string }>
const labels: Record<string, string> = {
  navigate: 'Opened document',
  inspect: 'Page inspected', scroll: 'Scrolled', capture: 'Screenshot shared', fill: 'Text entered', click: 'Clicked',
}
const activeLabels: Record<string, string> = {
  navigate: 'Opening document', observe: 'Checking result',
  inspect: 'Reading page', scroll: 'Scrolling', capture: 'Checking page', fill: 'Checking field', click: 'Checking control',
}

export function AgentBar({ state, url, session, ready, visible, children, decide, useRoute }: AgentBarProps): ReactNode {
  const directory = useRoute(session)
  const model = directory?.current
  const route = model ? JSON.stringify([model.provider, model.model]) : undefined
  const group = directory?.groups.find(item => item.id === model?.provider)
  const modelName = group?.models.find(item => item.id === model?.model)?.name ?? model?.model
  const available = !!route && directory?.routable === true && !directory.pending
  const groupId = useId()
  const [mode, setMode] = useState<BrowserAccessMode>('review')
  const [confirm, setConfirm] = useState<string>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const shared = state.phase !== 'off'
  const origin = url && URL.parse(url)?.origin
  const stop = (): void => { void decide({ kind: 'stop' }).catch(() => undefined) }
  const latest = useRef(stop)
  latest.current = stop
  useEffect(() => {
    setConfirm(undefined)
    setError(undefined)
  }, [url, visible, session, route])
  useEffect(() => {
    if (!shared) return
    const hide = (): void => { if (document.hidden || !visible) latest.current() }
    const key = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        latest.current()
      }
    }
    hide()
    document.addEventListener('visibilitychange', hide)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      document.removeEventListener('keydown', key, true)
      latest.current()
    }
  }, [shared, visible, session, route])

  const send = async (choice: DesktopBrowserControl): Promise<void> => {
    setBusy(true)
    setError(undefined)
    const accepted = await decide(choice).catch(() => false)
    setBusy(false)
    setConfirm(undefined)
    if (!accepted) setError(choice.kind === 'share' ? 'Sharing unavailable. Use HTTPS or a local app outside sign-in and payment pages.'
      : 'This request has expired.')
  }
  const review = state.review
  const level = modes[state.mode ?? 'review'].label
  const note = state.phase === 'review' ? 'Waiting for you' : state.phase === 'active' ? activeLabels[state.note ?? '']
    : state.motion ? labels[state.motion.action] : shared ? 'Tab shared' : state.note
  return (
    <div className={css.agentBar} data-shared={shared}>
      <div className={css.sharingRow}>
        {children}
        <span className={css.shareNote} role="status" title={shared ? level + ' · ' + state.origin : state.note}>
          {shared && <span className={css.level}>{level}</span>}{note}
        </span>
        {shared
          ? <button className={css.stopButton} type="button" title="Stop sharing (Esc)" onClick={stop}>
              <span aria-hidden="true" /> Stop sharing
            </button>
          : <button className={css.shareButton} type="button" disabled={!ready || !origin || !available || busy} title={available ? 'Share this tab with the current model' : 'Select an available model to share a tab'}
              aria-expanded={!!confirm} onClick={() => { setError(undefined); setMode('review'); setConfirm(confirm ? undefined : origin) }}>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M2.5 2.5 14 7l-4.9 2-2 4.9z" stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round" />
              </svg>
              Share with agent
            </button>}
      </div>
      {error && <p className={css.shareError} role="alert">{error}</p>}
      {confirm && confirm === origin && route && !shared && (
        <div className={css.consent} role="group" aria-label="Share tab" onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setConfirm(undefined) }
        }}>
          <strong>Share <bdi>{confirm}</bdi> for 15 minutes?</strong>
          <p><bdi>{modelName}</bdi> will receive what it reads in this tab. Results stay in this conversation.</p>
          <fieldset className={css.permissions} aria-label="Browser access" aria-describedby={groupId} disabled={busy}>
            {(Object.keys(modes) as BrowserAccessMode[]).map(value => (
              <label key={value}>
                <input type="radio" name={groupId} checked={mode === value} onChange={() => { setMode(value) }} />
                {modes[value].label}
              </label>
            ))}
          </fieldset>
          <p id={groupId}>{modes[mode].detail}</p>
          <div className={css.decisions}>
            <span className={css.escape}>Esc to stop</span>
            <button type="button" onClick={() => { setConfirm(undefined) }}>Cancel</button>
            <button type="button" disabled={busy || !ready || !visible || !available} onClick={() => {
              void send({ kind: 'share', origin: confirm, session, route, mode })
            }}>Share this tab</button>
          </div>
        </div>
      )}
      {review && (
        <div className={css.consent} data-position={review.box && review.box.y < .5 ? 'below' : 'above'} role="group" aria-label="Review browser action" key={review.id}>
          <strong><bdi>{state.origin}</bdi></strong>
          <p role="alert"><bdi>{review.detail}</bdi></p>
          <div className={css.decisions}>
            <button type="button" disabled={busy} onClick={() => { void send({ kind: 'resolve', requestId: review.id, allow: false }) }}>Decline</button>
            <button type="button" disabled={busy || !visible} onClick={() => { void send({ kind: 'resolve', requestId: review.id, allow: true }) }}>Allow once</button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Composited outside the guest. Motion follows completed actions and never delays their dispatch. */
export function AgentOverlay({ state }: { state: DesktopBrowserAgentState }): ReactNode {
  const box = state.review?.box ?? state.motion?.box
  const last = useRef(box)
  useEffect(() => { if (box) last.current = box }, [box])
  const current = box ?? last.current ?? { x: .5, y: .5 }
  const id = state.review?.id ?? state.motion?.id
  return (
    <div className={css.agentOverlay} data-active={state.phase === 'active'} aria-hidden="true">
      {box && (
        <div key={id} className={css.agentTarget} data-review={!!state.review}
          style={{ left: (box.x - box.w / 2) * 100 + '%', top: (box.y - box.h / 2) * 100 + '%',
            width: box.w * 100 + '%', height: box.h * 100 + '%' }} />
      )}
      {state.motion?.direction && <span key={id} className={css.scrollCue} data-direction={state.motion.direction} />}
      <div className={css.pointer} data-visible={!!box}
        style={{ transform: 'translateX(' + current.x * 100 + '%)' }}>
        <div className={css.pointerY} style={{ transform: 'translateY(' + current.y * 100 + '%)' }}>
          {box && (state.motion?.action === 'click' || state.motion?.action === 'navigate') && <i key={id} />}
          <svg width="23" height="26" viewBox="0 0 24 27" fill="none">
            <path d="M2.2 2.3a1 1 0 0 1 1.5-1.1L22 12a1.15 1.15 0 0 1-.3 2.1l-9.2 1.7L8 24a1 1 0 0 1-1.9-.3Z"
              fill="#7150df" stroke="#fff" strokeWidth="1.65" strokeLinejoin="round" />
          </svg>
        </div>
      </div>
    </div>
  )
}
