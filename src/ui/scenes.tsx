import { useEffect, useRef, type ReactNode } from 'react'
import { cx } from './format'
import { calm } from './motion'
import './scenes.css'

/** A small moving picture. Decorative: the text next to it says it all. Stands still while out of sight. */
function Scene({ children, className, box = '0 0 200 130' }: { children: ReactNode; className?: string; box?: string }) {
  const ref = useRef<SVGSVGElement>(null)
  useEffect(() => {
    const svg = ref.current!
    const watcher = new IntersectionObserver(([entry]) => {
      svg.toggleAttribute('data-paused', !entry.isIntersecting)
      // the cloth of the flag is moved by the picture itself, not by the styles
      if (entry.isIntersecting) svg.unpauseAnimations()
      else svg.pauseAnimations()
    })
    watcher.observe(svg)
    return () => watcher.disconnect()
  }, [])
  return (
    <svg ref={ref} viewBox={box} fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cx('scene block w-full', className)}>
      {children}
    </svg>
  )
}

/** Loading. */
export function BookScene() {
  return (
    <Scene>
      <rect x="40" y="38" width="120" height="70" rx="6" fill="#4338ca" />
      <rect x="46" y="34" width="54" height="68" rx="3" fill="#e0e7ff" />
      <rect x="100" y="34" width="54" height="68" rx="3" fill="#eef2ff" />
      <path d="M54 50h36M54 62h30M54 74h36M110 50h36M110 62h28M110 74h36" stroke="#a5b4fc" strokeWidth="4" />
      <rect className="scene-page" x="100" y="34" width="54" height="68" rx="3" fill="#c7d2fe" />
    </Scene>
  )
}

/** Data is being encrypted. */
export function LockScene() {
  return (
    <Scene>
      <g className="scene-sheet">
        <rect x="26" y="58" width="34" height="42" rx="4" fill="#c7d2fe" />
        <path d="M33 70h20M33 80h14" stroke="#6366f1" strokeWidth="3" />
      </g>
      <path className="scene-shackle" d="M98 64V46a20 20 0 0 1 40 0v18" stroke="#94a3b8" strokeWidth="8" />
      <rect x="84" y="58" width="68" height="54" rx="10" fill="#4f46e5" />
      <circle cx="118" cy="80" r="7" fill="#eef2ff" />
      <path d="M118 82v14" stroke="#eef2ff" strokeWidth="5" />
    </Scene>
  )
}

/** A free day. */
export function CatScene() {
  return (
    <Scene>
      <ellipse cx="100" cy="108" rx="66" ry="10" fill="#6366f1" />
      <g className="scene-breath">
        <ellipse cx="106" cy="84" rx="46" ry="25" fill="#f59e0b" />
        <path d="M110 62q8 8 4 16M126 65q8 8 4 16" stroke="#b45309" strokeWidth="4" />
      </g>
      <path d="M52 74l3-18 12 9h8l12-9 3 18z" fill="#f59e0b" />
      <circle cx="71" cy="84" r="20" fill="#fbbf24" />
      <path d="M59 84q4 4 8 0M75 84q4 4 8 0" stroke="#78350f" strokeWidth="2.5" />
      <circle cx="71" cy="91" r="2.5" fill="#be185d" />
      <path d="M148 92q14 16-16 16h-38" stroke="#d97706" strokeWidth="9" />
      <path className="scene-z" d="M94 44h11l-11 12h11" stroke="#818cf8" strokeWidth="3" />
    </Scene>
  )
}

/** Nobody owes anything. */
export function PiggyScene() {
  return (
    <Scene>
      <g className="scene-coin">
        <circle cx="100" cy="18" r="10" fill="#fbbf24" />
        <path d="M100 13v10" stroke="#b45309" strokeWidth="3" />
      </g>
      <g className="scene-pig">
        <path d="M52 78q-12-2-8-12" stroke="#f472b6" strokeWidth="4" />
        <rect x="72" y="96" width="12" height="18" rx="4" fill="#db2777" />
        <rect x="116" y="96" width="12" height="18" rx="4" fill="#db2777" />
        <path d="M126 58l16-12 2 20z" fill="#db2777" />
        <ellipse cx="100" cy="80" rx="48" ry="30" fill="#f472b6" />
        <rect x="142" y="72" width="14" height="18" rx="6" fill="#db2777" />
        <circle cx="130" cy="74" r="3" fill="#500724" />
        <path d="M88 55h24" stroke="#831843" strokeWidth="4" />
      </g>
    </Scene>
  )
}

