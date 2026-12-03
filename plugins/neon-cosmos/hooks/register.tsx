import { atom, read, update } from 'claude-code'
import type {
  EngineInterface,
  Register,
  SessionMeasureInput,
  SessionUsage,
  ThemeSetArgs,
  ThemeSound,
  ThemeStyle,
  Timer,
} from 'claude-code'

import type { LimitReading, LiveLimits, TokenTotals, UsageSnapshot, WorkStatus } from '../types'
import { makeColors } from './make-colors.js'
import { HEAT, buildScene, heatOf } from './scene'

// ── Colors: lacquer-black surfaces, a gold accent, lapis and ember beside it ──
const { theme, problems } = makeColors({
  label: 'Orrery',
  only: 'dark',
  roles: { accent: '#c9a45c', danger: '#d9675a', success: '#8fb894', warning: '#e08a4a', pro: '#8fabd4' },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#0b0a08',
        'surface-1': '#13110d',
        'surface-2': '#1a1712',
        'surface-3': '#201c16',
        'text-primary': '#efe6d2',
        'text-secondary': '#cdbf9f',
        'text-muted': '#a39678',
      },
    },
    git: { added: '#8fb894', removed: '#d9675a', modified: '#8fabd4' },
  },
})

// ── Messages: quiet, near-solid panels; the art lives in the backdrop ──
const STYLE: ThemeStyle = {
  Text: { fontFamily: ['sans'], fontSize: 15, lineHeight: 26 },
  Heading: { fontFamily: ['serif'], color: '#e8d3a2', fontWeight: 'semibold', letterSpacing: 0.5 },
  UserMessage: {
    color: '#f1e9d8',
    backgroundColor: '#1b1813',
    borderColor: '#c9a45c38',
    borderWidth: 1,
    radius: 8,
    paddingX: 18,
    paddingY: 12,
  },
  AssistantMessage: { color: '#e6dcc6', backgroundColor: '#0d0c09eb', radius: 8, paddingX: 24, paddingY: 18 },
  ToolUse: { color: '#b9ad92', fontFamily: ['code'], backgroundColor: '#0d0c09e0', radius: 6, paddingX: 12 },
}

// ── Sound: a low drone under a music box that plays now and then; bell cues ──
const SOUND: ThemeSound = {
  ambience: {
    layers: [
      { wave: 'sine', notes: ['D2', 'A2'], drone: true, gain: 0.1, filter: { type: 'lowpass', hz: 420, to: 640 } },
      { wave: 'pink', drone: true, gain: 0.03, filter: { type: 'lowpass', hz: 500 } },
      { wave: 'bell', notes: ['D5', 'E5', 'F#5', 'A5', 'B5', 'D6'], scatter: 0.08, gain: 0.06, release: 3, pan: -0.25 },
    ],
    reverb: 0.55,
  },
  cues: {
    send: { layers: [{ wave: 'bell', notes: ['A5', 'D6'], step: 0.07, gain: 0.12, release: 0.6 }], reverb: 0.3 },
    tool: { layers: [{ wave: 'triangle', notes: ['D7'], gain: 0.05, release: 0.04 }] },
    done: { layers: [{ wave: 'bell', notes: ['D5', 'F#5', 'A5', 'D6'], step: 0.09, gain: 0.15, release: 1.2 }], reverb: 0.45 },
    ask: { layers: [{ wave: 'bell', notes: ['A5', 'E6'], step: 0.14, gain: 0.14, release: 0.8 }] },
    error: { layers: [{ wave: 'sine', notes: ['D3'], glide: -5, gain: 0.12, release: 0.5, filter: { type: 'lowpass', hz: 800 } }] },
    compact: { layers: [{ wave: 'pink', gain: 0.08, attack: 0.25, release: 0.7, filter: { type: 'bandpass', hz: 900, to: 260 } }] },
    click: { layers: [{ wave: 'bell', notes: ['D5', 'A5', 'D6', 'F#6'], gain: 0.12, release: 1.4 }] },
  },
}

const SCENE = 'orrery'
const BASE: ThemeSetArgs = {
  colors: theme,
  backdrop: { scene: SCENE, glass: { blur: 20, tint: '#0b0a08', opacity: 0.62 } },
}

