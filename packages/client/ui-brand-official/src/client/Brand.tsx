import { BrandWordmark, FishLogo } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SidebarBrandMarkOwnerProps } from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Render the official mark with the presentation requested by its host surface.
 * @param props - Host-supplied mark presentation.
 * @returns the official whale mark.
 */
export function OfficialBrandMark({ size }: SidebarBrandMarkOwnerProps) {
  return <FishLogo size={size} />
}

/**
 * Render the official name artwork without its independently slotted mark.
 * @returns the official name wordmark.
 */
export function OfficialBrandName() {
  return <BrandWordmark includeMark={false} />
}

/** The same folded K is used in the navigation rail and the blank composer. */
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
