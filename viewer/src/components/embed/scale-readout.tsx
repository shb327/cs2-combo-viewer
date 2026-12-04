import { useEffect, useState, type RefObject } from 'react'

/**
 * A testing aid: how finely the embed draws, measured from its canvas (drawing buffer ÷ size on screen), next to the
 * screen's pixel ratio, the animation frame rate the page gets, and whether the page has been clicked. Only in the dev
 * server or a build made with VITE_SCALE_READOUT=1, and only with `debug=1`.
 */
export const SCALE_READOUT = import.meta.env.DEV || import.meta.env.VITE_SCALE_READOUT === '1'

interface Reading { text: string; changes: string[] }

export function ScaleReadout({ container }: { container: RefObject<HTMLDivElement | null> }) {
  const [reading, setReading] = useState<Reading>({ text: 'waiting for the canvas', changes: [] })

  useEffect(() => {
    const start = performance.now()
    const intervals: number[] = []
    const changes: string[] = []
    let last = 0, frame = 0, lastScale = 0, clicked: number | null = null
    const onPointer = () => { clicked ??= performance.now() - start }
    window.addEventListener('pointerdown', onPointer, true)
    const step = (t: number) => {
      if (last) intervals.push(t - last)
      if (intervals.length > 120) intervals.shift()
      last = t
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    const timer = window.setInterval(() => {
      const canvas = container.current?.querySelector('canvas')
      if (!canvas || !canvas.clientWidth) return
      const scale = canvas.width / canvas.clientWidth
      const secs = ((performance.now() - start) / 1000).toFixed(1)
      if (Math.abs(scale - lastScale) > 1e-3) {
        changes.push(`${scale.toFixed(2)}× at ${secs} s`)
        if (changes.length > 6) changes.shift()
        lastScale = scale
      }
      const sorted = [...intervals].sort((a, b) => a - b)
      const median = sorted.length ? sorted[sorted.length >> 1] : 0
      const mean = intervals.length ? intervals.reduce((a, b) => a + b, 0) / intervals.length : 0
      const gl = canvas.getContext('webgl2')
      const samples = gl ? gl.getParameter(gl.SAMPLES) as number : 0
      const framed = window.top !== window ? `framed by ${location.ancestorOrigins?.[0] ?? document.referrer ?? '?'}` : 'not framed'
      setReading({
        text: [
          `scale ${scale.toFixed(2)}× (screen ${devicePixelRatio}×), buffer ${canvas.width}×${canvas.height} for ${canvas.clientWidth}×${canvas.clientHeight} CSS px`,
          `frames ${mean ? (1000 / mean).toFixed(1) : '?'} fps (median ${median.toFixed(1)} ms), antialias ${samples}× samples`,
          `${framed}; ${clicked === null ? 'not clicked' : `clicked at ${(clicked / 1000).toFixed(1)} s`}; ${secs} s`,
        ].join('\n'),
        changes: [...changes],
      })
    }, 500)
    return () => {
      cancelAnimationFrame(frame)
      window.clearInterval(timer)
      window.removeEventListener('pointerdown', onPointer, true)
    }
  }, [container])

  return (
    <pre className="pointer-events-none absolute left-2 top-2 z-20 m-0 whitespace-pre rounded bg-black/70 px-2 py-1 font-mono text-[11px] leading-snug text-white">
      {reading.text}
      {reading.changes.length > 0 && `\nscale changes: ${reading.changes.join(', ')}`}
    </pre>
  )
}
