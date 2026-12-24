/** Main-process ownership and fixed isolation policy for Sidebar webview guests. */
import { createHash, randomUUID } from 'node:crypto'
import { app, session, type BrowserWindow, type Session, type WebContents } from 'electron'
import type { DesktopBrowserLeaseId, DesktopBrowserOpenRequest, DesktopBrowserReservation } from '@deepseek-ai/dsh-client-ui-sidebar-browser/types'
import { DESKTOP_IPC } from './ipc.ts'

/** Narrow main-process capability. Guest lifetime management has no access to host IPC. */
interface GuestAgent {
  control(owner: WebContents, guest: WebContents, lease: DesktopBrowserLeaseId, decision: unknown, partition: string): boolean
  stop(lease: DesktopBrowserLeaseId): void
  cancelOpen(owner: WebContents): void
  attachOpen(owner: WebContents, guest: WebContents, lease: DesktopBrowserLeaseId, partition: string, request: unknown): boolean
  revoke(lease: DesktopBrowserLeaseId): void
  navigate(lease: DesktopBrowserLeaseId, url: string): void
  permitsRedirect(lease: DesktopBrowserLeaseId, url: string): boolean
}

interface GuestLease {
  readonly owner: WebContents
  readonly partition: string
  openRequest?: unknown
  attached: boolean
  guest?: WebContents
  releaseInput?: () => void
}

/** Owns workspace storage partitions independently from individual tab guests. */
export class DesktopBrowserGuests {
  /** Accept decisions for a live guest belonging to the caller, never for a raw webContents id. */
  control(owner: WebContents, id: unknown, decision: unknown): boolean {
    if (!this.agent || typeof id !== 'string' || process.env.KERN_DESKTOP !== '1') return false
    const lease = this.leases.get(id as DesktopBrowserLeaseId)
    return !!lease?.guest && lease.owner === owner
      && this.agent.control(owner, lease.guest, id as DesktopBrowserLeaseId, decision, lease.partition)
  }

  private readonly partitions = new Set<string>()
  private readonly leases = new Map<DesktopBrowserLeaseId, GuestLease>()

  /**
   * @param hostUrl - current authenticated DSH Host, which guests cannot request.
   * @param agent - optional controller for a share explicitly granted in the trusted UI.
   */
  constructor(private readonly hostUrl: () => string | undefined, private readonly agent?: GuestAgent) {}

  /**
   * Reserve one guest in a main-process-selected Chromium partition.
   * @param owner - authenticated primary application WebContents.
   * @param workspace - workspace identity received over IPC.
   * @param profile - identity, never a renderer-supplied partition name.
   * @param request - one-time approval for agent-created Personal tabs, absent for user navigation.
   * @returns opaque lease and the partition approved for it.
   */
  acquire(owner: WebContents, workspace: unknown, profile: unknown = 'personal', request?: unknown): DesktopBrowserReservation {
    if (typeof workspace !== 'string' || workspace.length === 0 || workspace.length > 4096) {
      throw new Error('desktop browser: a workspace storage identity is required')
    }
    let partition: string
    switch (profile) {
      case 'personal': partition = 'persist:kern-personal-v1'; break
      case 'workspace': partition = 'persist:kern-workspace-' + createHash('sha256').update(workspace).digest('hex'); break
      case 'temporary': partition = 'kern-temporary-' + randomUUID(); break
      default: throw new Error('desktop browser: invalid profile')
    }
    if (!this.partitions.has(partition)) {
      this.configureSession(session.fromPartition(partition))
      if (profile !== 'temporary') this.partitions.add(partition)
    }
    const lease = randomUUID() as DesktopBrowserLeaseId
    this.leases.set(lease, { owner, partition, attached: false, openRequest: request })
    return { lease, partition }
  }

  /** Flush Chromium-managed storage without ever reading cookie values into the host. */
  async flush(): Promise<void> {
    await Promise.all([...this.partitions].map(async (partition) => {
      const storage = session.fromPartition(partition)
      storage.flushStorageData()
      await storage.cookies.flushStore()
    }))
  }

