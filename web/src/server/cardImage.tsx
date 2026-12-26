import { ImageResponse } from 'next/og'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { raceName } from './slack.ts'
import { playableRaces } from '../warriors.ts'

// The picture of a battle for Slack and link previews: both commanders face each other,
// with "VS" before the result and the series score after it. Only a spectator token opens it.

// Cinzel for the heading words, Manrope (the site's typeface) for warrior names. Both OFL.
const fontFile = (name: string) => readFile(join(process.cwd(), 'src/server/fonts', name))
let fonts: Promise<{ name: string; data: ArrayBuffer; weight: 700 | 800; style: 'normal' }[]> | undefined
function loadFonts() {
  fonts ??= Promise.all([fontFile('Cinzel-Bold.ttf'), fontFile('Manrope-ExtraBold.ttf')]).then(([cinzel, manrope]) => [
    { name: 'Cinzel', data: cinzel.buffer.slice(cinzel.byteOffset, cinzel.byteOffset + cinzel.byteLength) as ArrayBuffer, weight: 700, style: 'normal' },
    { name: 'Manrope', data: manrope.buffer.slice(manrope.byteOffset, manrope.byteOffset + manrope.byteLength) as ArrayBuffer, weight: 800, style: 'normal' },
  ])
  return fonts
}

const art = new Map<string, Promise<string>>()
function portrait(race: string) {
  const known = playableRaces.find((r) => r === race) ?? 'human'
  if (!art.has(known))
    art.set(
      known,
      readFile(join(process.cwd(), 'public/landing', `duel-${known}.jpg`)).then(
        (bytes) => 'data:image/jpeg;base64,' + bytes.toString('base64'),
      ),
    )
  return art.get(known)!
}

const W = 1200,
  H = 630,
  half = W / 2
// Each army keeps its own colour, whichever seat it takes.
const colours: Record<string, string> = {
  human: '#5cb8ff',
  orc: '#ff8a3d',
  elf: '#7ed67a',
  undead: '#b58cff',
  beast: '#e8b04a',
}

function Panel({ src, mirrored, children }: { src?: string; mirrored?: boolean; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', position: 'relative', width: half, height: H, overflow: 'hidden', background: '#070b12' }}>
      {src && (
        // The commander stands in the right part of the source art. The left one is mirrored to face the centre.
        <img
          src={src}
          width={W}
          height={H}
          style={{
            position: 'absolute',
            top: 0,
            left: mirrored ? -40 : -560,
            ...(mirrored ? { transform: 'scaleX(-1)' } : {}),
          }}
        />
      )}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 220,
          display: 'flex',
          backgroundImage: 'linear-gradient(to bottom, rgba(7,11,18,0), rgba(7,11,18,0.92))',
        }}
      />
      {children}
    </div>
  )
}
function Name({ name, race, side }: { name: string; race: string; side: 'human' | 'orc' }) {
  return (
    <div
      style={{
        position: 'absolute',
        bottom: 36,
        ...(side === 'human' ? { left: 40 } : { right: 40 }),
        display: 'flex',
        flexDirection: 'column',
        alignItems: side === 'human' ? 'flex-start' : 'flex-end',
      }}
    >
      <div style={{ fontFamily: 'Cinzel', fontSize: 28, color: colours[race] ?? colours.human, letterSpacing: 3 }}>{raceName(race).toUpperCase()}</div>
      <div style={{ fontFamily: 'Manrope', fontSize: 50, color: '#fff', fontWeight: 800, maxWidth: half - 120, overflow: 'hidden' }}>
        {name}
      </div>
    </div>
  )
}

export interface CardView {
  human: { warrior: string; race: string }
  orc?: { warrior: string; race: string }
  score: { human: number; orc: number }
  finished: boolean
}
export async function cardImage(battle: CardView) {
  const { human, orc, score, finished } = battle
  const [left, right] = await Promise.all([portrait(human.race), orc ? portrait(orc.race) : undefined])
  const centre = finished ? `${score.human} : ${score.orc}` : 'VS'
  return new ImageResponse(
    (
      <div style={{ display: 'flex', width: W, height: H, background: '#070b12', fontFamily: 'Manrope' }}>
        <Panel src={left} mirrored>
          <Name name={human.warrior} race={human.race} side="human" />
        </Panel>
        <Panel src={right}>
          {orc ? (
            <Name name={orc.warrior} race={orc.race} side="orc" />
          ) : (
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: 'Cinzel',
                fontSize: 34,
                letterSpacing: 2,
                color: '#8a97a8',
              }}
            >
              Waiting for a challenger
            </div>
          )}
        </Panel>
        <div
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: half - 2,
            width: 4,
            display: 'flex',
            backgroundImage: `linear-gradient(to bottom, ${colours[human.race] ?? colours.human}, ${colours[orc?.race ?? ''] ?? '#3a4656'})`,
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: 40,
            left: half - 110,
            width: 220,
            height: 110,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 18,
            background: 'rgba(7,11,18,0.88)',
            border: '2px solid rgba(255,255,255,0.18)',
            fontFamily: 'Cinzel',
            fontSize: finished ? 66 : 60,
            fontWeight: 700,
            color: '#fff',
          }}
        >
          {centre}
        </div>
      </div>
    ),
    { width: W, height: H, fonts: await loadFonts(), headers: { 'Cache-Control': 'public, max-age=300' } },
  )
}
