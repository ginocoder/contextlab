export interface BundleEntry {
  file: string
  gzip: number
}
export interface BundleReport {
  shell: BundleEntry[]
  lazy: BundleEntry[]
  shellGzip: number
  lazyGzip: number
  budget: number
  findings: string[]
  errors: string[]
}
export const SHELL_BUDGET_BYTES: number
export const SECRET_NEEDLES: string[]
export function buildProduction(options?: { outDir?: string; rootBase?: boolean }): string
export function checkBundle(dist?: string, budget?: number): BundleReport
export function formatReport(report: BundleReport): string
