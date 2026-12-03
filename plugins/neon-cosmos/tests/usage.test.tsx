import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

const START = Date.parse('2098-12-31T21:00:00Z')

const BAND = {
  plugin: 'neon-cosmos',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 20 }, view: {},
  },
} as const

const BACKDROP = {
  plugin: 'neon-cosmos',
  component: 'Backdrop',
  props: { scene: 'orrery', plugin: 'neon-cosmos', glass: { blur: 20, tint: '#0b0a08', opacity: 0.62 } },
} as const

/** The engine beneath the mod: a theme that draws, an empty session, commands. */
function world(on: On) {
  const sets: unknown[] = []
  on('theme.set', (_, e) => {
    sets.push(e)
    return { value: { isDrawn: true, requestId: 'theme' } }
  })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('session.state', (_, e) => ({ status: e.status }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.log', () => ({ value: undefined }))
  on('turn.complete', (_, e) => ({ text: e.answer }))

  return sets
}

test('response figures fill the band and the dial, and status follows the session', async ($, on) => {
  const clock = mock.clock(on, { now: START })
  const sets = world(on)
  // An API-key login: no account reads, the response figures alone.
  on('session.authorize', () => ({ value: null }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(sets.length).toBe(1)
  expect(JSON.stringify(sets[0])).toContain('"orrery"')
  expect(JSON.stringify(sets[0])).toContain('"sound"')

  await $.session.measure({
    context: { window: 200000, tokens: 84000, percent: 42 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 23.5, resetsAt: '2099-01-01T00:00:00Z' },
      { kind: 'seven_day', percentUsed: 71 },
    ],
    cost: { usd: 1.234 },
    changed: ['context', 'rateLimits'],
  } as never)
  await $.turn.complete({
    answer: 'hi', durationMs: 10, isAborted: false, turnId: 't1', reason: 'answer',
    usage: { input_tokens: 1200, output_tokens: 3400, cache_read_input_tokens: 50000, cache_creation_input_tokens: 8000, model: 'm' },
  } as never)
  await clock.advance(2000)

  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: '대기' })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /5시간 23\.5%/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /초기화 3시간 0분 후/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /7일 71%/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /컨텍스트 42%/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /토큰 62\.6k/ })).toBeTruthy()
    await ui.unmount()
  }

  const idle = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  const idleSvg = await idle.find({ type: 'Svg' })
  expect(String(idleSvg?.props.alt)).toContain('5시간 한도 23.5% 사용')
  expect(String(idleSvg?.props.source)).toContain('stroke-dasharray')
  await idle.unmount()

  await $.session.state({ status: 'busy' })
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await band.find({ type: 'Text', text: '작업 중' })).toBeTruthy()
  await band.unmount()

  // Busy spins the orrery faster: the scene differs from the idle one.
  const busy = await $.ui.mount({ ...BACKDROP, surface: 'desktop' })
  const busySvg = await busy.find({ type: 'Svg' })
  expect(String(busySvg?.props.alt)).toContain('작업 중')
  expect(busySvg?.props.source).not.toBe(idleSvg?.props.source)
  await busy.unmount()

  // The terminal draws no backdrop of the mod's.
  const term = await $.ui.mount({ ...BACKDROP, surface: 'terminal' })
  expect(await term.find({ type: 'Svg' })).toBeUndefined()
  await term.unmount()
})

test('the account endpoint is read soon after start and then on schedule', async ($, on) => {
  const clock = mock.clock(on, { now: START })
  world(on)
  on('session.authorize', () => ({ value: { kind: 'bearer', handle: 'h' } }))
  const fetches: { url: string; headers: unknown; auth: unknown }[] = []
  let five = 41.27
  on('http.fetch', (_, e) => {
    fetches.push({ url: e.url, headers: e.init?.headers, auth: e.init?.auth })
    return {
      value: {
        status: 200, ok: true, headers: {},
        text: JSON.stringify({
          five_hour: { utilization: Math.round(five), utilization_precise: five, resets_at: '2099-01-01T01:00:00+00:00' },
          seven_day: { utilization: 12, resets_at: '2099-01-05T00:00:00+00:00' },
        }),
      },
    }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(fetches.length).toBe(0)
  await clock.advance(1500)
  expect(fetches.length).toBe(1)
  expect(fetches[0]?.url).toBe('https://api.anthropic.com/api/oauth/usage')
  expect(fetches[0]?.auth).toBe('h')
  expect(JSON.stringify(fetches[0]?.headers)).toContain('oauth-2025-04-20')

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /5시간 41\.3%/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /초기화 4시간 0분 후/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /7일 12%/ })).toBeTruthy()
  await ui.unmount()

  // Idle: about once a minute, not on every 15-second tick.
  await clock.advance(30_000)
  expect(fetches.length).toBe(1)
  five = 44.9
  await clock.advance(31_000)
  expect(fetches.length).toBe(2)

  // Busy: every 30 seconds.
  await $.session.state({ status: 'busy' })
  await clock.advance(61_000)
  expect(fetches.length).toBeGreaterThanOrEqual(4)

  const later = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await later.find({ type: 'Text', text: /5시간 44\.9%/ })).toBeTruthy()
  await later.unmount()

  // A turn that ends reads again about a second later, off schedule.
  const before = fetches.length
  await $.session.state({ status: 'idle' })
  await clock.advance(1500)
  expect(fetches.length).toBe(before + 1)
})

test('a failing endpoint leaves the response figures in place', async ($, on) => {
  const clock = mock.clock(on, { now: START })
  world(on)
  on('session.authorize', () => ({ value: { kind: 'bearer', handle: 'h' } }))
  on('http.fetch', () => ({ value: { status: 404, ok: false, headers: {}, text: '' } }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.session.measure({
    context: { window: 200000, tokens: 1000, percent: 1 },
    rateLimits: [{ kind: 'five_hour', percentUsed: 64, resetsAt: '2098-12-31T23:30:00Z' }],
    changed: ['rateLimits'],
  } as never)
  await clock.advance(10 * 60_000)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const five = await ui.find({ type: 'Text', text: /5시간 64%/ })
  expect(five).toBeTruthy()
  // 60% and up turns amber.
  expect(five?.props.color).toBe('#f0c27a')
  await ui.unmount()

  const out = await $.command.run({ command: 'usage-clock', args: '' } as never)
  expect(JSON.stringify(out)).toContain('5시간 한도: 64%')
})