  /**
   * Release only a lease issued to this application window; workspace storage survives.
   * @param owner - authenticated IPC sender.
   * @param id - lease received over IPC.
   */
  async release(owner: WebContents, id: unknown): Promise<void> {
    if (typeof id !== 'string') throw new Error('desktop browser: invalid guest lease')
    const key = id as DesktopBrowserLeaseId
    const lease = this.leases.get(key)
    if (lease === undefined) return
    if (lease.owner !== owner) throw new Error('desktop browser: guest belongs to another window')
    this.agent?.revoke(key)
    lease.releaseInput?.()
    this.leases.delete(key)
    const guest = lease.guest
    if (guest !== undefined && !guest.isDestroyed()) {
      const destroyed = new Promise<void>((resolve) => { guest.once('destroyed', resolve) })
      guest.close({ waitForBeforeUnload: false })
      await destroyed
    }
  }

  /**
   * Install attachment checks before the application document can create a webview.
   * @param window - primary application window.
   * @param attachInput - attaches native input after guest ownership is verified and returns its disposer.
   */
  bind(window: BrowserWindow, attachInput: (guest: WebContents, name: DesktopBrowserLeaseId) => () => void): void {
    const owner = window.webContents
    owner.on('before-input-event', (_event, input) => {
      if (input.type !== 'keyDown' || input.key !== 'Escape') return
      this.agent?.cancelOpen(owner)
      for (const [id, lease] of this.leases) if (lease.owner === owner) this.agent?.stop(id)
    })
    owner.on('will-attach-webview', (event, preferences, params) => {
      const id = typeof params.src === 'string' && params.src.startsWith('about:blank#')
        ? params.src.slice('about:blank#'.length) : ''
      const lease = this.leases.get(id as DesktopBrowserLeaseId)
      if (lease === undefined || lease.owner !== owner || lease.attached || params.partition !== lease.partition) {
        event.preventDefault()
        return
      }
      lease.attached = true
      // Keep Electron's allowpopups dispatch flag; the guest handler still denies native windows.
      for (const key of Object.keys(preferences)) {
        if (key !== 'disablePopups') Reflect.deleteProperty(preferences, key)
      }
      Object.assign(preferences, {
        partition: lease.partition,
        nodeIntegration: false, nodeIntegrationInWorker: false, nodeIntegrationInSubFrames: false,
        contextIsolation: true, sandbox: true, webSecurity: true, allowRunningInsecureContent: false,
        webviewTag: false, plugins: false, navigateOnDragDrop: false, disableDialogs: true,
        devTools: !app.isPackaged,
      })
      params.httpreferrer = ''
    })
    owner.on('did-attach-webview', (_event, guest) => {
      let attachedLease: DesktopBrowserLeaseId | undefined
      // The first document is an inert about:blank carrying the approved lease.
      // Bind on the main-process event before the renderer can navigate the ready guest.
      guest.once('dom-ready', () => {
        const url = guest.getURL()
        const id = (url.startsWith('about:blank#') ? url.slice('about:blank#'.length) : '') as DesktopBrowserLeaseId
        const lease = this.leases.get(id)
        if (lease === undefined || lease.owner !== owner || lease.guest !== undefined) {
          guest.close({ waitForBeforeUnload: false })
          return
        }
        if (lease.openRequest !== undefined && !this.agent?.attachOpen(owner, guest, id, lease.partition, lease.openRequest)) {
          this.leases.delete(id)
          guest.close({ waitForBeforeUnload: false })
          return
        }
        delete lease.openRequest
        lease.guest = guest
        attachedLease = id
        const detach = attachInput(guest, id)
        const navigation = (_event: unknown, url: string, _inPlace: boolean, mainFrame: boolean): void => {
          if (mainFrame) this.agent?.navigate(id, url)
        }
        const loaded = (_event: unknown, url: string): void => { this.agent?.navigate(id, url) }
        const browserKey = (event: Electron.Event, input: Electron.Input): void => {
          if (input.type !== 'keyDown') return
          if (input.key === 'Escape') {
            this.agent?.cancelOpen(owner)
            this.agent?.stop(id)
          }
          // Reserve the location shortcut only in the browser. The terminal owns Ctrl+L elsewhere.
          if (input.code !== 'KeyL' || process.env.KERN_DESKTOP !== '1' || event.defaultPrevented
            || input.isComposing || input.alt || input.shift || !guest.isFocused() || owner.isDestroyed()) return
          if (process.platform === 'darwin' ? !input.meta || input.control : !input.control || input.meta) return
          event.preventDefault()
          if (!input.isAutoRepeat) owner.send(DESKTOP_IPC.browserFocusAddress, id)
        }
        guest.on('did-start-navigation', navigation)
        guest.on('did-navigate', loaded)
        guest.on('before-input-event', browserKey)
        lease.releaseInput = () => {
          delete lease.releaseInput
          guest.off('did-start-navigation', navigation)
          guest.off('did-navigate', loaded)
          guest.off('before-input-event', browserKey)
          detach()
        }
        guest.once('destroyed', () => { this.agent?.revoke(id); lease.releaseInput?.(); this.leases.delete(id) })
      })
      guest.setWindowOpenHandler(({ url, postBody }) => {
        const lease = attachedLease === undefined ? undefined : this.leases.get(attachedLease)
        if (attachedLease !== undefined && lease?.guest === guest && lease.owner === owner && !owner.isDestroyed()
          && postBody === undefined && this.allowedNavigation(url)) {
          const request: DesktopBrowserOpenRequest = { lease: attachedLease, url: new URL(url).href }
          owner.send(DESKTOP_IPC.browserOpenRequested, request)
        }
        return { action: 'deny' }
      })
      const permitted = (url: string): boolean => this.allowedNavigation(url)
        && (attachedLease === undefined || this.agent?.permitsRedirect(attachedLease, url) !== false)
      guest.on('will-frame-navigate', (event) => {
        if (event.isMainFrame && !permitted(event.url)) event.preventDefault()
      })
      guest.on('will-redirect', (event, url, _inPlace, mainFrame) => {
        if (mainFrame && !permitted(url)) event.preventDefault()
      })
      guest.on('will-attach-webview', (event) => { event.preventDefault() })
      guest.on('login', (event, _details, _authInfo, callback) => { event.preventDefault(); callback() })
    })
    const releaseAll = (): void => {
      for (const [id, lease] of this.leases) {
        if (lease.owner === owner) void this.release(owner, id).catch((error: unknown) => { console.error(error) })
      }
    }
    owner.on('did-start-navigation', (_event, _url, inPlace, mainFrame) => {
      if (mainFrame && !inPlace) releaseAll()
    })
    owner.on('render-process-gone', releaseAll)
    owner.once('destroyed', releaseAll)
  }

  private configureSession(browserSession: Session): void {
    browserSession.setPermissionRequestHandler((_contents, _permission, callback) => { callback(false) })
    browserSession.setPermissionCheckHandler(() => false)
    browserSession.setDevicePermissionHandler(() => false)
    browserSession.setDisplayMediaRequestHandler((_request, callback) => { callback({}) })
    browserSession.on('will-download', (event) => { event.preventDefault() })
    browserSession.webRequest.onBeforeRequest((details, callback) => {
      const url = new URL(details.url)
      const network = ['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol)
      callback({ cancel: network
        ? url.username !== '' || url.password !== '' || this.isApplicationHost(url)
        : !['about:', 'data:', 'blob:'].includes(url.protocol) })
    })
  }

  private allowedNavigation(value: string): boolean {
    if (!URL.canParse(value)) return false
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && url.username === '' && url.password === ''
      && !this.isApplicationHost(url)
  }

  private isApplicationHost(url: URL): boolean {
    const value = this.hostUrl()
    if (value === undefined) return false
    const host = new URL(value)
    return url.port === host.port
      && (url.hostname === host.hostname || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  }
}
