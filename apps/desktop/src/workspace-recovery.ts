/**
 * Recover only a window that stayed empty after an explicit second launch.
 * A slow initial mount, an active editor and the embedded browser keep their state.
 * @param page - The trusted workspace document.
 * @param reload - Reload the workspace document without restarting its Host.
 * @returns Handler for a subsequent launch of Kern++.
 */
export function workspaceRecovery(page: Document, reload: () => void): () => void {
  let pending = false
  return () => {
    const root = page.getElementById('root')
    if (pending || page.readyState !== 'complete' || !root || root.hasChildNodes()) return
    pending = true
    setTimeout(() => {
      pending = false
      if (page.readyState === 'complete' && root.isConnected && !root.hasChildNodes()) reload()
    }, 1200)
  }
}

/**
 * Offer a way back if the app bundle never mounts, even if none of its scripts loaded.
 * A slow client can still take over without losing state or keyboard focus.
 * @param page - The trusted top-level workspace document.
 * @param reload - Reload only on an explicit request while the workspace is still empty.
 */
export function installStartupRecovery(page: Document, reload: () => void): void {
  setTimeout(() => {
    const root = page.getElementById('root')
    if (!root || !page.body) return
    let notice: HTMLElement | undefined
    let pending: ReturnType<typeof setTimeout> | undefined
    const offer = (): void => {
      pending = undefined
      if (!root.isConnected || root.hasChildNodes() || notice) return
      notice = recoveryNotice(page, root, reload)
      page.body.append(notice)
    }
    // Observe the mount point itself, never the stream of changes inside the app.
    const observer = new MutationObserver(() => {
      if (!root.isConnected) observer.disconnect()
      if (!root.isConnected || root.hasChildNodes()) {
        clearTimeout(pending)
        pending = undefined
        notice?.remove()
        notice = undefined
      } else if (!notice && !pending) {
        pending = setTimeout(offer, 10_000)
      }
    })
    observer.observe(root, { childList: true })
    if (root.parentNode) observer.observe(root.parentNode, { childList: true })
    offer()
  }, 10_000)
}

function recoveryNotice(page: Document, root: HTMLElement, reload: () => void): HTMLElement {
  // Keep recovery outside the client mount point. Do not rely on its styles or events.
  const notice = page.createElement('section')
  notice.dataset.kernStartupRecovery = ''
  notice.setAttribute('aria-labelledby', 'kern-startup-title')
  notice.style.cssText = `
    position: fixed; inset: var(--dsh-windows-titlebar-height, 0) 0 0; display: grid; justify-items: center;
    align-content: center; padding: 24px 24px 64px; text-align: center;
    color-scheme: light dark; color: light-dark(#202124, #f3f3f4);
    background: light-dark(#fff, #19191c); font: 14px/1.55 system-ui, sans-serif;
  `
  notice.setAttribute('aria-live', 'polite')
  const title = page.createElement('h1')
  title.id = 'kern-startup-title'
  title.textContent = 'The workspace is taking longer to open'
  title.style.cssText = 'font: 600 21px/1.3 system-ui, sans-serif; letter-spacing: -.025em; margin: 0'
  const help = page.createElement('p')
  help.textContent = 'You can wait or reload this view. If it stays blank, choose Application → Exit and open Kern++ again.'
  help.style.cssText = 'max-width: 42ch; margin: 10px 0 22px; color: light-dark(#54545c, #b9b9c1); text-wrap: balance'
  const button = page.createElement('button')
  button.type = 'button'
  button.textContent = 'Reload workspace'
  button.style.cssText = `
    padding: 9px 18px; border: 0; border-radius: 9px; font: 600 14px/1.4 system-ui, sans-serif;
    color: light-dark(#fff, #19191c); background: light-dark(#232327, #f3f3f4);
    cursor: pointer; outline-offset: 4px; -webkit-app-region: no-drag;
  `
  button.addEventListener('click', () => {
    if (root.isConnected && !root.hasChildNodes()) reload()
  }, { once: true })
  notice.append(title, help, button)
  return notice
}