/** No notes yet. */
export function PencilScene() {
  return (
    <Scene>
      <rect x="42" y="22" width="116" height="92" rx="8" fill="#eef2ff" stroke="#c7d2fe" />
      <rect x="42" y="22" width="14" height="92" rx="4" fill="#6366f1" />
      <path d="M70 46h70M70 94h52" stroke="#c7d2fe" strokeWidth="4" />
      <path className="scene-line" pathLength={100} d="M70 72h76" stroke="#4f46e5" strokeWidth="4" />
      <g className="scene-pencil">
        <path d="M70 72l4-12 22-26 9 8-22 26z" fill="#f59e0b" />
        <path d="M70 72l4-12 9 8z" fill="#78350f" />
      </g>
    </Scene>
  )
}

const CLOTH = { x: 114, y: 11, length: 34, height: 19, steps: 12, frames: 12 }

/** The cloth at a moment (0 to 1) of its wave, which runs from the pole and grows on its way; the edge at the pole is still. */
function cloth(moment: number) {
  const { x, y, length, height, steps } = CLOTH
  const top = Array.from({ length: steps + 1 }, (_, i) => {
    const along = i / steps
    return [x + along * length, y + 3.4 * along ** 0.8 * Math.sin((along * 1.15 - moment) * 2 * Math.PI)]
  })
  const line = [...top, ...[...top].reverse().map(([px, py]) => [px, py + height])]
  return `M${line.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}Z`
}
const WAVE = Array.from({ length: CLOTH.frames + 1 }, (_, i) => cloth(i / CLOTH.frames)).join(';')

/** A goal is reached: the flag goes up, then the cloth keeps waving. */
export function FlagScene() {
  return (
    <Scene>
      <path d="M18 112L66 58l44 54z" fill="#818cf8" />
      <path d="M54 112L112 42l62 70z" fill="#4f46e5" />
      <path d="M112 42l-17 21 10-3 7 7 8-7 10 3z" fill="#eef2ff" />
      <path d="M112 44V8" stroke="#94a3b8" strokeWidth="3" />
      <g className="scene-raise">
        <path d={cloth(0)} fill="#f43f5e">
          {!calm() && <animate attributeName="d" values={WAVE} dur="1.9s" repeatCount="indefinite" />}
        </path>
      </g>
      <circle className="scene-star" cx="82" cy="24" r="5" fill="#fbbf24" />
      <circle className="scene-star" cx="164" cy="42" r="4" fill="#34d399" />
      <circle className="scene-star" cx="60" cy="38" r="3.5" fill="#f472b6" />
    </Scene>
  )
}

/** No internet: the plane waits. `flying`: what waited has been sent. */
export function PlaneScene({ flying = false }: { flying?: boolean }) {
  return (
    <Scene box="30 20 140 90">
      <path d="M44 92q12-10 24 0h-24zM118 98q9-8 18 0h-18z" fill="#c7d2fe" stroke="#c7d2fe" strokeWidth="4" />
      {/* the key starts the flight anew instead of going on with the waiting */}
      <g key={String(flying)} className={flying ? 'scene-fly' : 'scene-hover'}>
        <path d="M58 66l86-34-30 52-20-14z" fill="#818cf8" />
        <path d="M144 32L88 70l4 20 9-15z" fill="#4338ca" />
        <path d="M144 32L58 66l30 4z" fill="#a5b4fc" />
      </g>
    </Scene>
  )
}

/** Nothing found. */
export function MagnifierScene() {
  return (
    <Scene>
      <rect x="46" y="18" width="96" height="98" rx="8" fill="#eef2ff" stroke="#c7d2fe" />
      <path d="M60 38h56M60 54h68M60 70h48M60 86h62M60 102h36" stroke="#c7d2fe" strokeWidth="4" />
      <g className="scene-look">
        <path d="M134 80l18 18" stroke="#4338ca" strokeWidth="9" />
        <circle cx="120" cy="66" r="19" fill="#bae6fd" fillOpacity="0.75" stroke="#4f46e5" strokeWidth="6" />
        <path d="M110 62q3-8 11-8" stroke="#fff" strokeWidth="3" />
      </g>
    </Scene>
  )
}

const ripple = (y: number) => `M-40 ${y}${'q10-7 20 0t20 0'.repeat(7)}V130H-40Z`

/** Holidays; stands on the blue card of a break. */
export function BeachScene() {
  return (
    <Scene className="overflow-hidden rounded-2xl">
      <rect width="200" height="130" fill="#7dd3fc" />
      <circle cx="156" cy="32" r="15" fill="#fde047" />
      <path className="scene-wave-back" d={ripple(70)} fill="#0284c7" />
      <path className="scene-wave" d={ripple(80)} fill="#0369a1" />
      <path d="M0 104q60-14 200-4v30H0z" fill="#fcd34d" />
      <path d="M44 112l50-2M54 111l-8 12M88 110l8 12" stroke="#92400e" strokeWidth="4" />
      <path d="M44 109l-16-32M44 109h48" stroke="#f43f5e" strokeWidth="7" />
      <path d="M124 116l8-62" stroke="#92400e" strokeWidth="4" />
      <path d="M96 60q8-28 38-24 26 4 28 32z" fill="#f43f5e" />
      <path d="M118 63q2-22 16-27 10 8 8 30z" fill="#fff1f2" />
    </Scene>
  )
}

