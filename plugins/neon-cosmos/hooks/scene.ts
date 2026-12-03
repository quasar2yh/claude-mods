// Neon Cosmos backdrop: a twinkling starfield, a ringed neon planet pinned to
// the top right, a slow shooting star and a neon grid horizon at the foot.
// Each moving part has a resting place in plain markup, so it reads as
// finished with motion turned off.

const STARS: readonly (readonly [number, number, number, number])[] = [
  [40, 60, 1.2, 0], [130, 210, 0.8, 1], [220, 90, 1.4, 2], [300, 300, 0.9, 0],
  [380, 140, 1.1, 1], [460, 40, 0.7, 2], [540, 250, 1.3, 0], [620, 120, 0.8, 1],
  [700, 330, 1.0, 2], [780, 70, 1.2, 0], [860, 220, 0.9, 1], [940, 380, 1.1, 2],
  [1020, 150, 0.8, 0], [1100, 290, 1.3, 1], [1180, 60, 0.9, 2], [1260, 200, 1.2, 0],
  [1340, 350, 0.8, 1], [1420, 110, 1.0, 2], [1500, 260, 1.4, 0], [1580, 30, 0.9, 1],
  [70, 420, 1.0, 2], [170, 520, 0.8, 0], [260, 460, 1.2, 1], [350, 600, 0.7, 2],
  [450, 500, 1.1, 0], [560, 430, 0.9, 1], [660, 560, 1.3, 2], [760, 470, 0.8, 0],
  [880, 610, 1.0, 1], [990, 480, 0.9, 2], [1090, 570, 1.2, 0], [1200, 450, 0.8, 1],
  [1310, 590, 1.1, 2], [1410, 500, 0.9, 0], [1530, 440, 1.2, 1], [1570, 600, 0.8, 2],
]

const COLORS = ['#ffffff', '#9ff6ff', '#ffb3f2'] as const

const stars = STARS.map(
  ([x, y, r, k]) => `<circle class="tw t${k}" cx="${x}" cy="${y}" r="${r}" fill="${COLORS[k]}"/>`,
).join('')

// Perspective grid lines converging on a vanishing point at (800, 700).
const rays = [-1400, -900, -500, -200, 0, 200, 500, 900, 1400]
  .map(dx => `<line x1="800" y1="700" x2="${800 + dx * 2}" y2="1000"/>`)
  .join('')

