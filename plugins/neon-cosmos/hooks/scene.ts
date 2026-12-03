// Orrery backdrop: a gold star chart turning around an astronomical clock pinned to
// the right edge. The clock's outer arc is the 5-hour limit, its thin hand the time
// gone in that window, and the orrery inside it answers what the session is doing:
// slow while idle, quick with a sweeping light while busy, still with an ember ring
// while it waits on the person.
//
// Every moving part is drawn at the phase the wall clock gives it, so a redraw picks
// up where the last one left off, and with motion turned off each part rests there.

export type SceneStatus = 'idle' | 'busy' | 'waiting'

export type SceneArgs = {
  status: SceneStatus
  /** How much of the 5-hour window is used, 0 to 100, or null before a reading. */
  usage: number | null
  /** How much of the 5-hour window has gone by, 0 to 1, or null with no reset time. */
  elapsed: number | null
  /** Milliseconds since the epoch. */
  now: number
}

const W = 1600
const H = 960
const SB = 260
const CX = 1392
const CY = 316
const GOLD = '#c9a45c'
const ARC_R = 138
const ARC_C = 2 * Math.PI * ARC_R

export const HEAT = {
  ok: { arc: GOLD, mark: '#e2c27f' },
  warm: { arc: '#e0a24a', mark: '#f0c27a' },
  hot: { arc: '#e46a4b', mark: '#f29a7c' },
} as const

export function heatOf(percent: number): keyof typeof HEAT {
  if (percent >= 85) return 'hot'
  if (percent >= 60) return 'warm'
  return 'ok'
}

function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function gauss(rand: () => number): number {
  let u = 0
  while (u === 0) u = rand()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand())
}

const f = (x: number): string => String(Math.round(x * 10) / 10)

function at(r: number, deg: number, cx = CX, cy = CY): [number, number] {
  const a = (deg * Math.PI) / 180
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
}

function seg(r1: number, r2: number, deg: number, cx = CX, cy = CY): string {
  const [x1, y1] = at(r1, deg, cx, cy)
  const [x2, y2] = at(r2, deg, cx, cy)
  return `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`
}

/** A Roman numeral drawn as strokes, centred on (x, y), with rules above and below. */
function numeral(text: string, x: number, y: number): string {
  const h = 11
  const gap = 3.5
  const width = [...text].reduce((sum, c) => sum + (c === 'V' ? 7 : 0), 0) + gap * (text.length - 1)
  const left = x - width / 2
  const top = y - h / 2
  const bottom = y + h / 2
  let cur = left
  let d = ''
  for (const c of text) {
    if (c === 'V') {
      d += `M${f(cur)} ${f(top)}L${f(cur + 3.5)} ${f(bottom)}L${f(cur + 7)} ${f(top)}`
      cur += 7 + gap
    } else {
      d += `M${f(cur)} ${f(top)}V${f(bottom)}`
      cur += gap
    }
  }
  d += `M${f(left - 2)} ${f(top)}H${f(left + width + 2)}M${f(left - 2)} ${f(bottom)}H${f(left + width + 2)}`
  return `<path d="${d}" stroke="${GOLD}" stroke-width="1" fill="none" opacity="0.8"/>`
}

// ── What never changes, built once ──

const DEFS =
  '<defs>' +
  `<radialGradient id="warm" cx="${CX}" cy="${CY}" r="680" gradientUnits="userSpaceOnUse">` +
  '<stop offset="0" stop-color="#2c2216"/><stop offset="0.55" stop-color="#16120c"/>' +
  '<stop offset="1" stop-color="#0a0907" stop-opacity="0"/></radialGradient>' +
  `<radialGradient id="hot" cx="${CX}" cy="${CY}" r="560" gradientUnits="userSpaceOnUse">` +
  '<stop offset="0" stop-color="#3a1810"/><stop offset="1" stop-color="#0a0907" stop-opacity="0"/></radialGradient>' +
  '<radialGradient id="corona" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#f3d896" stop-opacity="0.9"/>' +
  '<stop offset="0.35" stop-color="#c9a45c" stop-opacity="0.35"/><stop offset="1" stop-color="#c9a45c" stop-opacity="0"/></radialGradient>' +
  '<radialGradient id="coronaWait" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#f2b07a" stop-opacity="0.9"/>' +
  '<stop offset="0.35" stop-color="#d9733f" stop-opacity="0.35"/><stop offset="1" stop-color="#d9733f" stop-opacity="0"/></radialGradient>' +
  '<radialGradient id="sun" cx="0.4" cy="0.4" r="0.6"><stop offset="0" stop-color="#f8e6b0"/>' +
  '<stop offset="0.6" stop-color="#c9a45c"/><stop offset="1" stop-color="#7d5f27"/></radialGradient>' +
  '<radialGradient id="sunWait" cx="0.4" cy="0.4" r="0.6"><stop offset="0" stop-color="#f6c89a"/>' +
  '<stop offset="0.6" stop-color="#d9814a"/><stop offset="1" stop-color="#7a3a1f"/></radialGradient>' +
  '<linearGradient id="band" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a2d18" stop-opacity="0"/>' +
  '<stop offset="0.5" stop-color="#3a2d18" stop-opacity="0.55"/><stop offset="1" stop-color="#3a2d18" stop-opacity="0"/></linearGradient>' +
  '</defs>'

