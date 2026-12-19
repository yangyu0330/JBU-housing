// The illustration uses only local SVG geometry, including at offline demos.
function Tree({ x, y, k = 1, tone = 0 }: { x: number; y: number; k?: number; tone?: number }) {
  const [leaf, shade] = [
    ["#60c79a", "#31a784"],
    ["#a3d879", "#6dbc7c"],
    ["#50b4a1", "#238a81"],
    ["#ffd069", "#efa44d"],
  ][tone];
  return (
    <g transform={"translate(" + x + " " + y + ") scale(" + k + ")"}>
      <ellipse rx="17" ry="5" cx="9" fill="#197c70" opacity=".17" />
      <path stroke="#466d61" strokeWidth="4" strokeLinecap="round" d="M0 -30V-1" />
      <path fill={leaf} d="M0-61C-10-61-18-38-18-29a18 18 0 1 0 36 0c0-10-8-32-18-32" />
      <path fill={shade} d="M2-60q9 37-18 39a18 18 0 0 0 34-8Q16-51 2-60" />
      <path
        stroke="#235e57"
        strokeLinecap="round"
        strokeWidth="2"
        fill="none"
        d="M0-32v23m0-11-6-6m6 2 5-5"
      />
    </g>
  );
}
function Windows({
  x,
  y,
  rows,
  cols,
  step = 25,
  dy = 27,
  dark = false,
}: {
  x: number;
  y: number;
  rows: number;
  cols: number;
  step?: number;
  dy?: number;
  dark?: boolean;
}) {
  return (
    <g>
      {Array.from({ length: rows * cols }, (_, i) => (
        <g
          key={i}
          transform={
            "translate(" + (x + (i % cols) * step) + " " + (y + Math.floor(i / cols) * dy) + ")"
          }
        >
          <rect
            width="12"
            height="17"
            rx="1"
            fill={dark ? "#366a74" : i % 7 === 2 ? "#ffc359" : "#468a99"}
          />
          <path d="M0 1H12V6H0Z" fill={dark ? "#285566" : "#224b5c"} />
          <path
            d="M6 1V17M0 7H12M-2 18H14"
            stroke={dark ? "#abd6cd" : "#fff8e7"}
            strokeWidth="1.8"
          />
        </g>
      ))}
    </g>
  );
}
export function Shuttle() {
  return (
    <g strokeLinejoin="round">
      <ellipse cx="67" cy="55" rx="72" ry="9" fill="#244654" opacity=".16" />
      <rect x="2" y="1" width="131" height="52" rx="11" fill="#f6a830" />
      <path d="M6 4Q8 0 16 0H123Q130 0 132 7L133 37H2V15Q2 8 6 4" fill="#ffcf4d" />
      <path d="M3 39H132" stroke="#fffbdf" strokeWidth="7" />
      <rect x="83" y="-3" width="28" height="5" rx="2" fill="#fff8e8" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect x={9 + i * 20} y="8" width="17" height="19" rx="3" fill="#24556a" />
          <path d={"M" + (10 + i * 20) + " 10h14l-8 14h-6z"} fill="#487d8c" />
        </g>
      ))}
      <rect x="90" y="8" width="18" height="41" rx="2" fill="#224c60" />
      <rect x="92" y="10" width="14" height="28" rx="2" fill="#4b8191" />
      <path d="M99 9V49" stroke="#214b5d" strokeWidth="2" />
      <path fill="#214b5d" d="M112 9Q112 7 115 7H129L134 30H112Z" />
      <rect x="125" y="38" width="9" height="6" rx="2" fill="#fff5d7" />
      <path d="M2 51H135" stroke="#f08b34" strokeWidth="5" strokeLinecap="round" />
      {[26, 113].map((x) => (
        <g key={x}>
          <circle cx={x} cy="51" r="10" fill="#1f4554" />
          <circle cx={x} cy="51" r="5" fill="#f7f8f2" />
        </g>
      ))}
      <text x="65" y="39" textAnchor="middle" fontSize="10" fontWeight="900" fill="#174555">
        JBU
      </text>
    </g>
  );
}
export function Campus() {
  return (
    <svg className="campus-scene" viewBox="0 0 640 460" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#def6f1" />
          <stop offset="1" stopColor="#fafff8" />
        </linearGradient>
        <linearGradient id="grass" x2="0.3" y2="1">
          <stop stopColor="#b6e7bd" />
          <stop offset="1" stopColor="#d9f3d8" />
        </linearGradient>
      </defs>
      <path
        d="M56 326C14 246 76 145 153 122C211 105 230 46 301 31C417 6 451 90 507 106C591 130 650 232 585 322Z"
        fill="url(#sky)"
      />
      <circle cx="452" cy="91" r="43" fill="#ffdc77" />
      <g fill="white">
        <path d="M112 134c1-10 9-17 21-16q6-21 28-20c16 0 25 9 29 20 11-3 24 4 25 16Z" />
        <path d="M435 123c0-11 12-17 23-16 7-23 40-20 44 1q14-2 19 15Z" />
        <path d="M266 66q2-10 13-9 10-23 29-1 11-1 15 10Z" />
      </g>
      <path
        stroke="#478a8b"
        strokeWidth="3"
        strokeLinecap="round"
        d="M199 72q7-1 12 6 2-7 11-9m-2 20q6-1 9 4 2-6 8-7m295 64q8 0 12 6 3-9 11-10"
      />
      <path
        fill="#bde8da"
        d="M46 312q6-97 83-105c48-5 40-48 126-42l94 31c62 11 101-50 156-26 75 32 106 74 101 145Z"
      />
      <path fill="#83cfb6" d="M47 305q35-75 91-59t78-6l180-15q60-49 118 3t93 88H47Z" />
      <path
        d="M24 337C18 287 149 262 304 254S610 278 622 332C645 440 103 494 24 337Z"
        fill="url(#grass)"
      />
      <ellipse cx="462" cy="298" rx="125" ry="12" fill="#72ba8e" opacity=".45" />
      <Tree x={83} y={305} k={1.2} tone={2} />
      <Tree x={119} y={283} k={1.55} />
      <Tree x={159} y={269} tone={1} />
      <Tree x={564} y={292} k={1.3} />
      <Tree x={587} y={311} tone={2} />
      <g transform="translate(412 154)">
        <path fill="#bad2cb" d="M94 0l29 12v131l-29-5z" />
        <path fill="#fcfaf1" d="M8 0H96V141H8Z" />
        <path fill="#ef8d64" d="M2 0h99v9H2z" />
        <path fill="#c36855" d="M101 0l27 13v8L101 9Z" />
        <path fill="#57a7a5" d="M31 9h15v132H31z" />
        <Windows x={16} y={19} rows={4} cols={3} step={28} />
        <Windows x={103} y={25} rows={4} cols={1} dark />
        <rect x="48" y="119" width="27" height="22" fill="#205666" />
      </g>
      <Tree x={436} y={310} k={1.05} tone={3} />
      <Tree x={542} y={302} k={0.74} tone={1} />
      <g transform="translate(161 96)">
        <path d="M8 207H245L290 221H35Z" fill="#70ba8c" opacity=".6" />
        <path d="M6 103H247V211H6Z" fill="#ffe7b9" />
        <path fill="#e2b480" d="M247 103l21 12v93l-21 3z" />
        <path fill="#268e82" d="M23 78h208l22 25H0Z" />
        <path fill="#106761" d="M231 78l20 6 23 30-21-11z" />
        <path d="M0 102h253v7H0z" fill="#fff8e7" />
        <Windows x={19} y={121} rows={3} cols={3} step={21} />
        <Windows x={175} y={121} rows={3} cols={3} step={21} />
        <path fill="#fff7e2" d="M75 97h99v114H75z" />
        <path fill="#f2c28e" d="M81 106h87v99H81z" />
        <g transform="translate(101)">
          <path stroke="#214956" strokeWidth="3" d="M23 60V2" />
          <path fill="#f48252" d="M25 1q12-6 21 0t19 0v21q-10 5-19 0t-21 0z" />
          <path fill="#fff1ce" d="M0 51h48v45H0z" />
          <path fill="#126963" d="M-6 52 24 30l31 22Z" />
          <circle cx="24" cy="72" r="15" fill="#fff" stroke="#245868" strokeWidth="3" />
          <path d="M24 62v10l7 3" stroke="#245868" strokeWidth="2.5" strokeLinecap="round" />
        </g>
        <path d="M74 106h100v7H74z" fill="#ffe1af" />
        <path fill="#245768" d="M100 205v-40a24 24 0 0 1 48 0v40Z" />
        <path d="M104 173h40m-20-26v58" stroke="#5f98a4" strokeWidth="3" />
        {[80, 95, 146, 161].map((x) => (
          <g key={x}>
            <path d={"M" + x + " 120h9v85h-9z"} fill="#fffae9" />
            <rect x={x - 2} y="118" width="13" height="6" fill="#fff5dc" />
            <rect x={x - 2} y="197" width="13" height="8" fill="#fff5dc" />
          </g>
        ))}
        <path fill="#177c73" d="m66 114 58-38 60 38-6 6H71Z" />
        <path fill="#fff4d9" d="m78 112 46-28 47 28Z" />
        <text x="124" y="108" fill="#21736d" fontWeight="900" fontSize="16" textAnchor="middle">
          JBU
        </text>
        <path d="M68 204h113v6H68zM60 210h128v6H60z" fill="#faf8eb" />
        <path stroke="#afc3b6" strokeWidth="2" d="M68 210h114M60 216h128" />
      </g>
      <Tree x={224} y={320} tone={1} />
      <Tree x={381} y={322} k={1.28} tone={2} />
      <Tree x={402} y={322} k={0.72} />
      <path d="M258 314h52l68 91H219Z" fill="#fff4dd" />
      <path d="M43 353Q218 427 407 364T611 353" stroke="#f9fcf3" strokeWidth="45" />
      <path d="M43 353Q218 427 407 364T611 353" stroke="#819da1" strokeWidth="34" />
      <path
        d="M42 353Q218 427 407 364T611 353"
        stroke="#fff8c8"
        strokeWidth="2.5"
        strokeDasharray="16 12"
      />
      <g transform="translate(70 236)">
        <path fill="#369b83" opacity=".28" d="M8 105h132l36 17H47Z" />
        <path fill="#fff2cc" d="M6 47 49 10l45 37v60H6Z" />
        <path fill="#f1c38b" d="M94 46h43v58l-43 3z" />
        <path fill="#ae5445" d="M102 5h16v38h-16Z" />
        <path fill="#ee764d" d="m35 8 66 0 45 45H89Z" />
        <path strokeLinejoin="round" stroke="#c85540" strokeWidth="8" d="M-1 53 48 6l46 46" />
        <path stroke="#fff7de" strokeWidth="4" d="M3 56 48 13l44 43" />
        <rect x="18" y="66" width="24" height="41" rx="2" fill="#27877e" />
        <circle cx="37" cy="88" r="2" fill="#ffe291" />
        <rect x="56" y="65" width="22" height="24" fill="#437e90" />
        <path stroke="#fff" strokeWidth="2" d="M67 65v24M56 76h22" />
        <circle cx="48" cy="43" r="9" fill="#57949d" stroke="white" strokeWidth="3" />
        <Windows x={106} y={66} rows={1} cols={1} dark />
      </g>
      <Tree x={65} y={347} k={0.88} tone={1} />
      <Tree x={199} y={346} k={0.68} tone={3} />
      <Tree x={442} y={409} k={0.84} tone={1} />
      <Tree x={478} y={404} k={1.18} />
      <Tree x={505} y={392} k={0.72} tone={2} />
      <g transform="translate(252 322) rotate(-7 66 42)">
        <Shuttle />
      </g>
      <path
        d="M110 211C103 185 124 167 152 167Q190 166 208 151Q227 133 239 135"
        stroke="#258d82"
        strokeWidth="3"
        strokeDasharray="4 8"
        strokeLinecap="round"
      />
      <path
        d="M334 110q21-18 52-1t49 23"
        stroke="#258d82"
        strokeWidth="3"
        strokeDasharray="4 8"
        strokeLinecap="round"
      />
      <g transform="translate(123 149)">
        <path
          d="M0 0C-27-27-29-39-29-47a29 29 0 1 1 58 0Q29-29 0 0"
          fill="#007d70"
          stroke="#fff"
          strokeWidth="4"
        />
        <path d="m-15-48 15-12 15 12v14H5v-10H-5v10h-10Z" fill="white" />
      </g>
      <path
        d="m444 393-5-7m10 6 3-8m-232 41-2-7m7 6 4-7m325-91 2-8m-8 8-3-5"
        stroke="#49ac88"
        strokeLinecap="round"
        strokeWidth="3"
      />
      <g fill="#ffb44b">
        {[
          [36, 316],
          [43, 308],
          [170, 409],
          [178, 414],
          [561, 319],
        ].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="3" />
        ))}
      </g>
    </svg>
  );
}
