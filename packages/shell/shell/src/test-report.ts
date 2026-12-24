/** Evidence from foreground test output. No command execution or change to shell status. */
import type { ShellRunResult } from './types.ts'

type Finished = Pick<ShellRunResult, 'exitCode' | 'timedOut' | 'stdout' | 'stderr' | 'sandbox'> & {
  signal: string | null
  stopped?: string
  aborted?: boolean
}

function pytestFailure(text: string): boolean {
  return /^=+ short test summary info =+\r?$/mu.test(text) && /^(?:FAILED|ERROR) \S/mu.test(text)
}

// Only paired runner signatures. Quoted errors and arbitrary "failed" lines are common in build logs.
function failureKind(text: string): 'assertion' | 'other' | undefined {
  if (!text) return undefined
  if (pytestFailure(text)) {
    return /^FAILED \S/mu.test(text) && /^E[ \t]+(?:assert[ \t]|AssertionError\b)/mu.test(text) ? 'assertion' : 'other'
  }
  if (/^(?:#|ℹ) tests \d+\r?$/mu.test(text) && /^(?:#|ℹ) fail [1-9]\d*\r?$/mu.test(text)) {
    return /^[ \t]+code: 'ERR_ASSERTION',?\r?$/mu.test(text) ? 'assertion' : 'other'
  }
  if (/^Ran \d+ tests? in [\d.]+s\r?$/mu.test(text) && /^FAILED \((?:failures|errors)=[1-9]/mu.test(text)) {
    return /^FAILED \(failures=[1-9]/mu.test(text) && /^AssertionError(?:[:\r]|$)/mu.test(text) ? 'assertion' : 'other'
  }
  if (/^test result: FAILED\. \d+ passed; [1-9]\d* failed;/mu.test(text)) {
    return /^assertion (?:`[^\r\n]+` )?failed\b/mu.test(text) ? 'assertion' : 'other'
  }
  return undefined
}

// Keep all test names, local values before the frames, exceptions and assertion diffs.
// Compress only entire, byte-identical frame sequences *within* one stdout, never across calls.
function pytestFrames(text: string): { output: string; deniedTemp: boolean } {
  const lines = text.split(/(?<=\n)/u)
  const first = new Map<string, { index: number; label?: number }>()
  let active = false
  let setup = false
  let deniedTemp = false
  let start = -1
  let labels = 0
  for (const [i, line] of lines.entries()) {
    if (line.startsWith('___') || line.startsWith('===') || line.startsWith('---')) {
      active = /^_{3,} /u.test(line) && line.trimEnd().endsWith('___')
      setup = active && line.includes(' ERROR at setup of ')
      start = -1
      continue
    }
    if (!active) continue
    if (!/^E\s/u.test(line)) {
      if (start < 0 && /^(?: {4}|> )/u.test(line)) start = i
      continue
    }
    active = false
    if (start < 0) continue
    const frames = lines.slice(start, i).join('')
    if (!/\.py:\d+: /u.test(frames)) continue
    if (setup && /_pytest[\\/]tmpdir\.py:\d+: in getbasetemp/u.test(frames)
      && /^E\s+PermissionError: \[(?:WinError 5|Errno 13)\]/u.test(line)) deniedTemp = true
    if (frames.length < 512) continue
    const prior = first.get(frames)
    if (!prior) {
      first.set(frames, { index: start })
      continue
    }
    if (!prior.label) {
      prior.label = ++labels
      lines[prior.index] = '[Kern++ pytest frames ' + String(prior.label) + ']\n' + frames + '[Kern++ end frames ' + String(prior.label) + ']\n'
      lines.fill('', prior.index + 1, prior.index + i - start)
    }
    lines[start] = '[Kern++ same pytest frames ' + String(prior.label) + ']\n'
    lines.fill('', start + 1, i)
  }
  return { output: labels ? lines.join('') : text, deniedTemp }
}

/**
 * Surface mixed test outcomes without interpreting a log as authorization or a command.
 * @param result - finished foreground run, including its original streams.
 * @returns optional replacement stdout and a fixed advisory. Unavailable for partial runs.
 */
export function inspectTestReport(result: Finished): { stdout?: string; notice?: string } {
  const { stdout, stderr } = result
  if (result.timedOut || result.aborted || result.signal !== null || result.stopped !== undefined || result.exitCode === null
    || stdout.truncated || stderr.truncated || result.sandbox?.runnerFailed
    || stdout.text.includes('[Kern++') || stderr.text.includes('[Kern++')) return {}
  const notes: string[] = []
  const out = failureKind(stdout.text)
  const err = failureKind(stderr.text)
  if (result.exitCode === 0 && (out || err)) {
    notes.push('Test failures reported despite shell exit 0. Check each test run separately. A later command can mask an earlier failure.')
  }
  if (out === 'assertion' || err === 'assertion') {
    notes.push('Before changing an assertion, verify the expected behavior against the requirement or an independent example. Compare equivalent cases and check for unintended effects.')
  }
  const report = out && pytestFailure(stdout.text) ? pytestFrames(stdout.text) : undefined
  if (report?.deniedTemp && result.sandbox?.mode === 'workspace-write') {
    notes.push('Access denied during pytest temporary directory setup. Separate setup errors from failed assertions. Check unaffected cases and report blocked tests. Do not change permissions.')
  }
  return {
    ...report && report.output !== stdout.text ? { stdout: report.output } : {},
    ...notes.length ? { notice: '[Kern++: ' + notes.join(' ') + ']' } : {},
  }
}