export const SCENE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<style>
.tw { opacity: 0.8; animation: twinkle 6s ease-in-out infinite; }
.t1 { animation-delay: -2s; animation-duration: 7s; }
.t2 { animation-delay: -4s; animation-duration: 9s; }
@keyframes twinkle { 0%, 100% { opacity: 0.85; } 50% { opacity: 0.3; } }
.ring { transform-origin: 1330px 210px; animation: tilt 40s ease-in-out infinite; }
@keyframes tilt { 0%, 100% { transform: rotate(-14deg); } 50% { transform: rotate(-8deg); } }
.glow { animation: pulse 10s ease-in-out infinite; }
@keyframes pulse { 0%, 100% { opacity: 0.55; } 50% { opacity: 0.85; } }
.meteor { opacity: 0; animation: fly 14s linear infinite; }
@keyframes fly { 0%, 82% { opacity: 0; transform: translate(0, 0); } 85% { opacity: 0.9; } 95% { opacity: 0; transform: translate(-520px, 260px); } 100% { opacity: 0; transform: translate(-520px, 260px); } }
.grid { animation: scroll 6s linear infinite; }
@keyframes scroll { from { transform: translateY(0); } to { transform: translateY(60px); } }
@media (max-aspect-ratio: 1/1) { .planet { transform: translate(-260px, 60px) scale(0.8); } }
</style>
<defs>
<radialGradient id="sky" cx="50%" cy="30%" r="80%">
<stop offset="0" stop-color="#1a0f3d"/>
<stop offset="0.55" stop-color="#0a0820"/>
<stop offset="1" stop-color="#040311"/>
</radialGradient>
<radialGradient id="neb1" cx="50%" cy="50%" r="50%">
<stop offset="0" stop-color="#ff2bd6" stop-opacity="0.28"/>
<stop offset="1" stop-color="#ff2bd6" stop-opacity="0"/>
</radialGradient>
<radialGradient id="neb2" cx="50%" cy="50%" r="50%">
<stop offset="0" stop-color="#00e5ff" stop-opacity="0.22"/>
<stop offset="1" stop-color="#00e5ff" stop-opacity="0"/>
</radialGradient>
<linearGradient id="orb" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#ff5ee5"/>
<stop offset="0.55" stop-color="#7a2cff"/>
<stop offset="1" stop-color="#1b0f4a"/>
</linearGradient>
<linearGradient id="trail" x1="0" y1="0" x2="1" y2="0">
<stop offset="0" stop-color="#ffffff" stop-opacity="0.95"/>
<stop offset="1" stop-color="#9ff6ff" stop-opacity="0"/>
</linearGradient>
<linearGradient id="horizon" x1="0" y1="0" x2="0" y2="1">
<stop offset="0" stop-color="#ff2bd6" stop-opacity="0"/>
<stop offset="0.5" stop-color="#ff2bd6" stop-opacity="0.35"/>
<stop offset="1" stop-color="#00e5ff" stop-opacity="0.05"/>
</linearGradient>
<clipPath id="floor"><rect x="0" y="700" width="1600" height="300"/></clipPath>
</defs>
<rect width="1600" height="1000" fill="url(#sky)"/>
<ellipse class="glow" cx="260" cy="260" rx="520" ry="300" fill="url(#neb1)"/>
<ellipse class="glow" cx="1180" cy="620" rx="560" ry="280" fill="url(#neb2)"/>
${stars}
<g class="planet">
<circle cx="1330" cy="210" r="150" fill="#ff2bd6" opacity="0.12"/>
<circle cx="1330" cy="210" r="96" fill="url(#orb)"/>
<path d="M1250 170 Q1330 150 1410 175" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="6"/>
<path d="M1245 230 Q1330 215 1418 236" fill="none" stroke="#1b0f4a" stroke-opacity="0.35" stroke-width="10"/>
<g class="ring" transform="rotate(-14 1330 210)">
<ellipse cx="1330" cy="210" rx="190" ry="34" fill="none" stroke="#00e5ff" stroke-width="3" stroke-opacity="0.9"/>
<ellipse cx="1330" cy="210" rx="215" ry="42" fill="none" stroke="#00e5ff" stroke-width="1.2" stroke-opacity="0.45"/>
</g>
</g>
<g class="meteor">
<line x1="1180" y1="40" x2="1320" y2="-30" stroke="url(#trail)" stroke-width="2.5" stroke-linecap="round"/>
<circle cx="1180" cy="40" r="2.5" fill="#ffffff"/>
</g>
<rect x="0" y="640" width="1600" height="120" fill="url(#horizon)"/>
<line x1="0" y1="700" x2="1600" y2="700" stroke="#ff2bd6" stroke-width="2" stroke-opacity="0.8"/>
<g clip-path="url(#floor)" stroke="#00e5ff" stroke-opacity="0.35" stroke-width="1.5" fill="none">
${rays}
<g class="grid">
<line x1="0" y1="700" x2="1600" y2="700"/>
<line x1="0" y1="720" x2="1600" y2="720"/>
<line x1="0" y1="760" x2="1600" y2="760"/>
<line x1="0" y1="820" x2="1600" y2="820"/>
<line x1="0" y1="900" x2="1600" y2="900"/>
<line x1="0" y1="1000" x2="1600" y2="1000"/>
<line x1="0" y1="640" x2="1600" y2="640"/>
<line x1="0" y1="660" x2="1600" y2="660"/>
</g>
</g>
</svg>`