// ── State ──
const usage = atom({ plugin: 'neon-cosmos', key: 'usage' } as const, null)
const live = atom({ plugin: 'neon-cosmos', key: 'live' } as const, null)
const status = atom({ plugin: 'neon-cosmos', key: 'status' } as const, 'idle')
const tick = atom({ plugin: 'neon-cosmos', key: 'tick' } as const, 0)
const tokens = atom({ plugin: 'neon-cosmos', key: 'tokens' } as const, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })
const isUsageHidden = atom({ plugin: 'neon-cosmos', key: 'isUsageHidden' } as const, false)

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000
/** The account usage endpoint the app's own usage screen reads. */
const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage'
const TICK_MS = 15_000
/** How soon after a turn ends, or a response's figure moves, the endpoint is read. */
const SOON_MS = 1200
const POLL_MS: Record<WorkStatus, number> = { busy: 30_000, waiting: 60_000, idle: 60_000 }
/** How long a read of the endpoint outranks the figures responses carry. */
const LIVE_FRESH_MS = 3 * 60_000

const STATUS_LABEL: Record<WorkStatus, string> = { idle: '대기', busy: '작업 중', waiting: '확인 필요' }
const STATUS_COLOR: Record<WorkStatus, string> = { idle: '#8f846c', busy: '#e2c27f', waiting: '#e4884f' }

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

function percent(p: number): string {
  return `${Math.round(p * 10) / 10}%`
}

/** "3시간 12분 후" / "2일 5시간 후" until an ISO time. */
function until(iso: string | undefined, now: number): string | null {
  if (iso === undefined) return null
  const ms = Date.parse(iso) - now
  if (!Number.isFinite(ms) || ms <= 0) return null
  const mins = Math.max(1, Math.round(ms / 60_000))
  const d = Math.floor(mins / 1440)
  const h = Math.floor((mins % 1440) / 60)
  const m = mins % 60
  if (d > 0) return `${d}일 ${h}시간 후`
  if (h > 0) return `${h}시간 ${m}분 후`
  return `${m}분 후`
}

function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  return s < 60 ? `${s}초 전` : `${Math.round(s / 60)}분 전`
}

function snapshot(u: Pick<SessionUsage, 'context' | 'rateLimits' | 'cost'> | SessionMeasureInput, at: number): UsageSnapshot {
  return {
    contextPercent: u.context.percent ?? null,
    limits: u.rateLimits.map((l): LimitReading => ({ kind: l.kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt })),
    costUsd: u.cost?.usd ?? null,
    at,
  }
}

/** One window of the usage endpoint's answer, or null where it has no figure. */
export function readWindow(kind: string, raw: unknown): LimitReading | null {
  if (typeof raw !== 'object' || raw === null) return null
  const w = raw as Record<string, unknown>
  const value = typeof w.utilization_precise === 'number' ? w.utilization_precise : w.utilization
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return {
    kind,
    percentUsed: Math.round(value * 10) / 10,
    resetsAt: typeof w.resets_at === 'string' ? w.resets_at : undefined,
  }
}

type Limits = { five: LimitReading | null; seven: LimitReading | null }

/** The freshest 5-hour and 7-day readings: the endpoint's while recent, else the last response's. */
function pickLimits(snap: UsageSnapshot | null, liveVal: LiveLimits | null, liveOkAt: number, now: number): Limits {
  const fromSnap = (kind: string) => snap?.limits.find(l => l.kind === kind) ?? null
  const isLiveFresh = liveVal !== null && now - liveOkAt < LIVE_FRESH_MS
  const isSnapNewer = (snap?.at ?? 0) > (liveVal?.at ?? 0)
  const pick = (kind: string, fromLive: LimitReading | null) => {
    const resp = fromSnap(kind)
    if (isLiveFresh && fromLive !== null) return fromLive
    if (resp !== null && (isSnapNewer || fromLive === null)) return resp
    return fromLive ?? resp
  }

  return { five: pick('five_hour', liveVal?.fiveHour ?? null), seven: pick('seven_day', liveVal?.sevenDay ?? null) }
}

function elapsedOf(five: LimitReading | null, now: number): number | null {
  if (five?.resetsAt === undefined) return null
  const left = Date.parse(five.resetsAt) - now
  if (!Number.isFinite(left)) return null
  return Math.max(0, Math.min(1, 1 - left / FIVE_HOURS_MS))
}

function sameReading(a: LimitReading | null, b: LimitReading | null): boolean {
  return a?.percentUsed === b?.percentUsed && a?.resetsAt?.slice(0, 16) === b?.resetsAt?.slice(0, 16)
}

// The poller's own bookkeeping: module variables start over at each load, as the timers do.
const poller = { okAt: 0, dueAt: 0, failures: 0, isOff: false, isInFlight: false, note: '아직 조회 전' }
let timer: Timer | null = null
let planned: Timer | null = null

