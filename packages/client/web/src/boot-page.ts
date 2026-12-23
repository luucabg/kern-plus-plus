/**
 * Framework-free boot page and failure report. It remains available when a
 * client plugin fails because React arrives only with the UI renderer.
 * @module @deepseek-ai/dsh-client-web/src/boot-page
 */
import type { LoaderEntryState } from './loader-status.ts'
import css from './boot-page.module.css'

/** Create a div with one module class and optional text. */
function div(className: string | undefined, text?: string): HTMLDivElement {
  const el = document.createElement('div')
  el.className = className ?? ''
  if (text !== undefined) el.textContent = text
  return el
}

// The boot shell cannot load React, the theme plugin or external assets before the plugin roster is ready.
function launchMark(): HTMLDivElement {
  const box = div(css.launch)
  box.setAttribute('role', 'progressbar')
  box.setAttribute('aria-label', 'Opening Kern++')
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 36 36')
  svg.setAttribute('width', '48')
  svg.setAttribute('height', '48')
  svg.setAttribute('aria-hidden', 'true')
  for (const [d, color] of [
    ['M3 7 11 2v23L3 30Z', 'accent'],
    ['M3 32 11 27v3l-8 5Z', 'accent'],
    ['m12 18 9-9 13 23H24Z', 'fold'],
    ['M12 18 25 3h10L17 23Z', 'accent'],
    ['m12 18 5 5 5-5-5-6Z', 'edge'],
  ] as const) {
    const path = document.createElementNS(ns, 'path')
    path.setAttribute('d', d)
    path.setAttribute('fill', 'var(--kern-' + color + ')')
    svg.append(path)
  }
  box.append(svg)
  return box
}

/** Kernel-owned page mounted below the application's root element. */
export class BootPage {
  private readonly kern = process.env.DSH_CLIENT_TITLE === 'Kern++'
  private readonly root: HTMLDivElement
  private readonly card: HTMLDivElement
  private readonly wordmark: HTMLDivElement
  private readonly spinner: HTMLDivElement
  private readonly loading: readonly HTMLDivElement[]
  private readonly states = new Map<string, LoaderEntryState>()
  private readonly active = new Set<string>()
  private total = 0
  private failure: string | undefined

  /**
   * Build and attach the boot page.
   * @param container - Application mount point.
   */
  constructor(container: HTMLElement) {
    this.root = div(this.kern ? [css.boot, css.kern].join(' ') : css.boot)
    this.root.dataset.dshBoot = ''
    this.card = div(css.card)
    this.wordmark = div(css.wordmark, process.env.DSH_CLIENT_TITLE ?? 'Kern++')
    this.spinner = this.kern ? launchMark() : div(css.spinner)
    this.spinner.dataset.dshBootSpinner = ''
    this.loading = this.kern ? [this.spinner] : [this.wordmark, this.spinner, div(css.hint, 'Loading plugins…')]
    this.card.append(...this.loading)
    this.root.append(this.card)
    container.append(this.root)
    this.updateProgress()
  }

  /**
   * Set the number of loader entries represented by the progress arc.
   * @param total - Complete boot roster size.
   */
  setTotal(total: number): void {
    this.total = total
    this.updateProgress()
  }

  /**
   * Project one loader entry's fiber state.
   * @param id - Loader entry name.
   * @param state - Projected fiber state.
   */
  setState(id: string, state: LoaderEntryState): void {
    this.states.set(id, state)
    if (state === 'active') this.active.add(id)
    this.updateProgress()
    this.render()
  }

  /**
   * Display the boot failure report.
   * @param message - Failure report text.
   */
  fail(message: string): void {
    this.failure = message
    this.render()
  }

  /** Detach the page before or after the UI renderer takes the mount point. */
  dispose(): void {
    this.root.remove()
  }

  /** Redraw the state-dependent content below the wordmark. */
  private render(): void {
    const failed = [...this.states].filter(([, state]) => state === 'failed').map(([id]) => id)
    if (this.failure === undefined && failed.length === 0) {
      if (this.spinner.parentElement !== this.card) {
        this.card.replaceChildren(...this.loading)
      }
      return
    }
    const report = div(css.failed)
    report.append(div(css.failedTitle, 'Failed to load plugins'))
    for (const id of failed) report.append(div(css.failedItem, id))
    if (this.failure !== undefined) report.append(div(css.failedItem, this.failure))
    this.card.replaceChildren(this.wordmark, report)
  }

  /** Reflect activated entries in the accessible progress bar or the standard rotating arc. */
  private updateProgress(): void {
    const ratio = this.total === 0 ? 0 : Math.min(this.active.size / this.total, 1)
    if (this.kern) {
      if (this.total) this.spinner.setAttribute('aria-valuenow', String(Math.round(ratio * 100)))
      else this.spinner.removeAttribute('aria-valuenow')
      return
    }
    this.spinner.style.setProperty('--dsh-boot-arc', `${String(Math.round(72 + ratio * 216))}deg`)
  }
}
