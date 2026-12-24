/** Desktop browser policy. The main process validates every change and owns the persisted list. */
import { useCallback, useId, useState } from 'react'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { createSnapshotStore, type ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { IconChevronDownOutlineRegular, IconGlobeOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { BrowserAccessMode, BrowserPolicy, BrowserPolicySnapshot, BrowserSiteAccess, DesktopBrowserBridge } from '../../types.ts'
import { actions, activity, levels, permissionsEn as copy, summaries } from '../locales/permissions.ts'
import css from './BrowserSettings.module.css'

interface PermissionState {
  snapshot?: BrowserPolicySnapshot
  saving?: boolean
  error?: boolean
}

interface BrowserSettingsInjected {
  hooks: { browserPermissions: ObservableSnapshot<PermissionState> }
  changePermissions(next?: BrowserPolicy): Promise<boolean>
}

/** Keep one source across Settings mounts so closing a modal cannot race a save and the next read. */
export function browserSettingsBridge(permissions: NonNullable<DesktopBrowserBridge['permissions']>): () => BrowserSettingsInjected {
  const store = createSnapshotStore<PermissionState>({})
  let started = false
  const changePermissions = async (next?: BrowserPolicy): Promise<boolean> => {
    const current = store.getSnapshot()
    if (current.saving) return false
    store.set({ ...current, saving: true, error: false })
    try {
      const snapshot = await permissions(next)
      store.set({ snapshot })
      return true
    } catch {
      store.set({ ...current, error: true })
      return false
    }
  }
  return () => {
    if (!started) {
      started = true
      void changePermissions()
    }
    return { hooks: { browserPermissions: store }, changePermissions }
  }
}

function Choice<T extends string>({ label, value, options, onSelect, origin = '' }: {
  label: string
  value: T
  options: Record<T, string>
  onSelect: (id: T, origin: string) => void
  origin?: string
}) {
  return <div className={css.choice}>
    <select aria-label={label} value={value} onChange={(event) => {
      const id = event.currentTarget.value
      if (Object.hasOwn(options, id)) onSelect(id as T, origin)
    }}>
      {(Object.keys(options) as T[]).map(id => <option key={id} value={id}>{options[id]}</option>)}
    </select>
    <IconChevronDownOutlineRegular size={13} />
  </div>
}

function siteOrigin(draft: string): string | undefined {
  const text = draft.trim()
  if (!text || /[\s\\@*?#]/u.test(text)) return
  const local = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\/?$/iu.test(text)
  const full = text.includes('://') ? text : (local ? 'http://' : 'https://') + text
  if (!/^https?:\/\/[^/]+\/?$/iu.test(full)) return
  const url = URL.parse(full)
  if (!url || url.origin.length > 512 || url.username || url.password) return
  if (url.protocol === 'http:' && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return
  return url.origin
}

/** Identify the Browser section in desktop settings. */
export function BrowserIcon({ size }: PropsRuntime<'settings.section.icon'>) {
  return <IconGlobeOutlineRegular size={size} />
}

/** Settings → Browser. A default for all sites is independent of one-off tab approval. */
export function BrowserSettings({ useBrowserPermissions, changePermissions }:
  PropsRuntime<'settings.section'> & InjectFace<BrowserSettingsInjected>) {
  const { snapshot, saving, error } = useBrowserPermissions(value => value)
  const [confirm, setConfirm] = useState(false)
  const [draft, setDraft] = useState('')
  const [rule, setRule] = useState<BrowserSiteAccess>('session')
  const [invalid, setInvalid] = useState('')
  const help = useId()
  const policy = snapshot?.policy
  const save = useCallback((patch: Partial<BrowserPolicy>): void => {
    setConfirm(false)
    if (policy) void changePermissions({ ...policy, ...patch })
  }, [changePermissions, policy])
  const chooseDefault = useCallback((access: BrowserSiteAccess): void => {
    if (access === 'allow') setConfirm(true)
    else save({ access })
  }, [save])
  const chooseMode = useCallback((mode: BrowserAccessMode): void => { save({ mode }) }, [save])
  const chooseSite = useCallback((access: BrowserSiteAccess, origin: string): void => {
    if (policy) save({ sites: policy.sites.map(row => row.origin === origin ? { ...row, access } : row) })
  }, [save, policy])
  const add = async (): Promise<void> => {
    const origin = siteOrigin(draft)
    if (!policy || saving) return
    if (!origin) { setInvalid(copy.example); return }
    if (policy.sites.some(item => item.origin === origin)) { setInvalid(copy.duplicate); return }
    if (policy.sites.length >= 256) { setInvalid(copy.limit); return }
    if (await changePermissions({ ...policy, sites: [...policy.sites, { origin, access: rule }] })) {
      setDraft('')
      setInvalid('')
    }
  }
  return <section className={css.section} aria-label={copy.browser}>
    <header>
      <h2>{copy.browser}</h2>
      <p>{copy.settingsIntro} <kbd>{copy.escape}</kbd> {copy.stopHint}</p>
    </header>
    {error && <div role="alert" className={css.error}>
      {policy ? copy.saveFailure : copy.loadFailure}
      {!policy && <button type="button" onClick={() => { void changePermissions() }}>{copy.retry}</button>}
    </div>}
    {snapshot?.unavailable && <div role="alert" className={css.error}>
      {copy.damaged}
    </div>}
    {policy && <fieldset disabled={saving} className={css.content} aria-label={copy.permissions}>
      <div className={css.row}>
        <div><h3>{copy.siteAccess}</h3><p>{summaries[policy.access]}</p></div>
        <Choice label={copy.defaultAccess} value={policy.access} options={levels} onSelect={chooseDefault} />
      </div>
      {confirm && <div className={css.warning} role="group" aria-label={copy.confirmAccess}>
        <h3>{copy.allowDefault}</h3>
        <p>{copy.defaultWarning}</p>
        <div className={css.buttons}>
          <button type="button" onClick={() => { setConfirm(false) }}>{copy.cancel}</button>
          <button type="button" className={css.primary} onClick={() => { save({ access: 'allow' }) }}>{copy.allow}</button>
        </div>
      </div>}
      <div className={css.row}>
        <div><h3>{copy.routine}</h3><p>{activity[policy.mode]}</p></div>
        <Choice label={copy.routine} value={policy.mode} options={actions} onSelect={chooseMode} />
      </div>
      <div className={css.sites}>
        <h3>{copy.exceptions}</h3>
        <p id={help}>{copy.match}</p>
        <form className={css.add} onSubmit={(event) => { event.preventDefault(); void add() }}>
          <input type="text" aria-label={copy.website} aria-describedby={help} value={draft} maxLength={520}
            autoCapitalize="off" autoComplete="off" spellCheck={false} placeholder={copy.sample}
            onChange={(event) => { setInvalid(''); setDraft(event.currentTarget.value) }} />
          <Choice label={copy.newAccess} options={levels} value={rule} onSelect={setRule} />
          <button className={css.primary} type="submit" disabled={!draft.trim()}>{copy.add}</button>
        </form>
        {invalid && <div className={css.error} role="alert">{invalid}</div>}
        {policy.sites.length > 0 && <ul>
          {policy.sites.map(item => <li key={item.origin}>
            <span className={css.site}><IconGlobeOutlineRegular size={16} /><bdi dir="ltr">{item.origin}</bdi></span>
            <Choice label={copy.accessFor(item.origin)} value={item.access} options={levels}
              origin={item.origin} onSelect={chooseSite} />
            <button type="button" aria-label={copy.removeRule(item.origin)} onClick={() => {
              save({ sites: policy.sites.filter(row => row !== item) })
            }}>{copy.remove}</button>
          </li>)}
        </ul>}
      </div>
      <p className={css.note}>{copy.profile} {copy.restricted}</p>
    </fieldset>}
  </section>
}
