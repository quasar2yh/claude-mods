import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'neon-cosmos',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 20 }, view: {},
  },
} as const

test('the theme sets with style and sound, and the band shows tokens and limits', async ($, on) => {
  const sets: unknown[] = []
  on('theme.set', (_, e) => {
    sets.push(e)
    return { value: { isDrawn: true, requestId: 'theme' } }
  })
  on('command.register', () => ({ value: { command: 'usage-bar' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('ui.status', () => ({ value: undefined }))
  on('clock.now', () => ({ value: Date.parse('2098-12-31T21:00:00Z') }))
  on('turn.complete', (_, e) => ({ text: e.answer }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(sets.length).toBe(1)
  expect(JSON.stringify(sets[0])).toContain('"sound"')

  await $.session.measure({
    context: { window: 200000, tokens: 84000, percent: 42 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 23.5, resetsAt: '2099-01-01T00:00:00Z' },
      { kind: 'seven_day', percentUsed: 71 },
    ],
    cost: { usd: 1.234 },
    changed: ['context'],
  } as never)
  await $.turn.complete({
    answer: 'hi', durationMs: 10, isAborted: false, turnId: 't1', reason: 'answer',
    usage: { input_tokens: 1200, output_tokens: 3400, cache_read_input_tokens: 50000, cache_creation_input_tokens: 8000, model: 'm' },
  } as never)

  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.find({ type: 'Text', text: /62\.6k/ }))?.text).toBe('62.6k')
    expect(await ui.find({ type: 'Text', text: /5시간 한도/ })).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /7일 한도/ }))).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /71%/ }))).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /초기화 3시간 0분 후/ }))).toBeTruthy()
    expect((await ui.find({ type: 'Text', text: /42%/ }))).toBeTruthy()
    await ui.unmount()
  }
})
