/** Read-only simulation of patch effects; no internal read establishes model observation. */
import type { Context } from '@deepseek-ai/cordis'
import { FsError } from '@deepseek-ai/dsh-fs'
import type { FsInfo, FsTarget, FsTargetKey } from '@deepseek-ai/dsh-fs'
import { applyHunks, type HunkApplyFailure, type PatchHunk } from '@deepseek-ai/dsh-fs-patch'
import type { ToolExecution } from '@deepseek-ai/dsh-tools'
import { assertNever } from '@deepseek-ai/dsh-util-values'
import type { CallFiles } from '../exec-host.ts'
import type { SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox'
import type { FsSandboxController } from '../sandbox.ts'
import { destinationIntent, patchFailure, sourceIntent } from './plan.ts'
import type { PatchFailure, PatchRefusal, PlannedOperation } from './types.ts'

interface SimulatedFile {
  exists: boolean
  info: FsInfo | undefined
  content?: string
  touched: boolean
}

// A rejected edit can point the next read at its original file. Never quote the file or
// turn a partial match into an edit. The search uses only the already admitted LF text.
function inspectionHint(text: string, hunk: PatchHunk | undefined, failure: HunkApplyFailure): string {
  if (!hunk || !hunk.oldLines.length || hunk.oldLines.length > 64) return ''
  const positions = new Map<string, number>()
  for (const line of hunk.oldLines) {
    if (line.length <= 512 && line.trim().length >= 8) positions.set(line, 0)
  }
  if (!positions.size) return ''

  // Count whole lines without splitting a large file a second time. -1 means ambiguous.
  for (let start = 0, number = 1; start < text.length; number++) {
    const lf = text.indexOf('\n', start)
    const end = lf === -1 ? text.length : lf
    if (end - start <= 512) {
      const line = text.slice(start, end)
      const seen = positions.get(line)
      if (seen !== undefined) positions.set(line, seen === 0 ? number : -1)
    }
    start = end + 1
  }

  // Unique lines should agree on a single short window, even after a small insertion.
  let first = Infinity
  let last = 0
  for (const [index, line] of hunk.oldLines.entries()) {
    const number = positions.get(line)
    if (number === undefined || number <= 0) continue
    first = Math.min(first, number - index)
    last = Math.max(last, number - index)
  }
  if (!Number.isFinite(first) || first <= (hunk.isEndOfFile ? 0 : failure.searchStart) || last - first > 4) return ''
  const offset = Math.max(1, first - 6)
  const limit = hunk.oldLines.length + 12 + last - first
  return `\n  Inspect the current file near line ${first} (offset ${offset}, limit ${limit}) before retrying.`
}

class Preflight {
  private failurePath = ''
  private readonly states = new Map<FsTargetKey, SimulatedFile>()

  constructor(
    private readonly ctx: Context, private readonly files: CallFiles,
    private readonly sandbox: FsSandboxController, private readonly exec: ToolExecution,
    private readonly policy: SandboxExecutionPolicy | undefined,
  ) {}

  private async state(target: FsTarget): Promise<SimulatedFile> {
    const known = this.states.get(target.targetKey)
    if (known) return known
    const info = await this.files.fs.stat(target, this.exec.signal)
    const state = { exists: info !== undefined, info, touched: false }
    this.states.set(target.targetKey, state)
    return state
  }

  private regular(state: SimulatedFile, target: FsTarget): void {
    if (state.info !== undefined && state.info.type !== 'file') {
      throw new FsError(`cannot modify "${target.displayPath}": not a regular file`, 'FS_NOT_REGULAR_FILE')
    }
  }

  private async source(state: SimulatedFile, target: FsTarget, kind: 'delete' | 'edit' | 'move'): Promise<void> {
    const intent = state.touched ? undefined : await sourceIntent(this.ctx, this.exec, target, kind === 'delete' ? 'delete' : 'edit')
    if (!state.exists) throw new FsError(`cannot ${kind} "${target.displayPath}": not found`, 'FS_NOT_FOUND')
    this.regular(state, target)
    if (intent !== undefined && intent.version !== state.info?.version) {
      throw new FsError(`cannot ${kind} "${target.displayPath}": file changed since it was read`, 'FS_STALE_VERSION')
    }
  }

  private async destination(state: SimulatedFile, target: FsTarget): Promise<void> {
    const intent = state.touched ? undefined : await destinationIntent(this.ctx, this.exec, target)
    this.regular(state, target)
    if (intent?.kind === 'createIfAbsent' && state.exists) {
      throw new FsError(`cannot overwrite existing "${target.displayPath}" without reading it first`, 'FS_NOT_OBSERVED')
    }
    if (intent?.kind === 'replaceIfVersion' && (!state.exists || state.info?.version !== intent.version)) {
      throw new FsError(`cannot write "${target.displayPath}": file changed since it was read`, 'FS_STALE_VERSION')
    }
  }

  private async content(state: SimulatedFile, target: FsTarget): Promise<string> {
    if (state.content === undefined) {
      const text = await this.files.fs.readText(target, this.exec.signal)
      // readText samples only a prefix for NUL bytes; the mutation path rejects any NUL.
      if (text.includes('\0')) throw new FsError(`cannot patch "${target.displayPath}": binary file`, 'FS_NOT_TEXT')
      state.content = text.replace(/\r\n/g, '\n')
    }
    return state.content
  }

  private publish(target: FsTarget, content?: string): void {
    this.states.set(target.targetKey, { exists: content !== undefined, info: undefined, touched: true,
      ...(content === undefined ? {} : { content }) })
  }

  /** Simulate one operation; a filesystem refusal becomes the operation's failure. */
  async check(operation: PlannedOperation): Promise<PatchFailure | undefined> {
    this.failurePath = operation.target.displayPath
    try { return await this.simulate(operation) } catch (error) {
      if (!(error instanceof FsError)) throw error
      return patchFailure(this.sandbox, this.policy, error, this.failurePath)
    }
  }

  private async simulate(operation: PlannedOperation): Promise<PatchFailure | undefined> {
    if (operation.kind === 'move' && operation.target.targetKey === operation.destination.targetKey) {
      throw new FsError(`cannot move "${operation.target.displayPath}" to itself`, 'FS_SAME_TARGET')
    }
    if (operation.kind === 'delete' || operation.kind === 'move') {
      const info = await this.files.fs.lstat(operation.rawPath, this.files.resolveOptions, this.exec.signal)
      if (info?.type === 'symlink') return { code: 'PATCH_SYMLINK_SOURCE',
        message: `cannot ${operation.kind} "${operation.target.displayPath}": path is a symbolic link — operate on its target path instead` }
    }
    const state = await this.state(operation.target)
    switch (operation.kind) {
      case 'add':
        await this.destination(state, operation.target)
        this.publish(operation.target, operation.content)
        return
      case 'delete':
        await this.source(state, operation.target, 'delete')
        this.publish(operation.target)
        return
      case 'update':
      case 'move': {
        await this.source(state, operation.target, operation.kind === 'move' ? 'move' : 'edit')
        if (operation.kind === 'move') {
          this.failurePath = operation.destination.displayPath
          await this.destination(await this.state(operation.destination), operation.destination)
          this.failurePath = operation.target.displayPath
        }
        const before = await this.content(state, operation.target)
        const result = applyHunks(before, operation.hunks, { rejectRepeated: process.env.KERN_DESKTOP === '1' })
        if (!result.ok) {
          const { alternatives, hunkLineNumber } = result.failure
          if (alternatives) {
            return { code: 'FS_AMBIGUOUS_EDIT', hunkLine: hunkLineNumber,
              message: `cannot patch "${operation.target.displayPath}": hunk at patch line ${hunkLineNumber} matches lines ${alternatives[0]} and ${alternatives[1]}. `
                + 'Include unique surrounding lines or use @@ followed by a unique preceding line.' }
          }
          const hint = !state.touched && process.env.KERN_DESKTOP === '1'
            ? inspectionHint(before, operation.hunks.find(hunk => hunk.lineNumber === result.failure.hunkLineNumber), result.failure)
            : ''
          const first = result.failure.pattern.slice(0, 1).join('')
          const characters = Array.from(first)
          const preview = characters.length > 80 ? `${characters.slice(0, 80).join('')}…` : first
          return { code: 'FS_PATCH_MISMATCH', hunkLine: result.failure.hunkLineNumber,
            message: `cannot patch "${operation.target.displayPath}": hunk at patch line ${result.failure.hunkLineNumber} (${result.failure.stage}) does not match — ${preview}${hint}` }
        }
        if (operation.kind === 'move') {
          this.publish(operation.destination, result.after)
          this.publish(operation.target)
        } else this.publish(operation.target, result.after)
        return
      }
      /* v8 ignore next -- Closed parsed-operation union; assertNever checks exhaustiveness at compile time. */
      default: return assertNever(operation)
    }
  }
}

/**
 * Collect every independent preflight refusal while simulating only admitted operations.
 * Sandbox containment is the provider's decision at commit, as for write and edit.
 * @param ctx - intent dispatcher; reads never emit observations.
 * @param files - the files of the call's execution host.
 * @param sandbox - model-facing denial mapper.
 * @param exec - observation actor and cancellation signal.
 * @param policy - resolved confinement policy used to label refusals.
 * @param operations - complete resolved operation plan.
 * @returns refused operations in patch order; any refusal forbids the commit phase.
 */
export async function preflightPatch(
  ctx: Context, files: CallFiles, sandbox: FsSandboxController, exec: ToolExecution, policy: SandboxExecutionPolicy | undefined,
  operations: readonly PlannedOperation[],
): Promise<PatchRefusal[]> {
  const preflight = new Preflight(ctx, files, sandbox, exec, policy)
  const refusals: PatchRefusal[] = []
  for (const operation of operations) {
    const failure = await preflight.check(operation)
    if (failure !== undefined) refusals.push({ operation: operation.record, failure })
  }
  return refusals
}