/** Something went wrong. */
export function PlugScene() {
  return (
    <Scene>
      <rect x="128" y="36" width="46" height="58" rx="10" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="3" />
      <circle cx="151" cy="65" r="14" fill="#cbd5e1" />
      <circle cx="146" cy="59" r="2.8" fill="#475569" />
      <circle cx="146" cy="71" r="2.8" fill="#475569" />
      <g className="scene-plug">
        <path d="M-10 104q36 14 48-12 8-27 30-27" stroke="#6366f1" strokeWidth="6" />
        <path d="M66 50h16q12 0 12 15t-12 15H66z" fill="#4f46e5" />
        <path d="M95 59h13M95 71h13" stroke="#94a3b8" strokeWidth="5" />
      </g>
    </Scene>
  )
}

/** All lessons of the day are held. `night`: it is evening already; `once`: seen for the first time today. */
export function DayDoneScene({ night, once }: { night: boolean; once: boolean }) {
  return (
    <Scene className={cx('overflow-hidden rounded-2xl', once && 'scene-once')}>
      <rect width="200" height="130" fill={night ? '#312e81' : '#bae6fd'} />
      {night && <path d="M28 26h.1M62 44h.1M94 18h.1M176 52h.1M40 62h.1M120 40h.1" stroke="#e0e7ff" strokeWidth="3" />}
      {/* the moon with its shade in the colour of the sky */}
      <g className="scene-orb">
        <circle cx="148" cy="36" r="16" fill={night ? '#fde68a' : '#fbbf24'} />
        {night && <circle cx="141" cy="31" r="13" fill="#312e81" />}
      </g>
      <path d="M0 92q50-34 104-8t96-10v56H0z" fill={night ? '#4338ca' : '#4ade80'} />
      <path d="M0 110q70-20 200-2v22H0z" fill={night ? '#3730a3' : '#22c55e'} />
      <path d="M56 76l24-20 24 20z" fill="#f43f5e" />
      <rect x="62" y="76" width="36" height="30" fill="#e0e7ff" />
      <rect className="scene-light" x="68" y="82" width="9" height="10" rx="1.5" fill={night ? '#fbbf24' : '#7dd3fc'} />
      <rect className="scene-light" x="83" y="82" width="9" height="10" rx="1.5" fill={night ? '#fbbf24' : '#7dd3fc'} />
    </Scene>
  )
}

/** A birthday; the candle burns on the day itself. */
export function CakeScene({ lit }: { lit: boolean }) {
  return (
    <Scene box="50 8 100 100">
      <ellipse cx="100" cy="98" rx="44" ry="6" fill="#fce7f3" />
      <rect x="64" y="60" width="72" height="37" rx="7" fill="#fbbf24" />
      <path d="M64 67q0-9 9-9h54q9 0 9 9v7q-6 9-12 0-6 9-12 0-6 9-12 0-6 9-12 0-6 9-12 0-6 9-12 0z" fill="#fff1f2" />
      <rect x="96" y="36" width="8" height="22" rx="2" fill="#a5f3fc" />
      <path d="M97 48l6-5" stroke="#0891b2" strokeWidth="2.5" />
      {lit && (
        <g className="scene-flame">
          <path d="M100 14q9 11 6 17-6 6-12 0-3-6 6-17z" fill="#fb923c" />
          <path d="M100 22q4 6 2.5 9-2.5 2.5-5 0-1.5-3 2.5-9z" fill="#fef08a" />
        </g>
      )}
    </Scene>
  )
}

/** The first student: the door opens. */
export function DoorScene() {
  return (
    <Scene>
      <path d="M20 116h160" stroke="#a5b4fc" strokeWidth="4" />
      <rect x="70" y="18" width="60" height="98" rx="3" fill="#fef3c7" stroke="#4338ca" strokeWidth="6" />
      <path className="scene-glow" d="M73 116h54l26 12H52z" fill="#fde68a" />
      <circle className="scene-glow" cx="108" cy="66" r="9" fill="#818cf8" />
      <path className="scene-glow" d="M92 113q0-32 16-32t16 32z" fill="#6366f1" />
      <g className="scene-door">
        <rect x="73" y="21" width="54" height="93" fill="#6366f1" />
        <rect x="81" y="31" width="38" height="28" rx="2" fill="#4f46e5" />
        <rect x="81" y="72" width="38" height="32" rx="2" fill="#4f46e5" />
        <circle cx="119" cy="66" r="3.5" fill="#fbbf24" />
      </g>
    </Scene>
  )
}
