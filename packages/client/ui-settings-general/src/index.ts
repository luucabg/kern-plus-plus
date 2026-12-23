/** Desktop preferences and welcome acknowledgement shared across presets. */
import type { CompactionMode } from '@deepseek-ai/dsh-compaction'
import type {} from '@deepseek-ai/dsh-settings'

import type { Volatile, Context } from '@deepseek-ai/cordis'

import z from '@deepseek-ai/schemastery'

/** Runtime preferences projected to the browser. */
export interface Config {
  /** How the desktop host compacts long conversations. */
  compactionMode: Volatile<CompactionMode>
  /** Last acknowledged welcome notice version. */
  welcomeNoticeVersion: Volatile<string | undefined>
}

/** Live general preferences. */
export const Config = z.object({
  compactionMode: z.union([z.const('adaptive'), z.const('standard')]).default('adaptive').volatile(),
  welcomeNoticeVersion: z.string().volatile(),
})

/** The browser consumes the configuration form projection.
 * @param ctx Plugin context used for optional settings presentation.
 * @param config Host-owned live preferences.
 */
export function apply(ctx: Context, config: Config): void {
  if (process.env.KERN_DESKTOP === '1') ctx.provide('compactionMode', () => config.compactionMode.get())
  ctx.inject(['settings'], (child) => { child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)) })
}