function chart(): string {
  const parts: string[] = []
  const rings: [number, number][] = [[230, 0.08], [330, 0.07], [450, 0.06], [600, 0.05], [780, 0.045], [980, 0.04], [1200, 0.035]]
  for (const [r, op] of rings) {
    parts.push(`<circle cx="${CX}" cy="${CY}" r="${r}" fill="none" stroke="${GOLD}" opacity="${op}"/>`)
  }
  let solid = ''
  let dashed = ''
  for (let k = 0; k < 24; k++) {
    if (k % 2 === 0) solid += seg(200, 1700, k * 15)
    else dashed += seg(200, 1700, k * 15)
  }
  parts.push(`<path d="${solid}" stroke="${GOLD}" opacity="0.045"/>`)
  parts.push(`<path d="${dashed}" stroke="${GOLD}" stroke-dasharray="2 7" opacity="0.06"/>`)
  return parts.join('')
}

function dots(points: [number, number][]): string {
  return points.map(([x, y]) => `M${f(x)} ${f(y)}h0`).join('')
}

/** The gold-dust band, bottom left to top right: a soft glow and three sizes of grain. */
function dust(): string {
  const rand = random(97)
  const [ax, ay, bx, by] = [200, 1020, 1680, 40]
  const length = Math.hypot(bx - ax, by - ay)
  const angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI
  const [mx, my] = [(ax + bx) / 2, (ay + by) / 2]
  const [nx, ny] = [-(by - ay) / length, (bx - ax) / length]
  const sizes: [number, number, number][] = [[70, 1.9, 0.38], [150, 1.3, 0.24], [200, 0.8, 0.15]]
  let grains = ''
  for (const [count, width, op] of sizes) {
    const pts: [number, number][] = []
    for (let i = 0; i < count; i++) {
      const t = rand()
      const off = gauss(rand) * 52
      pts.push([ax + (bx - ax) * t + nx * off, ay + (by - ay) * t + ny * off])
    }
    grains += `<path d="${dots(pts)}" stroke="#e6cf98" stroke-width="${width}" stroke-linecap="round" opacity="${op}"/>`
  }
  return (
    `<rect x="${f(mx - length / 2)}" y="${f(my - 120)}" width="${f(length)}" height="240" fill="url(#band)" ` +
    `transform="rotate(${f(angle)} ${f(mx)} ${f(my)})"/>` +
    grains
  )
}

function stars(): string {
  const rand = random(41)
  const big: [number, number][] = []
  const small: [number, number][] = []
  let twinkling = ''
  for (let i = 0; i < 120; i++) {
    const x = rand() * W
    const y = rand() * H
    if (i % 4 === 0) {
      twinkling += `<circle class="tw${i % 3}" cx="${f(x)}" cy="${f(y)}" r="${f(0.7 + rand() * 0.6)}" fill="#ecd7a4" opacity="0.5"/>`
    } else {
      ;(i % 2 === 0 ? big : small).push([x, y])
    }
  }
  return (
    `<path d="${dots(big)}" stroke="#ecd7a4" stroke-width="2.2" stroke-linecap="round" opacity="0.55"/>` +
    `<path d="${dots(small)}" stroke="#ecd7a4" stroke-width="1.2" stroke-linecap="round" opacity="0.35"/>` +
    twinkling
  )
}

