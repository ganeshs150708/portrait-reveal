/**
 * revealEngine – pure canvas pixel processing for the portrait reveal.
 *
 * Pipeline (progress p: 0 → 1):
 *   A  glowing dithered pixels pop in (bright / centre cells first)
 *   B  the pixel field merges through finer and finer blocks
 *   C  blocks resolve into the untouched original photograph
 * An RGB-split glitch fires in short bursts on top of every stage.
 * The photograph itself is never altered: only drawn, down-sampled and
 * cross-faded. Aspect ratio is always preserved (contain / cover).
 */

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
]
const LEVELS = 6 // colour levels per channel for the dither palette
const BLOCKS = [8, 5, 3, 2] // mip block sizes (px) before the full-res image
const BG = '#04060d'

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (v) => {
  v = clamp01(v)
  return v * v * (3 - 2 * v)
}
const easeOut = (v) => 1 - Math.pow(1 - clamp01(v), 3)

// deterministic hash noise 0..1
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

export function createRevealEngine(canvas, img, { fit = 'contain', focusY = 0.35 } = {}) {
  const ctx = canvas.getContext('2d', { alpha: false })
  let W = 0
  let H = 0
  let base = null // final photograph composed to canvas size
  let mips = [] // [{canvas, scale}]
  let cell = 4
  let cols = 0
  let rows = 0
  let delays = null
  let groups = [] // [{style, idx:Int32Array}]
  let layer = null // particle layer
  let glow = null // low-res glow buffer
  let frame = null // scratch frame for glitch
  let chan = null // R,G,B scratch canvases
  let staticDrawn = false

  function drawFit(c, x, y, w, h, mode) {
    const iw = img.naturalWidth
    const ih = img.naturalHeight
    const s = mode === 'cover' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih)
    const dw = iw * s
    const dh = ih * s
    const dx = x + (w - dw) / 2
    let dy = y + (h - dh) / 2
    if (mode === 'cover') dy = y + (h - dh) * focusY
    c.drawImage(img, dx, dy, dw, dh)
  }

  function resize(cssW, cssH, dpr = 1) {
    const maxW = 1100
    const scale = Math.min(dpr, maxW / cssW, 1.75)
    W = Math.round(cssW * scale)
    H = Math.round(cssH * scale)
    canvas.width = W
    canvas.height = H
    staticDrawn = false

    // 1. final photograph (aspect preserved). Side bars get a darkened, blurred
    //    copy of the same photo so the face itself is never stretched or edited.
    base = makeCanvas(W, H)
    const b = base.getContext('2d')
    b.fillStyle = BG
    b.fillRect(0, 0, W, H)
    if (fit === 'contain') {
      b.save()
      if ('filter' in b) b.filter = `blur(${Math.round(W / 40)}px) brightness(0.38) saturate(1.2)`
      else b.globalAlpha = 0.25
      drawFit(b, -W * 0.05, -H * 0.05, W * 1.1, H * 1.1, 'cover')
      b.restore()
    }
    drawFit(b, 0, 0, W, H, fit)

    // 2. block mips (coarse → fine)
    mips = BLOCKS.map((blk) => {
      const px = Math.max(blk * (W / 640), 1.5)
      const t = makeCanvas(W / px, H / px)
      const tc = t.getContext('2d')
      tc.imageSmoothingEnabled = true
      tc.imageSmoothingQuality = 'high'
      tc.drawImage(base, 0, 0, t.width, t.height)
      return t
    })

    // 3. dithered cell field
    cell = Math.max(3, Math.round(W / (W < 520 ? 100 : 150)))
    cols = Math.ceil(W / cell)
    rows = Math.ceil(H / cell)
    const sm = makeCanvas(cols, rows)
    const sc = sm.getContext('2d', { willReadFrequently: true })
    sc.drawImage(base, 0, 0, cols, rows)
    const data = sc.getImageData(0, 0, cols, rows).data
    const n = cols * rows
    delays = new Float32Array(n)
    const palette = new Map()
    const step = 255 / (LEVELS - 1)
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x
        const r = data[i * 4]
        const g = data[i * 4 + 1]
        const bl = data[i * 4 + 2]
        const lum = (0.2126 * r + 0.7152 * g + 0.0722 * bl) / 255
        const th = (BAYER4[y & 3][x & 3] / 16 - 0.5) * step
        const q = (v) => Math.max(0, Math.min(LEVELS - 1, Math.round((v + th) / step)))
        const key = q(r) * 100 + q(g) * 10 + q(bl)
        const rad = Math.hypot(x / cols - 0.5, (y / rows - 0.45) * 0.9) / 0.6
        // bright + central cells light up first, with noise so it sparkles
        delays[i] = clamp01(0.42 * rad + 0.3 * (1 - Math.pow(lum, 0.75)) + 0.28 * hash(i))
        if (lum < 0.045) {
          delays[i] = 2 // never drawn: stays as dark screen
          continue
        }
        let arr = palette.get(key)
        if (!arr) palette.set(key, (arr = []))
        arr.push(i)
      }
    }
    groups = []
    for (const [key, arr] of palette) {
      const r = Math.round(Math.floor(key / 100) * step)
      const g = Math.round(Math.floor((key % 100) / 10) * step)
      const bl = Math.round((key % 10) * step)
      groups.push({ style: `rgb(${r},${g},${bl})`, idx: Int32Array.from(arr) })
    }

    layer = makeCanvas(W, H)
    glow = makeCanvas(W / 5, H / 5)
    frame = makeCanvas(W, H)
    chan = [makeCanvas(W, H), makeCanvas(W, H), makeCanvas(W, H)]
  }

  /** burst schedule: returns 0..1 glitch strength */
  function glitchAt(p, t) {
    const bursts = [
      [0.0, 0.05, 1],
      [0.28, 0.34, 0.8],
      [0.52, 0.57, 0.7],
      [0.76, 0.82, 0.6],
      [0.93, 0.97, 0.5],
    ]
    let g = 0
    for (const [a, b, s] of bursts) {
      if (p >= a && p <= b) {
        const k = Math.sin(((p - a) / (b - a)) * Math.PI)
        const flick = hash(Math.floor(t * 24)) > 0.3 ? 1 : 0.25
        g = Math.max(g, k * s * flick)
      }
    }
    return g
  }

  function drawParticles(p, t, alpha) {
    const l = layer.getContext('2d')
    l.clearRect(0, 0, W, H)
    const prog = clamp01(p / 0.52)
    const flickerT = Math.floor(t * 12)
    for (const grp of groups) {
      l.fillStyle = grp.style
      const idx = grp.idx
      for (let k = 0; k < idx.length; k++) {
        const i = idx[k]
        const a = (prog * 1.45 - delays[i] * 1.0) / 0.45
        if (a <= 0) continue
        const s = easeOut(a)
        // tiny glowing dot → full dithered pixel
        let size = cell * (0.22 + 0.78 * s)
        if (a < 1 && hash(i + flickerT * 1.37) > 0.82) size *= 0.6
        const x = (i % cols) * cell + (cell - size) / 2
        const y = ((i / cols) | 0) * cell + (cell - size) / 2
        l.fillRect(x, y, size, size)
      }
    }
    // glow: cheap blur by down/up-scaling the layer
    const g = glow.getContext('2d')
    g.clearRect(0, 0, glow.width, glow.height)
    g.drawImage(layer, 0, 0, glow.width, glow.height)

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.drawImage(layer, 0, 0)
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = alpha * 0.9
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(glow, 0, 0, W, H)
    ctx.restore()
  }

  function drawMergeStages(p) {
    // q: 0 → 1 over the merge phase. Levels: mip0..mipN, then full-res base.
    const q = clamp01((p - 0.38) / 0.52)
    if (q <= 0) return
    const all = [...mips, base]
    const f = q * (all.length - 1)
    const i = Math.min(all.length - 2, Math.floor(f))
    const frac = smooth(f - i)
    const fadeIn = smooth(q * 5) // first mip fades in from the particles
    const draw = (c, a, blocky) => {
      ctx.save()
      ctx.globalAlpha = a
      ctx.imageSmoothingEnabled = !blocky
      ctx.drawImage(c, 0, 0, W, H)
      ctx.restore()
    }
    draw(all[i], fadeIn, i < all.length - 1)
    if (frac > 0.001) draw(all[i + 1], frac * fadeIn, i + 1 < all.length - 1)
  }

  function composeFrame(p, t) {
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.fillStyle = BG
    ctx.fillRect(0, 0, W, H)
    const mergeQ = clamp01((p - 0.38) / 0.52)
    const particleAlpha = 1 - smooth((mergeQ - 0.15) / 0.5)
    if (particleAlpha > 0.01) drawParticles(p, t, particleAlpha)
    drawMergeStages(p)
  }

  function applyGlitch(g, t) {
    const fc = frame.getContext('2d')
    fc.clearRect(0, 0, W, H)
    fc.drawImage(canvas, 0, 0)
    const dx = Math.round(g * W * 0.018 * (0.5 + hash(Math.floor(t * 30))))
    const cols3 = ['#f00', '#0f0', '#00f']
    const offs = [dx, 0, -dx]
    chan.forEach((c, k) => {
      const cc = c.getContext('2d')
      cc.globalCompositeOperation = 'source-over'
      cc.clearRect(0, 0, W, H)
      cc.drawImage(frame, 0, 0)
      cc.globalCompositeOperation = 'multiply'
      cc.fillStyle = cols3[k]
      cc.fillRect(0, 0, W, H)
    })
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = BG
    ctx.fillRect(0, 0, W, H)
    ctx.globalCompositeOperation = 'lighter'
    chan.forEach((c, k) => ctx.drawImage(c, offs[k], 0))
    // horizontal slice displacement
    ctx.globalCompositeOperation = 'source-over'
    const bands = 2 + Math.floor(g * 5)
    for (let b = 0; b < bands; b++) {
      const seed = Math.floor(t * 20) * 7 + b
      const y = Math.floor(hash(seed) * H)
      const h = Math.max(2, Math.floor(hash(seed + 99) * H * 0.07))
      const shift = (hash(seed + 5) - 0.5) * W * 0.07 * g
      ctx.drawImage(frame, 0, y, W, h, shift, y, W, h)
    }
  }

  function render(p, t) {
    if (!base) return
    if (p >= 1) {
      if (staticDrawn) return
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      ctx.drawImage(base, 0, 0)
      staticDrawn = true
      return
    }
    staticDrawn = false
    composeFrame(p, t)
    const g = glitchAt(p, t)
    if (g > 0.05) applyGlitch(g, t)
  }

  /** paint the finished portrait immediately (reduced motion, replay end) */
  function renderFinal() {
    render(1, 0)
  }

  return { resize, render, renderFinal }
}
