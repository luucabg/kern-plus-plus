/** Direct access to the active project's registered tools, using the same controller as the side panel. */
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { ShortcutKeys, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { GuideInjected } from '../tabs/guide/GuideBody.tsx'
import css from './WorkspaceTools.module.css'

interface Injected {
  hooks: Pick<GuideInjected['hooks'], 'guideEntries' | 'shortcuts'>
  open: (kind: string) => void
}

type ToolsProps = InjectFace<Injected>
const tools = [
  { kind: 'files', label: 'Files', path: 'M3 5.5A1.5 1.5 0 0 1 4.5 4H9l2.5 3h8A1.5 1.5 0 0 1 21 8.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5zM3 10h18' },
  { kind: 'terminal', label: 'Terminal', path: 'M4.5 4h15A1.5 1.5 0 0 1 21 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-13A1.5 1.5 0 0 1 4.5 4M7 9l3 3-3 3m6 0h4' },
  { kind: 'browser', label: 'Browser', path: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18m-9-9c-5.3 4.5-5.3 13.5 0 18 5.3-4.5 5.3-13.5 0-18Z' },
] as const

function Tools({ useGuideEntries, useShortcuts, open, compact }: ToolsProps & { compact: boolean }) {
  const entries = useGuideEntries(items => items)
  const shortcuts = useShortcuts(items => items)
  if (!tools.some(tool => entries.some(entry => entry.kind === tool.kind))) return null
  return <div role="group" aria-label="Workspace tools" className={compact ? css.compact : css.launcher}>
    {tools.map(tool => {
      const entry = entries.find(item => item.kind === tool.kind)
      if (!entry) return null
      const shortcut = shortcuts.find(item => item.id === (entry.commandId ?? (entry.kind === 'terminal' ? 'terminal.new' : undefined)))
      return <Tooltip key={tool.kind} label={entry.title()} shortcutKeys={shortcut?.keys} side="bottom" delayMs={450}>
        <button type="button" aria-label={tool.label} aria-keyshortcuts={shortcut?.aria} onClick={() => { open(entry.kind) }}>
          <svg width="17" height="17" aria-hidden="true" viewBox="0 0 24 24" fill="none">
            <path d={tool.path} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {!compact && <>{tool.label}{!!shortcut?.keys.length && <span className={css.keys} aria-hidden="true">
            <ShortcutKeys keys={shortcut.keys} />
          </span>}</>}
        </button>
      </Tooltip>
    })}
  </div>
}

/** Hero actions appear only when a workspace is selected. */
export function WorkspaceTools(props: PropsRuntime<'conversation.hero.tools'> & ToolsProps) {
  return <Tools {...props} compact={false} />
}

/** Keep tools reachable after the first message without crowding small screens. */
export function HeaderTools(props: PropsRuntime<'conversation.session.header.utilities'> & ToolsProps) {
  return props.useMobile() ? null : <Tools {...props} compact />
}
