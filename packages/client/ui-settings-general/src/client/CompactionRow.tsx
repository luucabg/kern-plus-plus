/** Desktop context preference. The host owns the accepted value across presets. */
import { useCallback, useId, useState } from 'react'
import { IconChevronDownOutlineRegular, IconLoadingOutlineRegular, Menu } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import css from './DesktopChannelRow.module.css'

export interface CompactionPreference {
  compactionMode: 'adaptive' | 'standard'
}

export interface CompactionRowInjected {
  hooks: { preference: ObservableSnapshot<ConfigFormSnapshot<CompactionPreference>> }
  select(mode: CompactionPreference['compactionMode']): Promise<boolean>
}

const modes = [
  { id: 'adaptive', label: 'Adaptive' },
  { id: 'standard', label: 'Standard' },
]

/** Show the saved mode and keep manual compaction discoverable in either mode. */
export function CompactionRow({ usePreference, select }:
  PropsRuntime<'settings.general.item'> & InjectFace<CompactionRowInjected>) {
  const { status, writable, value } = usePreference(snapshot => snapshot)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const detail = useId()
  const mode = value?.compactionMode
  const close = useCallback(() => { setOpen(false) }, [])
  const choose = useCallback((next: string): void => {
    setOpen(false)
    if (saving || !writable || mode === next || (next !== 'adaptive' && next !== 'standard')) return
    setSaving(true)
    setFailed(false)
    void select(next).then((accepted) => { setFailed(!accepted) }, () => { setFailed(true) })
      .finally(() => { setSaving(false) })
  }, [mode, saving, select, writable])
  if (status !== 'ready' || mode === undefined) return null
  return <div className={css.row}>
    <div className={css.rowText}>
      <div className={css.title}>Context compaction</div>
      <div className={css.description} id={detail}>
        {mode === 'adaptive'
          ? 'Keeps recent work intact and summarizes older steps as the model fills its context.'
          : 'Uses the standard summary with excerpts from recent messages.'}
        {' '}Type <code>/compact</code> in an idle chat to compact it now.
      </div>
      {failed && <div role="alert">Couldn’t save the compaction mode. Try again.</div>}
    </div>
    <Menu open={open} onClose={close} portal align="end"
      items={modes} selectedId={mode} onSelect={choose}
      anchor={<button type="button" className={css.selector} disabled={!writable || saving}
        aria-busy={saving} aria-label={`Context compaction, ${mode}`} aria-describedby={detail}
        aria-haspopup="menu" aria-expanded={open} onClick={() => { setOpen(!open) }}>
        {mode === 'adaptive' ? 'Adaptive' : 'Standard'}
        {saving ? <IconLoadingOutlineRegular className={css.spinner} /> : <IconChevronDownOutlineRegular className={css.chevron} />}
      </button>} />
  </div>
}
