/** Human-only navigation. Completions stay in the application until the user chooses one. */
import { useCallback, useId, useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'
import {
  IconChevronDownOutlineRegular, IconClockOutlineRegular, IconLinkOutlineRegular, IconSearchOutlineRegular, Menu,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SearchEngine } from '../browser/addressBar.ts'
import css from './Browser.module.css'

const preference = 'kern.browser.searchEngine'
const engines = [{ id: 'Google', label: 'Google' }, { id: 'DuckDuckGo', label: 'DuckDuckGo' }]

function preferredEngine(): SearchEngine {
  try { return localStorage.getItem(preference) === 'DuckDuckGo' ? 'DuckDuckGo' : 'Google' }
  catch { return 'Google' }
}

interface AddressBarProps extends PropsLocale<'sidebarBrowser'> {
  input: RefObject<HTMLInputElement | null>
  url: string | undefined
  revision: number
  shortcut: string | undefined
  unknown: boolean
  visible: boolean
  navigate: (value: string, engine?: SearchEngine) => void
  suggest: (query: string) => readonly string[]
}

/** Keep the address editable through page events until a new navigation replaces it. */
export function AddressBar({ input, url, revision, shortcut, unknown, visible, navigate, suggest, t }: AddressBarProps) {
  const [edit, setEdit] = useState<{ revision: number; value: string }>()
  const draft = edit?.revision === revision ? edit.value : url ?? ''
  const [engine, setEngine] = useState<SearchEngine>(() => shortcut ? preferredEngine() : 'DuckDuckGo')
  const [menu, setMenu] = useState(false)
  const [matches, setMatches] = useState<readonly string[]>([])
  const [active, setActive] = useState(-1)
  const listId = useId()
  const expanded = visible && edit?.revision === revision && matches.length > 0
  const dismiss = (): void => { setMatches([]); setActive(-1) }
  useLayoutEffect(() => {
    if (visible && shortcut) setEngine(preferredEngine())
    if (!visible) { setMenu(false); dismiss() }
  }, [visible, shortcut])
  const closeMenu = useCallback(() => { setMenu(false) }, [])
  const choose = useCallback((id: string): void => {
    if (id !== 'Google' && id !== 'DuckDuckGo') return
    setEngine(id)
    try { localStorage.setItem(preference, id) } catch { /* The tab still works without persistent storage. */ }
    setMenu(false)
    input.current?.focus()
  }, [input])
  const visit = (target: string): void => { dismiss(); navigate(target) }

  return <form className={css.addressBox} onSubmit={(event) => {
    event.preventDefault()
    const target = expanded ? matches[active] : undefined
    if (target) visit(target)
    else { dismiss(); navigate(draft, engine) }
  }}>
    {shortcut && <div className={css.engine}>
      <Menu open={menu} onClose={closeMenu} portal items={engines} selectedId={engine} onSelect={choose}
        anchor={<button type="button" className={css.tool} aria-label={'Search engine, ' + engine}
          title={'Search engine · ' + engine} aria-haspopup="menu" aria-expanded={menu}
          onClick={() => { setMenu(!menu) }}>
          <IconSearchOutlineRegular size={15} /><IconChevronDownOutlineRegular size={10} />
        </button>} />
    </div>}
    <input
      ref={input}
      autoComplete="off"
      aria-keyshortcuts={shortcut}
      role={shortcut ? 'combobox' : undefined}
      aria-autocomplete={shortcut ? 'list' : undefined}
      aria-controls={expanded ? listId : undefined}
      aria-expanded={shortcut ? expanded : undefined}
      aria-activedescendant={expanded && active >= 0 ? listId + '-' + String(active) : undefined}
      className={[css.address, unknown ? css.addressUnknown : ''].join(' ')}
      value={draft}
      aria-label={t('address.placeholder')}
      placeholder={shortcut ? 'Search ' + engine + ' or enter an address' : t('address.placeholder')}
      spellCheck={false}
      onChange={(event) => {
        const value = event.currentTarget.value
        setEdit({ revision, value })
        setActive(-1)
        if (shortcut) setMatches(suggest(value))
      }}
      onBlur={dismiss}
      onKeyDown={(event) => {
        if (!expanded || event.nativeEvent.isComposing) return
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss() }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          // The unselected position means Enter submits the original draft.
          const next = active + (event.key === 'ArrowDown' ? 1 : -1)
          setActive(next < -1 ? matches.length - 1 : next >= matches.length ? -1 : next)
        }
      }}
    />
    {unknown && <span className={css.addressChanged}>{t('address.changed')}</span>}
    <button type="submit" className={[css.tool, css.addressGo].join(' ')} aria-label={t('go')} title={t('go')}>
      <IconLinkOutlineRegular />
    </button>
    {/* Keep focus on the combobox. The dock recognizes a tabindex target before it focuses the pane. */}
    {expanded && <ul className={css.suggestions} id={listId} role="listbox" aria-label="Recent pages">
      {matches.map((target, index) => <li key={target} id={listId + '-' + String(index)} role="option" tabIndex={-1}
        aria-selected={active === index} onMouseDown={(event) => { event.preventDefault() }} onClick={() => { visit(target) }}>
        <IconClockOutlineRegular size={14} /><span dir="ltr">{target}</span>
      </li>)}
    </ul>}
  </form>
}
