export type LimitReading = { kind: string; percentUsed: number; resetsAt?: string }

export type UsageSnapshot = {
  contextPercent: number | null
  limits: LimitReading[]
  costUsd: number | null
}

/** Tokens this session has spent, summed from every finished turn. */
export type TokenTotals = { input: number; output: number; cacheRead: number; cacheWrite: number }

declare module 'claude-code' {
  interface PluginState {
    'neon-cosmos': { usage: UsageSnapshot | null; tokens: TokenTotals; isUsageHidden: boolean }
  }
}
