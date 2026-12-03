import { atom, read, update } from 'claude-code'
import type { Register, SessionMeasureInput, SessionUsage, ThemeSetArgs, ThemeSound, ThemeStyle } from 'claude-code'

import type { LimitReading, TokenTotals, UsageSnapshot } from '../types'
import { makeColors } from './make-colors.js'
import { SCENE } from './scene'

// ── Colors: deep-space indigo surfaces, neon magenta / cyan / mint roles ──
const { theme, problems } = makeColors({
  label: 'Neon Cosmos',
  only: 'dark',
  roles: { accent: '#ff2bd6', danger: '#ff4d6d', success: '#39ffb0', warning: '#ffc23d', pro: '#00e5ff' },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#07061a',
        'surface-1': '#0e0c26',
        'surface-2': '#151233',
        'surface-3': '#1b1740',
        'text-primary': '#eef0ff',
        'text-secondary': '#c3c6f0',
        'text-muted': '#9b9ed4',
      },
    },
    git: { added: '#39ffb0', removed: '#ff4d6d', modified: '#00e5ff' },
  },
})

// ── Message style: glassy neon panels, solid enough to keep words readable ──
const STYLE: ThemeStyle = {
  Text: { fontFamily: ['sans'], lineHeight: 24 },
  Heading: { color: '#7df9ff', fontWeight: 'semibold', letterSpacing: 1 },
  UserMessage: {
    color: '#fde9ff',
    backgroundColor: '#22103d',
    borderColor: '#ff2bd6',
    borderWidth: 1,
    radius: [14, 14, 2, 14],
    paddingX: 14,
    paddingY: 10,
    shadow: { y: 0, blur: 14, color: '#ff2bd666' },
  },
  AssistantMessage: {
    color: '#eef0ff',
    backgroundColor: '#0e0c26',
    borderColor: '#00e5ff88',
    borderWidth: 1,
    radius: [2, 14, 14, 14],
    paddingX: 16,
    paddingY: 12,
    shadow: { y: 0, blur: 12, color: '#00e5ff33' },
  },
  ToolUse: { color: '#9ff6ff', fontFamily: ['code'], backgroundColor: '#0b0a22', borderColor: '#2a2660', radius: 6, paddingX: 8 },
}

// ── Sound: a low synth pad, sparse star chimes, short synth cues ──
const SOUND: ThemeSound = {
  ambience: {
    layers: [
      { wave: 'saw', notes: ['A1', 'E2'], drone: true, gain: 0.12, filter: { type: 'lowpass', hz: 260, to: 520 } },
      { wave: 'pink', drone: true, gain: 0.05, filter: { type: 'lowpass', hz: 700 } },
      { wave: 'bell', notes: ['A5', 'C6', 'E6', 'G6'], scatter: 0.12, gain: 0.08, release: 2.5, pan: 0.3 },
    ],
    reverb: 0.5,
  },
  cues: {
    send: { layers: [{ wave: 'square', notes: ['A4', 'E5'], step: 0.06, gain: 0.15, release: 0.15, filter: { type: 'lowpass', hz: 2400 } }] },
    tool: { layers: [{ wave: 'triangle', notes: ['E6'], gain: 0.07, release: 0.06 }] },
    done: { layers: [{ wave: 'bell', notes: ['A5', 'C#6', 'E6'], step: 0.08, gain: 0.18, release: 0.8 }], reverb: 0.4 },
    ask: { layers: [{ wave: 'sine', notes: ['E5', 'B5'], step: 0.12, gain: 0.18, release: 0.3 }] },
    error: { layers: [{ wave: 'saw', notes: ['A3'], glide: -7, gain: 0.12, release: 0.4, filter: { type: 'lowpass', hz: 900 } }] },
    compact: { layers: [{ wave: 'pink', gain: 0.1, attack: 0.2, release: 0.6, filter: { type: 'bandpass', hz: 1200, to: 300 } }] },
    click: { layers: [{ wave: 'bell', notes: ['A4', 'C5', 'E5', 'G5', 'A5', 'C6'], gain: 0.15, release: 1 }] },
  },
}

const BASE: ThemeSetArgs = {
  colors: theme,
  backdrop: { scene: 'neon-cosmos', glass: { blur: 18, tint: '#07061a', opacity: 0.55 } },
}

// ── Usage band state ──
const usage = atom({ plugin: 'neon-cosmos', key: 'usage' } as const, null)
const tokens = atom({ plugin: 'neon-cosmos', key: 'tokens' } as const, { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 })
const isUsageHidden = atom({ plugin: 'neon-cosmos', key: 'isUsageHidden' } as const, false)

const LIMIT_NAMES: Record<string, string> = { five_hour: '5시간 한도', seven_day: '7일 한도', spend_limit: '지출 한도' }

