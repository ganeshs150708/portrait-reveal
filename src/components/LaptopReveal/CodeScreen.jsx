import { memo } from 'react'

const CODE = `// portrait.js  –  2:07 AM
import { loadImage } from './utils'

const CELL = 6
const LEVELS = 6

async function build(src) {
  const img = await loadImage(src)
  const grid = sample(img, CELL)

  // light up the bright pixels first
  grid.forEach((px, i) => {
    px.delay = (1 - px.lum) * 0.3 + noise(i)
    px.size = 0.22
  })
  return grid
}

function dither(px, x, y) {
  const t = BAYER[y & 3][x & 3] / 16
  return quantize(px.rgb + t, LEVELS)
}

function reveal(grid, t) {
  for (const px of grid) {
    const a = ease((t - px.delay) / 0.45)
    ctx.fillStyle = dither(px)
    ctx.fillRect(px.x, px.y, CELL * a, CELL * a)
  }
  if (t > 0.9) glitch({ rgb: 'split', amount: 0.4 })
}

// why am I doing this at 2am
build('me.jpg').then(grid => animate(grid))`

const KW = /^(import|from|const|let|async|await|function|return|for|of|if|new|export|default)$/
const TOKEN = /(\/\/.*$)|('[^']*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)(?=\()|([A-Za-z_$][\w$]*)|(\s+)|(.)/g

function highlight(line) {
  const out = []
  let m
  let k = 0
  TOKEN.lastIndex = 0
  while ((m = TOKEN.exec(line)) !== null) {
    const [txt, cm, str, num, fn, id] = m
    let cls = null
    if (cm) cls = 'c-com'
    else if (str) cls = 'c-str'
    else if (num) cls = 'c-num'
    else if (fn) cls = 'c-fn'
    else if (id) cls = KW.test(id) ? 'c-kw' : /^[A-Z_]{3,}$/.test(id) ? 'c-const' : 'c-id'
    out.push(
      cls ? (
        <span key={k++} className={cls}>
          {txt}
        </span>
      ) : (
        txt
      ),
    )
    if (txt.length === 0) TOKEN.lastIndex++
  }
  return out
}

const LINES = CODE.split('\n')
const FILES = ['index.html', 'style.css', 'portrait.js', 'utils.js', 'README.md']

function CodeScreen({ running }) {
  return (
    <div className="code" aria-hidden="true">
      <div className="code__title">
        <i style={{ background: '#ff5f57' }} />
        <i style={{ background: '#febc2e' }} />
        <i style={{ background: '#28c840' }} />
        <span>portrait.js — animated-portrait</span>
      </div>
      <div className="code__body">
        <div className="code__activity">
          {[0, 1, 2, 3].map((n) => (
            <b key={n} className={n === 0 ? 'on' : ''} />
          ))}
        </div>
        <div className="code__explorer">
          <small>EXPLORER</small>
          {FILES.map((f) => (
            <div key={f} className={f === 'portrait.js' ? 'on' : ''}>
              {f}
            </div>
          ))}
        </div>
        <div className="code__main">
          <div className="code__tabs">
            <span>index.html</span>
            <span className="on">portrait.js</span>
          </div>
          <div className="code__editor">
            <div className={`code__scroll ${running ? 'run' : ''}`}>
              {LINES.map((l, i) => (
                <div
                  key={i}
                  className="code__line"
                  style={{ animationDelay: running ? `${0.25 + i * 0.07}s` : '0s' }}
                >
                  <em>{i + 1}</em>
                  <code>{highlight(l)}</code>
                </div>
              ))}
              <span className="code__caret" />
            </div>
          </div>
        </div>
      </div>
      <div className="code__status">
        <span>⎇ main</span>
        <span>Ln 24, Col 9</span>
        <span>JavaScript</span>
      </div>
    </div>
  )
}

export default memo(CodeScreen)
