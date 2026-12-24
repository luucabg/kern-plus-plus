/** Trusted browser chrome for site-scoped sharing with the foreground conversation. */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { BrowserAccessMode, DesktopBrowserAgentState, DesktopBrowserControl } from '../../types.ts'
import type { ModelDirectoryState } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import { actions, activeLabels, activity, labels, permissionsEn as copy } from '../locales/permissions.ts'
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

/** Render sharing controls in the trusted tab chrome, separate from the page. */
export function AgentBar({ state, url, session, ready, visible, children, decide, useRoute }: AgentBarProps): ReactNode {
  const directory = useRoute(session)
  const model = directory?.current
  const route = model ? JSON.stringify([model.provider, model.model]) : undefined
  const group = directory?.groups.find(item => item.id === model?.provider)
  const modelName = group?.models.find(item => item.id === model?.model)?.name ?? model?.model
  const available = !!route && directory?.routable === true && !directory.pending
  const groupId = useId()
  const [selection, setMode] = useState<BrowserAccessMode>()
  const mode = selection ?? state.mode ?? 'navigate'
  const [confirm, setConfirm] = useState<string>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const shared = state.phase !== 'off'
  const origin = url && URL.parse(url)?.origin
  const blocked = state.access === 'block' && state.origin === origin
  const requested = state.requestId && state.origin === origin ? state.requestId : undefined
  const prompt = !blocked && !shared && origin && (requested || confirm === origin)
  const latest = useRef(decide)
  latest.current = decide
  const stop = (): void => { void latest.current({ kind: 'stop' }).catch(() => undefined) }
  const cancel = (): void => {
    setConfirm(undefined)
    if (requested) stop()
  }
  useEffect(() => {
    setConfirm(undefined)
    setError(undefined)
    setMode(undefined)
  }, [url, visible, session, route, requested, state.access, state.mode])

  // An in-flight page load does not end a share. Main separately checks every navigation and redirect.
  useLayoutEffect(() => {
    if (!visible || !route || !available) return
    const hide = (): void => { void latest.current({ kind: 'hide' }).catch(() => undefined) }
    const changed = (): void => { if (document.hidden) hide() }
    document.addEventListener('visibilitychange', changed)
    return () => { document.removeEventListener('visibilitychange', changed); hide() }
  }, [visible, session, route, available])
  useEffect(() => {
    if (!visible || !ready || !origin || !route || !available) return
    const present = (): void => {
      if (!document.hidden) void latest.current({ kind: 'present', origin, session, route }).catch(() => undefined)
    }
    present()
    document.addEventListener('visibilitychange', present)
    return () => { document.removeEventListener('visibilitychange', present) }
  }, [visible, ready, origin, session, route, available, url])
  useEffect(() => {
    if (!shared && !requested) return
    const key = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        stop()
      }
    }
    document.addEventListener('keydown', key, true)
    return () => { document.removeEventListener('keydown', key, true) }
  }, [shared, requested])

  const send = async (choice: DesktopBrowserControl): Promise<void> => {
    setBusy(true)
    setError(undefined)
    const accepted = await decide(choice).catch(() => false)
    setBusy(false)
    setConfirm(undefined)
    if (!accepted) setError(choice.kind === 'share' ? copy.unavailable
      : copy.expired)
  }
  const review = state.review
  const level = actions[state.mode ?? 'review']
  const idle = blocked ? copy.blocked : state.paused ? copy.paused
    : requested ? copy.waiting : state.access === 'allow' ? copy.automatic : state.note
  const note = state.phase === 'review' ? copy.waiting : state.phase === 'active' ? activeLabels[state.note ?? '']
    : state.motion ? labels[state.motion.action] : shared ? copy.shared : idle
  return (
    <div className={css.agentBar} data-shared={shared}>
      <div className={css.sharingRow}>
        {children}
        <span className={css.shareNote} role="status" title={shared ? level + ' · ' + (state.origin ?? '') : idle}>
          {shared && <span className={css.level}>{level}</span>}{note}
        </span>
        {shared
          ? <button className={css.stopButton} type="button" title={copy.stopTitle} onClick={stop}>
            <span aria-hidden="true" /> {copy.stop}
          </button>
          : <button className={css.shareButton} type="button" disabled={!ready || !origin || !available || busy || blocked}
            title={blocked ? copy.blockedTitle : available ? copy.shareTitle : copy.unavailableTitle}
            aria-expanded={!!prompt} onClick={() => {
              if (prompt) { cancel(); return }
              setError(undefined); setMode(undefined); setConfirm(origin)
            }}>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M2.5 2.5 14 7l-4.9 2-2 4.9z" stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round" />
            </svg>
            {copy.shareWithAgent}
          </button>}
      </div>
      {error && <p className={css.shareError} role="alert">{error}</p>}
      {prompt && origin && route && visible && (
        <div className={css.consent} role="group" aria-label={copy.shareTab} onKeyDown={(event) => {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel() }
        }}>
          <strong>{requested ? copy.request : copy.share} <bdi>{origin}</bdi>?</strong>
          <p><bdi>{modelName}</bdi> {copy.readTab}{' '}
            {state.access === 'session' ? copy.chatAccess : copy.endSharing}</p>
          <fieldset className={css.permissions} aria-label={copy.browserAccess} aria-describedby={groupId} disabled={busy}>
            {(Object.keys(actions) as BrowserAccessMode[]).map(value => (
              <label key={value}>
                <input type="radio" name={groupId} checked={mode === value} onChange={() => { setMode(value) }} />
                {actions[value]}
              </label>
            ))}
          </fieldset>
          <p id={groupId}>{activity[mode]}</p>
          <div className={css.decisions}>
            <span className={css.escape}>{copy.stopShortcut}</span>
            <button type="button" onClick={cancel}>{copy.cancel}</button>
            <button type="button" disabled={busy || !ready || !available} onClick={() => {
              void send({ kind: 'share', origin, session, route, mode, ...requested ? { requestId: requested } : {} })
            }}>{copy.shareThis}</button>
          </div>
        </div>
      )}
      {review && (
        <div className={css.consent} data-position={review.box && review.box.y < .5 ? 'below' : 'above'} role="group" aria-label={copy.review} key={review.id}>
          <strong><bdi>{state.origin}</bdi></strong>
          <p role="alert"><bdi>{review.detail}</bdi></p>
          <div className={css.decisions}>
            <button type="button" disabled={busy} onClick={() => { void send({ kind: 'resolve', requestId: review.id, allow: false }) }}>{copy.decline}</button>
            <button type="button" disabled={busy || !visible} onClick={() => { void send({ kind: 'resolve', requestId: review.id, allow: true }) }}>
              {copy.allowOnce}
            </button>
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
          style={{ left: String((box.x - box.w / 2) * 100) + '%', top: String((box.y - box.h / 2) * 100) + '%',
            width: String(box.w * 100) + '%', height: String(box.h * 100) + '%' }} />
      )}
      {state.motion?.direction && <span key={id} className={css.scrollCue} data-direction={state.motion.direction} />}
      <div className={css.pointer} data-visible={!!box}
        style={{ transform: 'translateX(' + String(current.x * 100) + '%)' }}>
        <div className={css.pointerY} style={{ transform: 'translateY(' + String(current.y * 100) + '%)' }}>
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
