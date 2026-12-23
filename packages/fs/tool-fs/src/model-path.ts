/**
 * Display only. The desktop model already knows the requested path. Do not
 * expand it into a local user name or a resolved symlink destination in prose.
 * Authorization, observations and presentation metadata use the real target.
 * @param requested - path the model supplied.
 * @param canonical - resolved target used by other hosts.
 * @returns the path to include in a model-facing reply.
 */
export function modelPath(requested: string, canonical: string): string {
  if (process.env['KERN_DESKTOP'] !== '1') return canonical
  return requested.replace(/[<>\r\n]/gu, char => encodeURIComponent(char))
}
