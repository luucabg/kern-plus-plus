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