/**
 * Reads the account's 5-hour and 7-day figures, then plans the next read:
 * 30 s while a turn runs, 60 s otherwise, longer after a refusal.
 */
async function poll($: EngineInterface): Promise<void> {
  if (poller.isOff || poller.isInFlight) return
  poller.isInFlight = true
  const now = await $.clock.now()
  let wait = POLL_MS.idle
  try {
    wait = POLL_MS[await read($, status)]
    const auth = await $.session.authorize()
    if (auth === null || auth.kind !== 'bearer') {
      poller.isOff = true
      poller.note = '구독 로그인이 아니라 응답에 실린 수치만 써요'
      return
    }
    const res = await $.http.fetch(USAGE_URL, {
      auth: auth.handle,
      headers: { 'anthropic-beta': 'oauth-2025-04-20' },
      timeoutMs: 10_000,
    })
    if (!res.ok) {
      poller.failures += 1
      poller.note = `조회 실패 (HTTP ${res.status})`
      wait = res.status === 429 ? 5 * 60_000 : 2 * 60_000
      if ([401, 403, 404].includes(res.status) && poller.failures >= 3) poller.isOff = true
      return
    }
    const body = JSON.parse(res.text) as Record<string, unknown>
    const five = readWindow('five_hour', body.five_hour)
    const seven = readWindow('seven_day', body.seven_day)
    if (five === null && seven === null) {
      poller.failures += 1
      poller.note = '조회 응답에 5시간 수치가 없어요'
      if (poller.failures >= 3) poller.isOff = true
      return
    }
    poller.failures = 0
    poller.okAt = now
    poller.note = '계정 사용량 조회'
    const prev = await read($, live)
    if (prev === null || !sameReading(prev.fiveHour, five) || !sameReading(prev.sevenDay, seven)) {
      await update($, live, (): LiveLimits => ({ fiveHour: five, sevenDay: seven, at: now }))
    }
  } catch (error) {
    poller.failures += 1
    poller.note = `조회 실패 (${String(error).slice(0, 80)})`
    wait = 2 * 60_000
  } finally {
    poller.isInFlight = false
    pollIn($, wait, now)
  }
}

