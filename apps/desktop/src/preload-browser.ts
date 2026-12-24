/** Lease-scoped browser operations and one main-process event subscription per window. */
import { ipcRenderer } from 'electron'
import type { BrowserSiteEvent, DesktopBrowserAgentState, DesktopBrowserBridge, DesktopBrowserLeaseId } from '@deepseek-ai/dsh-client-ui-sidebar-browser/types'
import { DESKTOP_IPC } from './ipc.ts'

/** @returns browser operations that expose neither IPC nor Electron objects. */
export function createDesktopBrowserBridge(): DesktopBrowserBridge {
  ipcRenderer.on(DESKTOP_IPC.browserFocusAddress, (_event, lease: unknown) => {
    const element = document.activeElement
    if (typeof lease !== 'string' || !lease || !element?.matches('webview[data-sidebar-browser-frame]')
      || !element.isConnected || element.getAttribute('name') !== lease) return
    element.dispatchEvent(new CustomEvent('kern-browser-focus-address', { bubbles: true }))
  })
  const states = new Map<DesktopBrowserLeaseId, Set<(state: DesktopBrowserAgentState) => void>>()
  ipcRenderer.on(DESKTOP_IPC.browserAgentState, (_event, event: { lease: DesktopBrowserLeaseId; state: DesktopBrowserAgentState }) => {
    for (const receive of states.get(event.lease) ?? []) receive(event.state)
  })
  const listeners = new Map<DesktopBrowserLeaseId, Set<(url: string) => void>>()
  ipcRenderer.on(DESKTOP_IPC.browserOpenRequested, (_event, request: unknown) => {
    if (typeof request !== 'object' || request === null || !('lease' in request) || !('url' in request)
      || typeof request.lease !== 'string' || typeof request.url !== 'string') return
    const callbacks = listeners.get(request.lease as DesktopBrowserLeaseId)
    if (callbacks === undefined) return
    for (const callback of [...callbacks]) {
      try { callback(request.url) }
      catch (error) { console.error('Desktop browser link handler failed', error) }
    }
  })
  return {
    acquire: (workspace, profile, request) => ipcRenderer.invoke(DESKTOP_IPC.browserAcquire, workspace, profile,
      ...request === undefined ? [] : [request]) as ReturnType<DesktopBrowserBridge['acquire']>,
    release: lease => ipcRenderer.invoke(DESKTOP_IPC.browserRelease, lease) as Promise<void>,
    onOpenSite(listener) {
      const receive = (_event: unknown, request: BrowserSiteEvent): void => { listener(request) }
      ipcRenderer.on(DESKTOP_IPC.browserOpenSite, receive)
      return () => { ipcRenderer.off(DESKTOP_IPC.browserOpenSite, receive) }
    },
    claimOpen: (requestId, decision) => ipcRenderer.invoke(DESKTOP_IPC.browserClaimOpen, requestId, decision) as Promise<boolean>,
    permissions: next => ipcRenderer.invoke(DESKTOP_IPC.browserPermissions, next) as ReturnType<NonNullable<DesktopBrowserBridge['permissions']>>,
    control: (lease, decision) => ipcRenderer.invoke(DESKTOP_IPC.browserControl, lease, decision) as Promise<boolean>,
    onAgentState(lease, listener) {
      const current = states.get(lease) ?? new Set<(state: DesktopBrowserAgentState) => void>()
      current.add(listener)
      states.set(lease, current)
      return () => {
        current.delete(listener)
        if (!current.size && states.get(lease) === current) states.delete(lease)
      }
    },
    onOpenRequested(lease, listener) {
      let callbacks = listeners.get(lease)
      if (callbacks === undefined) { callbacks = new Set(); listeners.set(lease, callbacks) }
      callbacks.add(listener)
      return () => {
        callbacks.delete(listener)
        if (callbacks.size === 0 && listeners.get(lease) === callbacks) listeners.delete(lease)
      }
    },
  }
}