function constellations(): string {
  const figures: [number, number][][] = [
    [[330, 150], [372, 204], [430, 190], [468, 246], [418, 286], [372, 262]],
    [[1318, 690], [1372, 724], [1430, 708], [1478, 770], [1540, 752], [1462, 836]],
  ]
  return figures
    .map(pts => {
      const line = `M${pts.map(([x, y]) => `${x} ${y}`).join('L')}`
      return (
        `<path d="${line}" stroke="${GOLD}" stroke-width="0.7" fill="none" opacity="0.3"/>` +
        `<path d="${dots(pts)}" stroke="#f3e0ae" stroke-width="3.6" stroke-linecap="round"/>`
      )
    })
    .join('')
}

function fan(): string {
  const arcs: [number, number][] = [[70, 0.22], [120, 0.17], [170, 0.12], [220, 0.08]]
  let out = arcs
    .map(([r, op]) => `<path d="M${SB} ${H - r}A${r} ${r} 0 0 1 ${SB + r} ${H}" stroke="${GOLD}" fill="none" opacity="${op}"/>`)
    .join('')
  let rays = ''
  for (let k = 0; k < 16; k++) rays += seg(46, 232, -90 + k * 6, SB, H)
  out += `<path d="${rays}" stroke="${GOLD}" stroke-width="0.8" opacity="0.08"/>`
  out += `<path d="M${SB} ${H - 34}A34 34 0 0 1 ${SB + 34} ${H}L${SB} ${H}Z" fill="${GOLD}" opacity="0.4"/>`
  return out
}

function dialFace(): string {
  const out: string[] = []
  out.push(`<circle cx="${CX}" cy="${CY}" r="182" fill="#0a0907" opacity="0.55"/>`)
  const rings: [number, number][] = [[60, 0.26], [128, 0.22], [150, 0.16], [ARC_R, 0.2]]
  for (const [r, op] of rings) {
    out.push(`<circle cx="${CX}" cy="${CY}" r="${r}" fill="none" stroke="${GOLD}" opacity="${op}"/>`)
  }
  let minor = ''
  let major = ''
  for (let k = 0; k < 60; k++) {
    if (k % 12 === 0) major += seg(144, 156, -90 + k * 6)
    else minor += seg(146, 151, -90 + k * 6)
  }
  out.push(`<path d="${minor}" stroke="${GOLD}" opacity="0.4"/>`)
  out.push(`<path d="${major}" stroke="${GOLD}" stroke-width="1.6" opacity="0.85"/>`)
  for (const [k, text] of [[1, 'I'], [2, 'II'], [3, 'III'], [4, 'IV']] as const) {
    const [x, y] = at(167, -90 + 72 * k)
    out.push(numeral(text, x, y))
  }
  const [tx, ty] = at(167, -90)
  out.push(`<rect x="${f(tx - 3.5)}" y="${f(ty - 3.5)}" width="7" height="7" fill="${GOLD}" transform="rotate(45 ${f(tx)} ${f(ty)})"/>`)
  out.push(`<circle cx="${CX}" cy="${CY}" r="180" fill="none" stroke="${GOLD}" opacity="0.3"/>`)
  out.push(`<circle cx="${CX}" cy="${CY}" r="176" fill="none" stroke="${GOLD}" opacity="0.12"/>`)
  return out.join('')
}

function guilloche(): string {
  let d = ''
  for (let k = 0; k < 40; k++) {
    const [x, y] = at(94, k * 9)
    d += `M${f(x - 30)} ${f(y)}a30 30 0 1 0 60 0a30 30 0 1 0 -60 0`
  }
  return `<path d="${d}" stroke="${GOLD}" stroke-width="0.6" fill="none" opacity="0.16"/>`
}

function sunRays(): string {
  let d = ''
  for (let k = 0; k < 36; k++) d += seg(12, k % 2 === 0 ? 20 : 16, k * 10)
  return `<path d="${d}" stroke="#e2c27f" opacity="0.7"/>`
}

const ORBIT_SQUASH = 0.38
const ECLIPTIC_R = 1050
const ECLIPTIC_SQUASH = 290 / 1050
const PLANETS = [
  { r: 26, size: 3, color: '#efdcaa', idle: 40, busy: 7, offset: 0.13 },
  { r: 40, size: 3.6, color: '#93add2', idle: 72, busy: 12, offset: 0.58 },
  { r: 54, size: 2.8, color: '#d98a6e', idle: 118, busy: 20, offset: 0.81 },
] as const

const STATIC_BACK =
  `<rect width="${W}" height="${H}" fill="#0a0907"/>` + `<rect width="${W}" height="${H}" fill="url(#warm)"/>`
