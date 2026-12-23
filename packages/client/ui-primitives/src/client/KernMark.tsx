/** Render the folded K used at launch, in the sidebar and above the composer. */
export function KernMark({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 36 36" fill="none">
      <path d="M3 7 11 2v23L3 30Z" fill="var(--kern-accent)" />
      <path d="M3 32 11 27v3l-8 5Z" fill="var(--kern-accent)" />
      <path d="m12 18 9-9 13 23H24Z" fill="var(--kern-fold)" />
      <path d="M12 18 25 3h10L17 23Z" fill="var(--kern-accent)" />
      <path d="m12 18 5 5 5-5-5-6Z" fill="var(--kern-edge)" />
    </svg>
  )
}
