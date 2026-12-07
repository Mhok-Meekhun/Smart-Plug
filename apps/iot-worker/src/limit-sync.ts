export function canSyncCurrentLimit(status: string | null, revision: number, boot: number | undefined, baseline: number | undefined): boolean {
  return status !== "DISARMED" || (boot != null && boot > 0 && baseline != null && revision > baseline);
}
