import { useId, useState } from 'react'
import './DeskArt.css'

// Short Python examples sized to fit the illustrated display.
const operations = [
  ['+', (a, b) => a + b],
  ['*', (a, b) => a * b],
  ['-', (a, b) => a - b],
  ['%', (a, b) => a % b],
]

function example(previous) {
  const a = 5 + Math.floor(Math.random() * 5)
  const b = 2 + Math.floor(Math.random() * 3)
  const index = (previous + 1 + Math.floor(Math.random() * (operations.length - 1))) % operations.length
  const [operator, calculate] = operations[index]
  return { index, expression: a + ' ' + operator + ' ' + b, result: calculate(a, b) }
}

function LaptopScreen() {
  const [code, setCode] = useState(() => example(-1))
  return <>
    <path className="desk-logo" d="M206 78l-16 12 11 10m32-22 11 10-16 12m-20 6 18-35"
      stroke="var(--accent)" strokeWidth="4"
      onAnimationIteration={() => setCode(previous => example(previous.index))} />
    <g className="desk-terminal" transform="translate(170 56) skewX(-13)" stroke="none" fill="currentColor">
      <text className="desk-expression" x="10" y="18" textLength="81" lengthAdjust="spacingAndGlyphs">
        x = <tspan fill="var(--accent)">{code.expression}</tspan>
      </text>
      <text className="desk-print" x="10" y="38" textLength="72" lengthAdjust="spacingAndGlyphs">
        <tspan fill="var(--accent)">print</tspan>(x)
      </text>
      <text className="desk-result" x="10" y="57">
        <tspan fill="var(--accent)">&gt; </tspan>{code.result}
      </text>
    </g>
  </>
}

function Steam() {
  const fade = useId()
  return <>
    <defs>
      <linearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="white" stopOpacity="0" />
        <stop offset=".45" stopColor="white" />
        <stop offset=".85" stopColor="white" />
        <stop offset="1" stopColor="white" stopOpacity="0" />
      </linearGradient>
      <mask id={fade + '-mask'}>
        <rect x="306" y="32" width="40" height="52" fill={'url(#' + fade + ')'} stroke="none" />
      </mask>
    </defs>
    <g mask={'url(#' + fade + '-mask)'}>
      <path className="desk-steam" d="M320 36q-6 6 0 12t0 12t0 12t0 12t0 12t0 12" />
      <path className="desk-steam" d="M334 44q6 6 0 12t0 12t0 12t0 12t0 12t0 12" />
    </g>
  </>
}

export default function DeskArt() {
  return <svg className="desk-art" viewBox="0 0 420 160" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M16 142h384m-376 7h42m225 1h84" opacity=".45" />
    {/* A stack of clothbound books */}
    <g transform="translate(49 0)">
      <path fill="var(--blue)" d="M108 141H9a10 10 0 0 1 0-20h99" />
      <path fill="var(--paper)" d="M108 137H11a6 6 0 0 1 0-12h97q-4 6 0 12Z" />
      <path d="M17 131h57m7 0h14" opacity=".5"/>
      <path fill="var(--gold)" d="M15 120h97a10 10 0 0 0 0-20H15" />
      <path fill="var(--paper)" d="M15 116h95a6 6 0 0 0 0-12H15q4 6 0 12Z" />
      <path d="M26 110h63" opacity=".5"/>
      <path fill="var(--red)" d="M40 107v17l6-5 6 5v-17Z" />
      <g transform="rotate(-6 99 99)">
        <rect x="4" y="80" width="99" height="18" rx="5" fill="var(--red)" />
        <path d="M14 81v16m5-16v16m69-16v16m-53-8h34" />
      </g>
    </g>
    {/* Open laptop */}
    <path fill="var(--blue)" d="M135 130l18-78q1-5 7-5h129q8 0 6 9l-17 74Z" />
    <path fill="var(--paper)" d="M143 130l18-77q1-6 7-6h122q7 0 5 9l-17 74Z" />
    <path d="M155 121l15-65h115l-15 65Z" fill="var(--panel)" />
    <LaptopScreen />
    <path d="M98 130h187q-2 11-14 11H112q-11 0-14-11Z" fill="var(--paper)" />
    <path d="M111 136h41m11 0h8" />
    {/* Coffee and steam */}
    <path d="M349 98q26-7 18 12-4 10-19 10m-1-6q14 0 14-11h-13" fill="var(--gold)" />
    <path d="M304 91h48l-4 36q-2 10-11 10h-18q-10 0-11-10Z" fill="var(--gold)" />
    <ellipse cx="328" cy="91" rx="24" ry="5" fill="var(--paper)" />
    <path d="M309 136h42l-5 5h-32Z" />
    <Steam />
    <g stroke="var(--accent)">
      <path d="M112 24q0 15 13 15-13 0-13 15 0-15-13-15 13 0 13-15Zm244 40q0 10 8 10-8 0-8 10 0-10-8-10 8 0 8-10ZM38 79v12m-6-6h12m223-63v11m-5-6h10M72 63l-7-10m19 6-1-13m-21 27-12-5" />
      <circle cx="143" cy="28" r="2" /><circle cx="384" cy="111" r="2" />
    </g>
  </svg>
}