/** Plans the next read `ms` from `now`, in place of the one planned. */
function pollIn($: EngineInterface, ms: number, now: number): void {
  planned?.cancel()
  planned = null
  if (poller.isOff) return
  poller.dueAt = now + ms
  planned = $.clock.after(ms, () => {
    void poll($)
  })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))
    if (unpainted !== undefined) {
      $.ui.toast(unpainted)
    }

    let set
    try {
      set = await $.theme.set({ ...BASE, style: STYLE, sound: SOUND })
    } catch (error) {
      // An older build without style or sound: keep the colors and the scene.
      $.ui.log(String(error))
      set = await $.theme.set(BASE)
    }
    if (!set.isDrawn) {
      $.ui.status(set.reason)
    }

    $.command.register({ name: 'usage-bar', description: '사용량 줄 보이기/숨기기' })
    $.command.register({ name: 'usage-clock', description: '천구의 시계가 5시간 한도를 언제 어디서 읽는지 보기' })

    const result = await next(e)
    const now = await $.clock.now()
    const snap = snapshot(await $.session.usage(), now)
    await update($, usage, () => snap)
    await update($, tick, () => now)

    timer?.cancel()
    timer = $.clock.every(TICK_MS, async () => {
      const t = await $.clock.now()
      // The hand and the countdown move once a minute.
      if (Math.floor(t / 60_000) !== Math.floor((await read($, tick)) / 60_000)) {
        await update($, tick, () => t)
      }
    })
    pollIn($, SOON_MS, now)

    return result
  })

  // What the session is doing: the scene and the band follow it.
  on('session.state', async ($, e, next) => {
    const st: WorkStatus = e.status
    const prev = await read($, status)
    if (prev !== st) {
      await update($, status, () => st)
      const now = await $.clock.now()
      if (st === 'idle') {
        // A turn just ended: read what it spent.
        pollIn($, SOON_MS, now)
      } else if (st === 'busy' && poller.dueAt - now > POLL_MS.busy) {
        // Work started: read on the busy schedule from here.
        pollIn($, POLL_MS.busy, now)
      }
    }

    return next(e)
  })

  // Figures each response carries: context, the limit windows, cost.
  on('session.measure', async ($, e, next) => {
    const now = await $.clock.now()
    const snap = snapshot(e, now)
    await update($, usage, () => snap)
    // The response's own figure moved a whole point: read the precise one.
    if (e.changed.includes('rateLimits')) pollIn($, SOON_MS, now)

    return next(e)
  })

  // Session tokens: every finished turn's requests, subagents' included.
  on('turn.complete', async ($, e, next) => {
    const u = e.usage
    if (u !== undefined) {
      await update($, tokens, (t): TokenTotals => ({
        input: t.input + u.input_tokens,
        output: t.output + u.output_tokens,
        cacheRead: t.cacheRead + u.cache_read_input_tokens,
        cacheWrite: t.cacheWrite + (u.cache_creation_input_tokens ?? 0),
      }))
    }

    return next(e)
  })

  on('command.run', { command: 'usage-bar' }, async ($, e, next) => {
    const hidden = await update($, isUsageHidden, v => !v)

    return { text: hidden ? '사용량 줄을 숨겼어요. /usage-bar 로 다시 켤 수 있어요.' : '사용량 줄을 다시 보여 줘요.' }
  })

  on('command.run', { command: 'usage-clock' }, async ($, e, next) => {
    const now = await $.clock.now()
    const [snap, liveVal] = [await read($, usage), await read($, live)]
    const { five } = pickLimits(snap, liveVal, poller.okAt, now)
    const lines = [
      five === null ? '5시간 한도: 아직 수치가 없어요.' : `5시간 한도: ${percent(five.percentUsed)}, 초기화 ${until(five.resetsAt, now) ?? '–'}`,
      poller.isOff
        ? `계정 조회: 꺼짐 (${poller.note}). Claude 응답이 올 때마다 갱신돼요.`
        : `계정 조회: ${POLL_MS.busy / 1000}초(작업 중) / ${POLL_MS.idle / 1000}초(대기)마다, 응답·턴 종료 직후에도 한 번 더. ` +
          `마지막 성공 ${poller.okAt === 0 ? '없음' : ago(now - poller.okAt)} · ${poller.note}`,
      '시계 바늘과 남은 시간은 1분마다 움직여요.',
    ]

    return { text: lines.join('\n') }
  })

  // The orrery, drawn for the session's status and the 5-hour window.
  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.scene !== SCENE) {
      return next(e)
    }
    const [snap, liveVal, st] = [await read($, usage), await read($, live), await read($, status)]
    await read($, tick)
    const now = await $.clock.now()
    const { five } = pickLimits(snap, liveVal, poller.okAt, now)
    const { Svg } = $.ui.resolve(e)
    const used = five === null ? '5시간 한도 수치 없음' : `5시간 한도 ${percent(five.percentUsed)} 사용`
    const source = buildScene({ status: st, usage: five?.percentUsed ?? null, elapsed: elapsedOf(five, now), now })

    return <Svg source={source} alt={`금빛 성도와 천구의 시계. ${STATUS_LABEL[st]}, ${used}`} />
  })

  // One quiet line above the prompt: status, the two limits, context and tokens.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || (await read($, isUsageHidden))) {
      return next(e)
    }
    const [snap, liveVal, st, t] = [await read($, usage), await read($, live), await read($, status), await read($, tokens)]
    await read($, tick)
    const now = await $.clock.now()
    const { five, seven } = pickLimits(snap, liveVal, poller.okAt, now)
    const total = t.input + t.output + t.cacheRead + t.cacheWrite
    const ctx = snap?.contextPercent ?? null
    const reset = until(five?.resetsAt, now)
    const { Box, Text } = $.ui.resolve(e)
    const sep = <Text color="#5e5543">·</Text>

    return (
      <Box flexDirection="row" gap={1} paddingX={1}>
        <Text color={STATUS_COLOR[st]}>●</Text>
        <Text color="#cdbf9f">{STATUS_LABEL[st]}</Text>
        {sep}
        {five === null ? (
          <Text color="#8f846c">5시간 –</Text>
        ) : (
          <Text color={HEAT[heatOf(five.percentUsed)].mark}>5시간 {percent(five.percentUsed)}</Text>
        )}
        {reset !== null && <Text color="#8f846c">초기화 {reset}</Text>}
        {seven !== null && sep}
        {seven !== null && <Text color="#a39678">7일 {percent(seven.percentUsed)}</Text>}
        {ctx !== null && sep}
        {ctx !== null && <Text color="#a39678">컨텍스트 {ctx}%</Text>}
        {total > 0 && sep}
        {total > 0 && <Text color="#a39678">토큰 {compact(total)}</Text>}
      </Box>
    )
  })
}
