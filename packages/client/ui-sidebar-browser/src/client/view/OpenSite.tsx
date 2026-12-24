/** Foreground-only consent for agent-initiated home page visits. No guest exists before approval. */
import { useCallback } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { createSnapshotStore, type ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { Button, IconGlobeOutlineRegular, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { BrowserSiteRequest, DesktopBrowserBridge } from '../../types.ts'
import { permissionsEn as copy } from '../locales/permissions.ts'
import css from './BrowserSettings.module.css'

interface Choice {
  request: BrowserSiteRequest
  model: string
}

interface OpenSiteInjected {
  hooks: { siteChoice: ObservableSnapshot<Choice | null> }
  decide(request: BrowserSiteRequest, allow: boolean): void
}

function OpenSite({ useSiteChoice, decide }: PropsRuntime<'shell.overlay'> & InjectFace<OpenSiteInjected>) {
  const choice = useSiteChoice(value => value)
  const decline = useCallback(() => { if (choice) decide(choice.request, false) }, [choice, decide])
  const approve = useCallback(() => { if (choice) decide(choice.request, true) }, [choice, decide])
  if (!choice) return null
  const { model, request } = choice
  return <Modal open onClose={decline} closeLabel={copy.cancel} title={copy.openSite}
    footer={<>
      <Button variant="outline" data-modal-autofocus onClick={decline}>{copy.decline}</Button>
      <Button variant="primary" onClick={approve}>{request.review === 'ask' ? copy.openOnce : copy.openForChat}</Button>
    </>}>
    <div className={css.destination} data-browser-proposal={request.requestId}>
      <IconGlobeOutlineRegular size={18} /><bdi dir="ltr">{request.origin}</bdi>
    </div>
    <p className={css.explanation}><bdi>{model}</bdi> {copy.openAccess}{' '}
      {request.review === 'session' ? copy.chatAccess : copy.onceAccess}</p>
  </Modal>
}

/** Verify the current chat, selected model and foreground surface both before and after the IPC decision. */
export function installSiteRequests(ctx: Context, desktop: DesktopBrowserBridge): void {
  const { onOpenSite, claimOpen } = desktop
  if (!onOpenSite || !claimOpen) return
  const choice = createSnapshotStore<Choice | null>(null)
  let active = true
  const currentModel = ({ requestId, session, route }: BrowserSiteRequest): string | undefined => {
    if (!active || document.hidden) return
    for (const dialog of document.querySelectorAll('[role="dialog"][aria-modal="true"]')) {
      if (dialog.querySelector<HTMLElement>('[data-browser-proposal]')?.dataset.browserProposal !== requestId) return
    }
    const target = ctx.sidebarRight.commandTarget(null)
    if (target?.sessionId !== session) return
    const directory = ctx.get('modelDirectories')?.directoryFor(target.sessionId).store.getSnapshot()
    const model = directory?.current
    if (!model || !directory.routable || directory.pending || JSON.stringify([model.provider, model.model]) !== route) return
    return directory.groups.find(group => group.id === model.provider)?.models.find(entry => entry.id === model.model)?.name ?? model.model
  }
  const settle = (request: BrowserSiteRequest, allow: boolean): void => {
    const decision = allow && currentModel(request) ? request.review ? 'approved' : 'ready' : 'declined'
    void claimOpen(request.requestId, decision).then((accepted) => {
      if (accepted && currentModel(request)) {
        ctx.sidebarRight.openTab('browser', { params: { url: request.origin + '/', openRequest: request.requestId }, revealIfOpened: false })
      }
    }).catch(() => undefined)
  }
  const inject = (): OpenSiteInjected => ({
    hooks: { siteChoice: choice },
    decide(request, allow) {
      if (choice.getSnapshot()?.request !== request) return
      choice.set(null)
      settle(request, allow)
    },
  })
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'browser-site-request', inject,
  }, OpenSite))
  ctx.effect(() => {
    active = true
    const off = onOpenSite((event) => {
      if ('closed' in event) {
        if (choice.getSnapshot()?.request.requestId === event.requestId) choice.set(null)
        return
      }
      const model = currentModel(event)
      if (!model || !event.review) settle(event, !!model)
      else choice.set({ request: event, model })
    })
    return () => { active = false; off(); choice.set(null) }
  }, 'ui-sidebar-browser: allowed site requests')
}
