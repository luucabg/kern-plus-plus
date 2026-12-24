/** Exercise the shipped profile with the same Cordis interpolation used by the desktop host. */
import { readFile } from 'node:fs/promises'
import { interpolate } from '@deepseek-ai/cordis-plugin-loader'
import { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import { expect, it } from 'vitest'

type Row = { id: string; config: Record<string, unknown>; disabled?: unknown }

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
    expect(prompt).toContain('browser_tab')
    expect(prompt).toContain('declined requests')
    expect(prompt).not.toContain('DeepSeek')
  } else expect(prompt).toContain('DeepSeek')
})

it.each(['standard', 'ptc'])('scopes the %s coding guidance to Kern desktop', async (id) => {
  const patch = parseEntryYaml(await readFile(new URL(`../presets/${id}.patch.yml`, import.meta.url), 'utf8')) as { insert: Row[] }[]
  const preset = patch[0]!.insert.find(row => row.id === `preset-${id}`)!
  const prefix = (preset.config['plugins'] as Row[]).find(row => row.id === 'persona')!.config['prefix']
  const sdk = parseEntryYaml(await readFile(new URL('../../sdk-app/cordis.patch.yml', import.meta.url), 'utf8')) as Row[]
  const sdkPrefix = sdk.find(row => row.id === 'system-prompt')!.config['personaPrefix']
  expect(interpolate({ process: { env: {} } }, prefix)).toBe(sdkPrefix)
  const desktop: unknown = interpolate({ process: { env: { KERN_DESKTOP: '1' } } }, prefix)
  expect(desktop).toContain('{{model}}')
  expect(desktop).toContain('reproduce the failure before changing code')
  expect(desktop).toContain('observed evidence')
})

it.each([true, false])('keeps GUI handoff details out of the Kern desktop console and shell (desktop: %s)', async (desktop) => {
  const patch = parseEntryYaml(await readFile(new URL('../cordis.patch.yml', import.meta.url), 'utf8')) as { insert?: Row[] }[]
  const rows = patch.flatMap(section => section.insert ?? [])
  const runtime = rows.find(row => row.id === 'web-runtime')!
  const context = rows.find(row => row.id === 'harness-dev-context')!
  const env = { process: { env: desktop ? { KERN_DESKTOP: '1' } : {} } }
  expect(interpolate(env, runtime.config['printUrl'])).toBe(!desktop)
  expect(interpolate(env, runtime.config['surfaceContext'])).toBe(!desktop)
  expect(interpolate(env, context.disabled)).toBe(desktop)
})
