/** Expand a short edit against the last numbered read of the same version. */
import type { FsTarget, FsTargetKey, FsVersion } from '@deepseek-ai/dsh-fs'
import { ToolArgsError } from '@deepseek-ai/dsh-tools'
import type { ToolExecution } from '@deepseek-ai/dsh-tools'
import type { FileTextLine } from './read-render.ts'

interface Window {
  version: FsVersion
  first: number
  lines: (string | undefined)[]
}

/**
 * Local sessions retain up to eight file windows. No window grants permission to write.
 * A range must still pass the ordinary edit policy, uniqueness check and atomic version guard.
 */
export class ReadRanges {
  private readonly windows = new WeakMap<object, Map<FsTargetKey, Window>>()

  /**
   * Retain only displayed lines, replacing the previous window even for an empty read.
   * @param exec - read invocation, scoped by its local session.
   * @param target - resolved file identity.
   * @param version - provider version observed by the read.
   * @param lines - numbered output with no line endings.
   * @param maxLength - previews longer than this include a truncation notice.
   */
  observe(exec: ToolExecution, target: FsTarget, version: FsVersion, lines: FileTextLine[], maxLength: number): void {
    const session = exec.agent?.session
    if (!session || exec.host !== undefined) return
    const windows = this.windows.get(session) ?? new Map<FsTargetKey, Window>()
    this.windows.set(session, windows)
    windows.delete(target.targetKey)
    const first = lines[0]
    if (!first || lines.length < 3) return
    const oldest = windows.keys().next()
    if (windows.size >= 8 && !oldest.done) windows.delete(oldest.value)
    windows.set(target.targetKey, {
      version, first: first.number,
      lines: lines.map(({ text }) => text.length > maxLength || text.includes('\r') ? undefined : text),
    })
  }

  /**
   * Resolve a fully visible, inclusive span without another disk read or any fuzzy matching.
   * @param exec - edit invocation.
   * @param target - resolved local file identity.
   * @param range - 1-based inclusive line numbers.
   * @param anchors - complete first and last lines separated by one newline.
   * @param expected - optional stronger policy guard, which must agree with the read.
   * @returns the original text and the mandatory version for the provider's guarded edit.
   */
  expand(
    exec: ToolExecution, target: FsTarget, range: string, anchors: string, expected?: FsVersion,
  ): { oldString: string; version: FsVersion } {
    const match = /^([1-9]\d*)-([1-9]\d*)$/u.exec(range)
    const start = Number(match?.[1])
    const end = Number(match?.[2])
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end - start < 2) {
      throw new ToolArgsError(['line_range must span at least three lines, e.g. "10-25". Use literal edit for smaller changes.'])
    }
    const session = exec.agent?.session
    const window = session && exec.host === undefined ? this.windows.get(session)?.get(target.targetKey) : undefined
    if (!window || (expected !== undefined && expected !== window.version)
      || start < window.first || end - window.first >= window.lines.length) {
      throw new ToolArgsError(['Use read to view the entire line_range in one current window before editing.'])
    }
    const lines = window.lines.slice(start - window.first, end - window.first + 1)
    if (lines.includes(undefined)) throw new ToolArgsError(['A line preview was truncated. Use a literal edit instead.'])
    const first = lines[0]
    const last = lines.at(-1)
    if (!first?.trim() || !last?.trim() || anchors !== first + '\n' + last) {
      throw new ToolArgsError(['For line_range, old_string must contain only the exact first and last nonblank lines, separated by a newline. Check the range with read.'])
    }
    return { oldString: lines.join('\n'), version: window.version }
  }
}
