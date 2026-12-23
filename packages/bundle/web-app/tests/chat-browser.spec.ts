/** Exercise the shipped profile with the same Cordis interpolation used by the desktop host. */
import { readFile } from 'node:fs/promises'
import { interpolate } from '@deepseek-ai/cordis-plugin-loader'
import { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import { expect, it } from 'vitest'

type Row = { id: string; config: Record<string, unknown> }

it.each([true, false])('keeps chat independent of project tools and paths (Kern desktop: %s)', async (desktop) => {
  const patch = parseEntryYaml(await readFile(new URL('../presets/chat.patch.yml', import.meta.url), 'utf8')) as { insert: Row[] }[]
  const preset = patch[0]!.insert.find(row => row.id === 'preset-chat')!
  const plugins = preset.config['plugins'] as Row[]
  const config = (id: string, key: string): unknown => interpolate(
    { process: { env: desktop ? { KERN_DESKTOP: '1' } : {} } },
    plugins.find(row => row.id === id)!.config[key],
  )
  expect(config('persona', 'includeRuntimeContext')).toBe(false)
  expect(config('optional-working-directory-context', 'required')).toBe(false)
  expect(config('tool-registry-native', 'allow')).toEqual(desktop
    ? ['web_search', 'web_fetch', 'browser_tab'] : ['web_search', 'web_fetch'])
  const prompt = config('persona', 'prefix')
  if (desktop) {
    expect(prompt).toContain('{{model}}')
    expect(prompt).toContain('Kern++')
    expect(prompt).not.toContain('DeepSeek')
  } else expect(prompt).toContain('DeepSeek')
})
