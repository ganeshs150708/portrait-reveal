import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import CodeScreen from './CodeScreen'
import { createRevealEngine } from './revealEngine'
import './LaptopReveal.css'

/** Timeline in milliseconds */
const T = { code: 4200, reveal: 7500, hold: 2400, zoom: 5200 }

const COPY = {
  code: { title: 'My brain at 2AM', sub: "let's do something unnecessary.." },
  reveal: { title: 'And somehow', sub: 'it turned interesting..' },
}

/**
 * <LaptopReveal src="/portrait.jpg" />
 *
 * Props
 *  - src         portrait photograph (any aspect ratio, never stretched)
 *  - fit         'contain' (whole photo visible, default) | 'cover' (fills screen, crops)
 *  - focusY      0..1 vertical focus used by fit="cover"
 *  - onComplete  called when the zoom finishes and the section hands over
 *  - autoAdvance smooth-scroll to the next section when finished (cancelled if user scrolls)
 */
export default function LaptopReveal({
  src = '/portrait.jpg',
  fit = 'contain',
  focusY = 0.3,
  onComplete,
  autoAdvance = true,
  id,
}) {
  const reduced = useReducedMotion()
  const sectionRef = useRef(null)
  const screenRef = useRef(null)
  const canvasRef = useRef(null)
  const engineRef = useRef(null)
  const imgRef = useRef(null)
  const rafRef = useRef(0)
  const startRef = useRef(0)
  const userScrolled = useRef(false)
  const phaseRef = useRef('idle')

  const [phase, setPhase] = useState('idle') // idle | code | reveal | hold | zoom | done
  const [runKey, setRunKey] = useState(0)
  const [ready, setReady] = useState(false)

  const go = useCallback((p) => {
    phaseRef.current = p
    setPhase(p)
  }, [])

  // ---- load photo + build engine --------------------------------------
  useEffect(() => {
    let alive = true
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      if (!alive) return
      imgRef.current = img
      engineRef.current = createRevealEngine(canvasRef.current, img, { fit, focusY })
      sizeCanvas()
      setReady(true)
    }
    img.src = src
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, fit, focusY])

  function sizeCanvas() {
    const el = screenRef.current
    const eng = engineRef.current
    if (!el || !eng) return
    const r = el.getBoundingClientRect()
    // layout size (unaffected by the 3D transform)
    eng.resize(el.clientWidth || r.width, el.clientHeight || r.height, Math.min(window.devicePixelRatio || 1, 2))
    const p = phaseRef.current
    if (p === 'idle' || p === 'code') return
    if (p === 'reveal') return // loop repaints
    engineRef.current.renderFinal()
  }

  useEffect(() => {
    const el = screenRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let t
    const ro = new ResizeObserver(() => {
      clearTimeout(t)
      t = setTimeout(sizeCanvas, 120)
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  // ---- start when the section scrolls into view -------------------------
  useEffect(() => {
    const el = sectionRef.current
    if (!el || !ready) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && e.intersectionRatio > 0.45 && phaseRef.current === 'idle') {
          startRef.current = performance.now()
          go(reduced ? 'final' : 'code')
          if (reduced) engineRef.current.renderFinal()
        }
      },
      { threshold: [0.45] },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [ready, reduced, runKey, go])

  // ---- timeline loop -----------------------------------------------------
  useEffect(() => {
    if (phase === 'idle' || phase === 'done' || phase === 'final') return
    const tl = {
      code: T.code,
      reveal: T.code + T.reveal,
      hold: T.code + T.reveal + T.hold,
      zoom: T.code + T.reveal + T.hold + T.zoom,
    }
    const loop = (now) => {
      const el = now - startRef.current
      const eng = engineRef.current
      const cur = phaseRef.current
      if (el < tl.code) {
        // code screen only
      } else if (el < tl.reveal) {
        if (cur !== 'reveal') go('reveal')
        eng.render((el - tl.code) / T.reveal, el / 1000)
      } else if (el < tl.hold) {
        if (cur !== 'hold') {
          go('hold')
          eng.render(1, el / 1000)
        }
      } else if (el < tl.zoom) {
        if (cur !== 'zoom') go('zoom')
      } else {
        go('done')
        return
      }
      rafRef.current = requestAnimationFrame(loop)
    }
    rafRef.current = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(rafRef.current)
  }, [phase === 'idle' || phase === 'done' || phase === 'final', runKey, go]) // eslint-disable-line react-hooks/exhaustive-deps

  // pause the loop work when the tab is hidden
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) cancelAnimationFrame(rafRef.current)
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // ---- hand-over to next section ---------------------------------------
  useEffect(() => {
    if (phase !== 'done') return
    onComplete?.()
    if (!autoAdvance || userScrolled.current || reduced) return
    const next = sectionRef.current?.nextElementSibling
    next?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [phase]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const flag = () => {
      if (phaseRef.current !== 'idle') userScrolled.current = true
    }
    window.addEventListener('wheel', flag, { passive: true })
    window.addEventListener('touchmove', flag, { passive: true })
    return () => {
      window.removeEventListener('wheel', flag)
      window.removeEventListener('touchmove', flag)
    }
  }, [])

  const replay = () => {
    cancelAnimationFrame(rafRef.current)
    userScrolled.current = false
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    phaseRef.current = 'idle'
    setPhase('idle')
    setRunKey((k) => k + 1)
    const ctx = canvasRef.current.getContext('2d')
    ctx.fillStyle = '#04060d'
    ctx.fillRect(0, 0, canvasRef.current.width, canvasRef.current.height)
  }

  // ---- motion targets per phase -----------------------------------------
  const tilt = {
    idle: { rotateX: 14, rotateY: -22, scale: 1 },
    code: { rotateX: 11, rotateY: -18, scale: 1.04, transition: { duration: T.code / 1000, ease: 'easeInOut' } },
    reveal: { rotateX: 8, rotateY: -13, scale: 1.1, transition: { duration: T.reveal / 1000, ease: 'easeInOut' } },
    hold: { rotateX: 5, rotateY: -9, scale: 1.12, transition: { duration: T.hold / 1000, ease: 'easeOut' } },
    zoom: { rotateX: 0, rotateY: 0, scale: 1.55, transition: { duration: T.zoom / 1000, ease: [0.4, 0, 0.2, 1] } },
    done: { rotateX: 0, rotateY: 0, scale: 1.55, transition: { duration: 0.01 } },
    final: { rotateX: 5, rotateY: -9, scale: 1.12, transition: { duration: 0 } },
  }

  const copyKey = phase === 'idle' || phase === 'code' ? 'code' : phase === 'reveal' ? 'reveal' : null
  const showCode = phase === 'idle' || phase === 'code'
  const revealed = ['hold', 'zoom', 'done', 'final'].includes(phase)

  return (
    <section ref={sectionRef} id={id} className={`lr lr--${phase}`} aria-label="From code to portrait">
      <div className="lr__bg" aria-hidden="true">
        <span className="lr__stars" />
        <motion.span
          className="lr__halo"
          animate={{ opacity: revealed ? 1 : 0.35, scale: revealed ? 1.15 : 1 }}
          transition={{ duration: 1.8 }}
        />
      </div>

      <div className="lr__head">
        <AnimatePresence mode="wait">
          {copyKey && (
            <motion.div
              key={copyKey}
              initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -10, filter: 'blur(6px)' }}
              transition={{ duration: 0.55 }}
            >
              <h2 className="lr__title">{COPY[copyKey].title}</h2>
              <p className="lr__sub">{COPY[copyKey].sub}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <motion.div
        className="lr__stage"
        initial={false}
        animate={phase === 'zoom' || phase === 'done' ? { opacity: phase === 'done' ? 0 : 1 } : { opacity: 1 }}
        transition={{ duration: phase === 'done' ? 0.6 : 0.3, delay: phase === 'zoom' ? T.zoom / 1000 - 0.3 : 0 }}
      >
        <motion.div className="lr__scene" initial={tilt.idle} animate={tilt[phase]} style={{ transformPerspective: 1600 }}>
          <div className={`laptop ${revealed ? 'is-lit' : ''}`}>
            <div className="laptop__lid">
              <span className="laptop__cam" />
              <div ref={screenRef} className="laptop__screen">
                <motion.div
                  className="laptop__layer"
                  animate={{ opacity: showCode ? 1 : 0 }}
                  transition={{ duration: 0.35 }}
                >
                  <CodeScreen key={runKey} running={phase === 'code' || phase === 'idle'} />
                </motion.div>
                <canvas ref={canvasRef} className="laptop__canvas" role="img" aria-label="Portrait photograph" />
                <div className="laptop__scan" />
                <div className="laptop__vignette" />
                <div className="laptop__sheen" />
              </div>
            </div>
            <div className="laptop__hinge" />
            <div className="laptop__deck">
              <div className="laptop__keys" />
              <div className="laptop__pad" />
            </div>
          </div>
        </motion.div>
        <span className="lr__sparks" aria-hidden="true" />
      </motion.div>

      <button type="button" className={`lr__replay ${phase === 'done' ? 'show' : ''}`} onClick={replay}>
        ↻ replay
      </button>
      <div className="lr__fade" aria-hidden="true" />
    </section>
  )
}
