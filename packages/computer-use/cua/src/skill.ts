/** The `computer-use` skill a native CUA provider registers: rules for acting on the user's apps, accounts and files. */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-skill'

const DESCRIPTION = 'MUST read and follow this entire skill before any cua tool call, including capability queries, accessibility reads, screenshots, app/window operations, and input actions. Defines rules for minimizing disruption, handling failures, obtaining user approval, and protecting privacy. If this skill cannot be read, stop before using cua.'

/**
 * Register the packaged rules as the `computer-use` runtime skill for every Agent. Among same-name skills in one
 * registry layer, a project skill replaces it, and it replaces skills from custom and user directories.
 * Read the rules by filesystem path so the packaged SDK resolves them in its virtual filesystem.
 * @param ctx - Context carrying the skill registry.
 * @param windowsReference - Live Windows API instructions for the desktop program tool.
 * @throws When the packaged rules cannot be read.
 */
export function registerComputerUseSkill(ctx: Context, windowsReference?: string): void {
  const rules = readFileSync(fileURLToPath(new URL('../assets/computer-use.md', import.meta.url)), 'utf8').trimEnd()
  ctx.skills.register({
    name: 'computer-use',
    description: process.env['KERN_DESKTOP'] === '1'
      ? 'Native desktop apps. For a shared Kern++ tab use browser_tab directly when available. It does not require this skill. ' + DESCRIPTION
      : DESCRIPTION,
    source: 'runtime',
    provider: 'dsh-cua',
    content: windowsReference ? `${rules}\n\n# Windows Computer Use reference\n\n${windowsReference}` : rules,
  })
}
