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
    <path d="M206 78l-16 12 11 10m32-22 11 10-16 12m-20 6 18-35" stroke="var(--accent)" strokeWidth="4" />
    <path d="M98 130h187q-2 11-14 11H112q-11 0-14-11Z" fill="var(--paper)" />
    <path d="M111 136h41m11 0h8" />
    {/* Coffee and steam */}
    <path d="M349 98q26-7 18 12-4 10-19 10m-1-6q14 0 14-11h-13" fill="var(--gold)" />
    <path d="M304 91h48l-4 36q-2 10-11 10h-18q-10 0-11-10Z" fill="var(--gold)" />
    <ellipse cx="328" cy="91" rx="24" ry="5" fill="var(--paper)" />
    <path d="M309 136h42l-5 5h-32Zm11-57c10-12-10-16 1-29m12 28c10-9-7-11 2-21" />
    <g stroke="var(--accent)">
      <path d="M112 24q0 15 13 15-13 0-13 15 0-15-13-15 13 0 13-15Zm244 40q0 10 8 10-8 0-8 10 0-10-8-10 8 0 8-10ZM38 79v12m-6-6h12m223-63v11m-5-6h10M72 63l-7-10m19 6-1-13m-21 27-12-5" />
      <circle cx="143" cy="28" r="2" /><circle cx="384" cy="111" r="2" />
    </g>
  </svg>
}