const STATIC_CHART = chart()
const STATIC_DUST = dust()
const STATIC_SKY = stars() + constellations() + fan()
const STATIC_FACE = dialFace()
const STATIC_GUILLOCHE = guilloche()
const STATIC_RAYS = sunRays()
const STATIC_ORBITS = PLANETS.map(
  p => `<circle r="${p.r}" fill="none" stroke="${GOLD}" opacity="0.3" vector-effect="non-scaling-stroke"/>`,
).join('')

// ── What each redraw works out ──

/** Seconds into a cycle of `period` seconds at `now`, shifted by `offset` of a cycle. */
function phase(now: number, period: number, offset = 0): number {
  return (now / 1000 + offset * period) % period
}

function spinCss(name: string, period: number, delay: number, extra = ''): string {
  return `.${name}{${extra}animation:spin ${period}s linear -${f(delay)}s infinite}`
}

export function buildScene({ status, usage, elapsed, now }: SceneArgs): string {
  const busy = status === 'busy'
  const waiting = status === 'waiting'
  const moving = !waiting
  const css: string[] = [
    '@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}',
    '@keyframes unspin{from{transform:rotate(0deg)}to{transform:rotate(-360deg)}}',
    '@keyframes tw{0%,100%{opacity:.18}50%{opacity:.85}}',
    '@keyframes drift{from{transform:translate(-30px,14px)}to{transform:translate(30px,-14px)}}',
    '@keyframes pulse{0%,100%{transform:scale(1);opacity:.75}50%{transform:scale(1.16);opacity:1}}',
    '@keyframes breathe{0%,100%{opacity:.25}50%{opacity:.85}}',
  ]
  for (let k = 0; k < 3; k++) {
    css.push(`.tw${k}{animation:tw 8s ease-in-out -${f(phase(now, 8, k * 0.34))}s infinite}`)
  }
  css.push(`.dust{animation:drift 140s ease-in-out -${f(phase(now, 280))}s infinite alternate}`)

  // the clock's turning parts
  const raysPeriod = busy ? 80 : 600
  const guilPeriod = busy ? 240 : 900
  const raysAt = (360 * phase(now, raysPeriod)) / raysPeriod
  const guilAt = (360 * phase(now, guilPeriod)) / guilPeriod
  const origin = `transform-origin:${CX}px ${CY}px;`
  if (moving) {
    css.push(spinCss('rays', raysPeriod, phase(now, raysPeriod), origin))
    css.push(spinCss('guil', guilPeriod, phase(now, guilPeriod), origin))
  }

  // planets inside the dial, and the moon on the ecliptic
  let planets = ''
  PLANETS.forEach((p, i) => {
    const period = busy ? p.busy : p.idle
    const delay = phase(now, period, p.offset)
    const deg = (360 * delay) / period
    if (moving) {
      css.push(`.p${i}{animation:spin ${period}s linear -${f(delay)}s infinite}`)
      css.push(`.q${i}{animation:unspin ${period}s linear -${f(delay)}s infinite}`)
    }
    planets +=
      `<g class="p${i}" transform="rotate(${f(deg)})"><g transform="translate(${p.r} 0)">` +
      `<g class="q${i}" transform="rotate(${f(-deg)})">` +
      `<ellipse rx="${p.size}" ry="${f(p.size / ORBIT_SQUASH)}" fill="${p.color}"/></g></g></g>`
  })
  const moonPeriod = busy ? 110 : 480
  const moonDelay = phase(now, moonPeriod, 0.27)
  const moonDeg = (360 * moonDelay) / moonPeriod
  if (moving) {
    css.push(`.mo{animation:spin ${moonPeriod}s linear -${f(moonDelay)}s infinite}`)
    css.push(`.mq{animation:unspin ${moonPeriod}s linear -${f(moonDelay)}s infinite}`)
  }
  const ecliptic =
    `<g transform="translate(${CX} ${CY}) rotate(-10) scale(1 ${ECLIPTIC_SQUASH.toFixed(4)})">` +
    `<circle r="${ECLIPTIC_R}" fill="none" stroke="${GOLD}" opacity="0.12" vector-effect="non-scaling-stroke"/>` +
    `<g class="mo" transform="rotate(${f(moonDeg)})"><g transform="translate(${ECLIPTIC_R} 0)">` +
    `<g class="mq" transform="rotate(${f(-moonDeg)})">` +
    `<ellipse rx="9" ry="${f(9 / ECLIPTIC_SQUASH)}" fill="#e8dcc0" opacity="0.18"/>` +
    `<ellipse rx="4" ry="${f(4 / ECLIPTIC_SQUASH)}" fill="#efe4c8"/></g></g></g></g>`

  // the 5-hour gauge
  let gauge = ''
  const heat = usage === null ? 'ok' : heatOf(usage)
  if (usage !== null) {
    const u = Math.max(0, Math.min(100, usage)) / 100
    const dash = `stroke-dasharray="${f(ARC_C * u)} ${f(ARC_C)}" transform="rotate(-90 ${CX} ${CY})"`
    const color = HEAT[heat].arc
    gauge +=
      `<circle cx="${CX}" cy="${CY}" r="${ARC_R}" fill="none" stroke="${color}" stroke-width="16" opacity="0.06" ${dash}/>` +
      `<circle cx="${CX}" cy="${CY}" r="${ARC_R}" fill="none" stroke="${color}" stroke-width="9" opacity="0.14" ${dash}/>` +
      `<circle cx="${CX}" cy="${CY}" r="${ARC_R}" fill="none" stroke="${color}" stroke-width="3" ${dash}/>`
    const [mx, my] = at(ARC_R, -90 + 360 * u)
    gauge += `<rect x="-3.5" y="-3.5" width="7" height="7" fill="${HEAT[heat].mark}" transform="translate(${f(mx)} ${f(my)}) rotate(45)"/>`
  }
  let hand = ''
  if (elapsed !== null) {
    const e = Math.max(0, Math.min(1, elapsed))
    hand =
      `<g transform="rotate(${f(e * 360)} ${CX} ${CY})"><path d="M${CX} ${CY - 62}V${CY - 172}" stroke="#efe6d2" opacity="0.6"/>` +
      `<circle cx="${CX}" cy="${CY - 172}" r="2.4" fill="#efe6d2"/></g>`
  }

  // the light that sweeps the dial while Claude works
  let sweep = ''
  if (busy) {
    const delay = phase(now, 8)
    css.push(spinCss('sweep', 8, delay, origin))
    const [x1, y1] = at(128, -90)
    const [x2, y2] = at(128, -44)
    sweep =
      `<g class="sweep" transform="rotate(${f((360 * delay) / 8)} ${CX} ${CY})">` +
      `<path d="M${CX} ${CY}L${f(x1)} ${f(y1)}A128 128 0 0 1 ${f(x2)} ${f(y2)}Z" fill="${GOLD}" opacity="0.08"/>` +
      `<path d="M${CX} ${CY}L${f(x2)} ${f(y2)}" stroke="#f1dca8" opacity="0.5"/></g>`
  }

  // the sun, and the ring that calls for the person
  let sun: string
  if (busy) {
    css.push(`.corona{${origin}animation:pulse 3.4s ease-in-out -${f(phase(now, 3.4))}s infinite}`)
    sun = `<circle class="corona" cx="${CX}" cy="${CY}" r="46" fill="url(#corona)" opacity="0.85"/>`
  } else if (waiting) {
    css.push(`.corona,.bell{animation:breathe 3.6s ease-in-out -${f(phase(now, 3.6))}s infinite}`)
    sun =
      `<circle class="corona" cx="${CX}" cy="${CY}" r="46" fill="url(#coronaWait)" opacity="0.6"/>` +
      `<circle class="bell" cx="${CX}" cy="${CY}" r="190" fill="none" stroke="#e4884f" stroke-width="1.5" opacity="0.55"/>`
  } else {
    sun = `<circle cx="${CX}" cy="${CY}" r="46" fill="url(#corona)" opacity="0.5"/>`
  }
  sun +=
    `<g class="rays" transform="rotate(${f(raysAt)} ${CX} ${CY})">${STATIC_RAYS}</g>` +
    `<circle cx="${CX}" cy="${CY}" r="9" fill="url(#${waiting ? 'sunWait' : 'sun'})"/>`

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMin slice">` +
    `<style>${css.join('')}</style>` +
    DEFS +
    STATIC_BACK +
    (heat === 'hot' ? `<rect width="${W}" height="${H}" fill="url(#hot)"/>` : '') +
    STATIC_CHART +
    `<g class="dust">${STATIC_DUST}</g>` +
    STATIC_SKY +
    ecliptic +
    STATIC_FACE +
    `<g class="guil" transform="rotate(${f(guilAt)} ${CX} ${CY})">${STATIC_GUILLOCHE}</g>` +
    sweep +
    gauge +
    `<g transform="translate(${CX} ${CY}) rotate(-18) scale(1 ${ORBIT_SQUASH})">${STATIC_ORBITS}${planets}</g>` +
    sun +
    hand +
    '</svg>'
  )
}
