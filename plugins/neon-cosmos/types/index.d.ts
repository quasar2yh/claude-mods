export type LimitReading = { kind: string; percentUsed: number; resetsAt?: string }

/** The figures the engine pushes after each response (`session.measure`). */
export type UsageSnapshot = {
  contextPercent: number | null
  limits: LimitReading[]
  costUsd: number | null
  /** When it was taken, in ms; absent on a value an earlier version stored. */
  at?: number
}

/** The account's own limits, read from the usage endpoint between responses. */
export type LiveLimits = {
  fiveHour: LimitReading | null
  sevenDay: LimitReading | null
  /** When it was read, in ms. */
  at: number
}

/** What the session is doing, as `session.state` says. */
export type WorkStatus = 'idle' | 'busy' | 'waiting'

/** Tokens this session has spent, summed from every finished turn. */
export type TokenTotals = { input: number; output: number; cacheRead: number; cacheWrite: number }

declare module 'claude-code' {
  interface PluginState {
    'neon-cosmos': {
      usage: UsageSnapshot | null
      live: LiveLimits | null
      status: WorkStatus
      /** The clock's last tick, in ms: redraws the hand and the countdown. */
      tick: number
      tokens: TokenTotals
      isUsageHidden: boolean
    }
  }
}