function bar(percent: number): string {
  const filled = Math.max(0, Math.min(8, Math.round(percent / 12.5)))
  return '▰'.repeat(filled) + '▱'.repeat(8 - filled)
}

function heat(percent: number): string {
  if (percent >= 85) return '#ff4d6d'
  if (percent >= 60) return '#ffc23d'
  return '#39ffb0'
}

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

/** "3시간 12분 후" / "2일 5시간 후" until an ISO time, from now in ms. */
function until(iso: string | undefined, now: number): string | null {
  if (iso === undefined) return null
  const ms = Date.parse(iso) - now
  if (!Number.isFinite(ms) || ms <= 0) return null
  const mins = Math.round(ms / 60_000)
  const d = Math.floor(mins / 1440)
  const h = Math.floor((mins % 1440) / 60)
  const m = mins % 60
  if (d > 0) return `${d}일 ${h}시간 후`
  if (h > 0) return `${h}시간 ${m}분 후`
  return `${m}분 후`
}

function snapshot(u: Pick<SessionUsage, 'context' | 'rateLimits' | 'cost'> | SessionMeasureInput): UsageSnapshot {
  return {
    contextPercent: u.context.percent ?? null,
    limits: u.rateLimits.map((l): LimitReading => ({ kind: l.kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt })),
    costUsd: u.cost?.usd ?? null,
  }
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
      // An older build without style/sound: keep colors and backdrop.
      $.ui.log(String(error))
      set = await $.theme.set(BASE)
    }
    if (!set.isDrawn) {
      $.ui.status(set.reason)
    }

    $.command.register({ name: 'usage-bar', description: '네온 사용량 바 보이기/숨기기' })

    const result = await next(e)
    const snap = snapshot(await $.session.usage())
    await update($, usage, () => snap)

    return result
  })

  // Live figures: context, rate-limit windows and cost, whenever they change.
  on('session.measure', async ($, e, next) => {
    const snap = snapshot(e)
    await update($, usage, () => snap)
    const ctx = snap.contextPercent === null ? '–' : `${snap.contextPercent}%`
    $.ui.status(`◆ ctx ${ctx}`)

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

    return { text: hidden ? '사용량 바를 숨겼어요. /usage-bar 로 다시 켤 수 있어요.' : '사용량 바를 다시 표시해요.' }
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.scene !== 'neon-cosmos') {
      return next(e)
    }
    const { Svg } = $.ui.resolve(e)

    return <Svg source={SCENE} alt="네온 행성과 별이 반짝이는 사이버펑크 우주, 아래로 흐르는 네온 격자" />
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const snap = await read($, usage)
    if (e.props.hasSurvey || snap === null || (await read($, isUsageHidden))) {
      return next(e)
    }
    const t = await read($, tokens)
    const now = await $.clock.now()
    const total = t.input + t.output + t.cacheRead + t.cacheWrite
    const ctx = snap.contextPercent
    const { Box, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column" paddingX={1} borderStyle="round" borderColor="#ff2bd6">
        <Box flexDirection="row" gap={2}>
          <Text color="#ff2bd6" bold>◆ 세션 토큰</Text>
          <Text color="#7df9ff">{compact(total)}</Text>
          <Text color="#9b9ed4">
            입력 {compact(t.input)} · 출력 {compact(t.output)} · 캐시 읽기 {compact(t.cacheRead)} · 캐시 쓰기 {compact(t.cacheWrite)}
          </Text>
        </Box>
        <Box flexDirection="row" gap={2}>
          <Text>
            <Text color="#9b9ed4">컨텍스트 </Text>
            {ctx === null ? <Text color="#9b9ed4">–</Text> : <Text color={heat(ctx)}>{bar(ctx)} {ctx}%</Text>}
          </Text>
          {snap.costUsd !== null && <Text color="#7df9ff">≈${snap.costUsd.toFixed(2)} (추정)</Text>}
        </Box>
        {snap.limits.length === 0 ? (
          <Text color="#9b9ed4">5시간 · 7일 한도: 첫 응답 후 표시돼요 (구독 요금제에서만 제공)</Text>
        ) : (
          snap.limits.map(l => {
            const reset = until(l.resetsAt, now)

            return (
              <Box key={l.kind} flexDirection="row" gap={2}>
                <Text color="#9b9ed4">{LIMIT_NAMES[l.kind] ?? l.kind}</Text>
                <Text color={heat(l.percentUsed)}>{bar(l.percentUsed)} {l.percentUsed}%</Text>
                {reset !== null && <Text color="#6f72a8">초기화 {reset}</Text>}
              </Box>
            )
          })
        )}
      </Box>
    )
  })
}
