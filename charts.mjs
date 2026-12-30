// The charts. Drawn as SVG at the width they get, again when that changes. Every value is also in the table below them.
const NS = 'http://www.w3.org/2000/svg'
let made = 0

export const money = (v, sign = false, digits = 2) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: sign ? 'exceptZero' : 'negative',
  })
    .format(v)
    .replace('-', '−')

function add(parent, tag, attributes, text) {
  const el = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attributes || {})) el.setAttribute(k, v)
  if (text !== undefined) el.textContent = text
  parent.append(el)
  return el
}

/** Round numbers from below `low` to above `high`, about `many` of them. */
export function ticks(low, high, many = 4) {
  high = Math.max(high, low + 0.04) // a line that has not moved yet gets a few cents of room
  const raw = (high - low) / many
  const ten = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((x) => x * ten).find((x) => x >= raw * 0.999)
  const out = []
  for (let i = Math.floor(low / step + 1e-9); i * step < high + step * 0.999; i++) out.push(+(i * step).toFixed(10))
  return out
}
/** The same around zero. What is too small to be seen on the other side of it gets no room of its own. */
function aroundZero(values, many) {
  const low = Math.min(0, ...values)
  const high = Math.max(0, ...values)
  return ticks(low > high * -0.03 ? 0 : low, high < low * -0.03 ? 0 : high, many)
}
const digitsFor = (list) => (list.every((v) => Number.isInteger(v)) ? 0 : 2)

/** Draws now and whenever the width changes. Returns the way to stop. */
function live(box, draw) {
  let width = 0
  const redraw = () => {
    const w = Math.round(box.clientWidth)
    if (!w || w === width) return
    width = w
    draw(w)
  }
  const watch = new ResizeObserver(redraw)
  watch.observe(box)
  redraw()
  return () => watch.disconnect()
}

function frame(box, w, h, label) {
  box.replaceChildren()
  const svg = add(box, 'svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}`, role: 'img', tabindex: 0, 'aria-label': label })
  const tip = document.createElement('div')
  tip.className = 'tip'
  tip.setAttribute('aria-live', 'polite')
  tip.hidden = true
  box.append(tip)
  return { svg, tip }
}

let open // the chart whose box is showing, and the way to hide it
globalThis.document?.addEventListener('pointerdown', (e) => open && !open[0].contains(e.target) && open[1]())

/** The box follows the mouse, or stays where a finger tapped until the next tap elsewhere. */
function point(svg, show, hide) {
  const at = (e) => {
    open = [svg, hide]
    show(e.clientX - svg.getBoundingClientRect().left)
  }
  svg.addEventListener('pointerdown', at)
  svg.addEventListener('pointermove', at)
  svg.addEventListener('pointercancel', hide) // the finger scrolls the page
  svg.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && hide())
  svg.addEventListener('blur', hide)
}

function tell(tip, box, x, y, lines) {
  tip.replaceChildren(
    ...lines.map((text, i) => {
      const el = document.createElement(i ? 'span' : 'b')
      el.textContent = text
      return el
    }),
  )
  tip.hidden = false
  const w = tip.offsetWidth
  tip.style.left = Math.min(Math.max(x - w / 2, 0), box.clientWidth - w) + 'px'
  tip.style.top = Math.max(y - tip.offsetHeight - 14, 0) + 'px'
}

function grid(svg, list, y, left, right, digits = digitsFor(list)) {
  for (const v of list) {
    add(svg, 'line', { x1: left, x2: right, y1: y(v), y2: y(v), class: v === 0 ? 'zero' : 'grid' })
    add(svg, 'text', { x: left - 10, y: y(v) + 4, class: 'axis end' }, money(v, false, digits))
  }
}

const DAY = 86_400_000
const HOUR = 3_600_000
const clock = (t) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
const hour = (t) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric' })
export const date = (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
export const moment = (t) => date(t) + ', ' + clock(t)

function timeTicks(from, to, room) {
  const many = Math.max(2, Math.floor(room / (room < 500 ? 66 : 90)))
  const out = []
  if (to - from <= 1.6 * DAY) {
    const step = [1, 2, 3, 4, 6, 12].find((h) => (to - from) / (h * HOUR) <= many) || 24
    const d = new Date(from)
    d.setMinutes(0, 0, 0)
    d.setHours(Math.ceil(d.getHours() / step) * step)
    for (; d <= to; d.setHours(d.getHours() + step)) if (+d >= from) out.push([+d, hour(+d)])
  } else {
    const step = Math.max(1, Math.ceil((to - from) / DAY / many))
    const d = new Date(from)
    d.setHours(24, 0, 0, 0)
    for (; d <= to; d.setDate(d.getDate() + step)) out.push([+d, date(+d)])
  }
  return out
}

/** Profit over time: above zero in one colour, below in the other. A pause in the line means the bot was off. */
export function line(box, points, { gap, label }) {
  return live(box, (w) => {
    const small = w < 560
    const h = small ? 220 : 300
    const { svg, tip } = frame(box, w, h, label)
    const id = 'c' + ++made
    const values = points.map((p) => p[1])
    const marks = aroundZero(values, small ? 3 : 4)
    const left = small ? 46 : 58
    const right = w - (small ? 14 : 66)
    const top = 14
    const bottom = h - 30
    const from = points[0][0]
    const to = points.at(-1)[0]
    const x = (t) => (to === from ? right : left + ((t - from) / (to - from)) * (right - left))
    const low = marks[0]
    const high = marks.at(-1)
    const y = (v) => bottom - ((v - low) / (high - low)) * (bottom - top)
    grid(svg, marks, y, left, right)
    for (const [t, text] of timeTicks(from, to, right - left))
      if (x(t) > left + 16 && x(t) < right - 12) add(svg, 'text', { x: x(t), y: h - 8, class: 'axis mid' }, text)
    const defs = add(svg, 'defs')
    for (const [name, a, b] of [['up', top - 6, y(0)], ['down', y(0), bottom + 6]])
      add(add(defs, 'clipPath', { id: id + name }), 'rect', { x: 0, y: a, width: w, height: Math.max(b - a, 0) })
    const runs = [[]]
    points.forEach((p, i) => {
      if (i && p[0] - points[i - 1][0] > (p[2] ?? gap)) {
        const [a, b] = [points[i - 1], p]
        add(svg, 'line', { x1: x(a[0]), y1: y(a[1]), x2: x(b[0]), y2: y(b[1]), class: 'off' })
        runs.push([])
      }
      runs.at(-1).push(p)
    })
    for (const run of runs) {
      const path = 'M' + run.map((p) => x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1)).join('L')
      const area = path + `L${x(run.at(-1)[0]).toFixed(1)} ${y(0)}L${x(run[0][0]).toFixed(1)} ${y(0)}Z`
      for (const side of ['up', 'down']) {
        add(svg, 'path', { d: area, class: 'wash ' + side, 'clip-path': `url(#${id + side})` })
        add(svg, 'path', { d: path, class: 'line ' + side, 'clip-path': `url(#${id + side})` })
      }
    }
    const last = points.at(-1)
    add(svg, 'circle', { cx: x(last[0]), cy: y(last[1]), r: 5, class: 'dot ' + (last[1] < 0 ? 'down' : 'up') })
    if (!small) add(svg, 'text', { x: right + 12, y: y(last[1]) + 5, class: 'name' }, money(last[1], true))
    const cross = add(svg, 'line', { y1: top, y2: bottom, class: 'cross', visibility: 'hidden' })
    const spot = add(svg, 'circle', { r: 5, class: 'dot', visibility: 'hidden' })
    let at = points.length - 1
    const show = (i) => {
      at = Math.min(Math.max(i, 0), points.length - 1)
      const [t, v] = points[at]
      cross.setAttribute('x1', x(t))
      cross.setAttribute('x2', x(t))
      spot.setAttribute('cx', x(t))
      spot.setAttribute('cy', y(v))
      spot.setAttribute('class', 'dot ' + (v < 0 ? 'down' : 'up'))
      cross.setAttribute('visibility', 'visible')
      spot.setAttribute('visibility', 'visible')
      tell(tip, box, x(t), y(v), [money(v, true), moment(t)])
    }
    const hide = () => {
      tip.hidden = true
      cross.setAttribute('visibility', 'hidden')
      spot.setAttribute('visibility', 'hidden')
    }
    const near = (px) => {
      const t = from + ((px - left) / (right - left)) * (to - from)
      let a = 0
      let b = points.length - 1
      while (b - a > 1) {
        const m = (a + b) >> 1
        if (points[m][0] < t) a = m
        else b = m
      }
      show(t - points[a][0] < points[b][0] - t ? a : b)
    }
    point(svg, near, hide)
    svg.addEventListener('focus', () => svg.matches(':focus-visible') && show(at))
    svg.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (!step) return
      e.preventDefault()
      show(at + step * Math.max(1, Math.round(points.length / 60)))
    })
  })
}

/** Profit in each hour or day. Rows: name, profit, lines for the tooltip. */
export function bars(box, rows, { label }) {
  return live(box, (w) => {
    const small = w < 560
    const h = small ? 190 : 230
    const { svg, tip } = frame(box, w, h, label)
    const values = rows.map((r) => r.value)
    const marks = aroundZero(values, 3)
    const left = small ? 46 : 58
    const right = w - (small ? 4 : 10)
    const top = 22
    const bottom = h - 34
    const low = marks[0]
    const high = marks.at(-1)
    const y = (v) => bottom - ((v - low) / (high - low)) * (bottom - top)
    grid(svg, marks, y, left, right)
    const band = (right - left) / rows.length
    const wide = Math.max(1, Math.min(24, band - 2))
    const every = Math.ceil((small ? 46 : 52) / band)
    const spoken = band >= 50
    const drawn = []
    rows.forEach((row, i) => {
      const mid = left + band * (i + 0.5)
      const a = y(0)
      const b = y(row.value)
      const r = Math.min(4, wide / 2, Math.abs(a - b))
      const s = row.value < 0 ? -1 : 1
      const x0 = mid - wide / 2
      const x1 = mid + wide / 2
      const mark = add(svg, 'path', {
        class: 'bar ' + (row.value < 0 ? 'down' : 'up'),
        d: `M${x0} ${a}V${b + s * r}Q${x0} ${b} ${x0 + r} ${b}H${x1 - r}Q${x1} ${b} ${x1} ${b + s * r}V${a}Z`,
      })
      if ((rows.length - 1 - i) % every === 0) add(svg, 'text', { x: mid, y: h - 8, class: 'axis mid' }, row.name)
      if (spoken) add(svg, 'text', { x: mid, y: s > 0 || !low ? Math.min(a, b) - 7 : b + 16, class: 'value mid' }, money(row.value, true)) // without room below zero it stands above
      drawn.push([mark, mid, Math.min(a, b), row])
    })
    add(svg, 'rect', { x: 0, y: 0, width: w, height: h, class: 'hit' }) // no gaps between the bars for the mouse to fall through
    let at = -1
    const show = (i) => {
      drawn[at]?.[0].classList.remove('lit')
      at = i
      tip.hidden = i < 0
      if (i < 0) return
      const [mark, mid, up, row] = drawn[i]
      mark.classList.add('lit')
      tell(tip, box, mid, up, [money(row.value, true), ...row.more])
    }
    const near = (px) => show(Math.min(Math.max(Math.floor((px - left) / band), 0), rows.length - 1))
    point(svg, near, () => show(-1))
    svg.addEventListener('focus', () => svg.matches(':focus-visible') && show(rows.length - 1))
    svg.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (!step) return
      e.preventDefault()
      show(Math.min(Math.max(at + step, 0), rows.length - 1))
    })
  })
}

/** The forecast. Rows: one per day, with the 5th, 25th, 50th, 75th and 95th of a hundred possible futures. */
export function fan(box, rows, { from, start, label }) {
  return live(box, (w) => {
    const small = w < 560
    const h = small ? 230 : 290
    const { svg, tip } = frame(box, w, h, label)
    const marks = ticks(Math.min(...rows.map((r) => r[0])), Math.max(...rows.map((r) => r[4])), 4)
    const left = small ? 46 : 58
    const right = w - (small ? 52 : 76)
    const top = 12
    const bottom = h - 30
    const x = (d) => left + (d / (rows.length - 1)) * (right - left)
    const y = (v) => bottom - ((v - marks[0]) / (marks.at(-1) - marks[0])) * (bottom - top)
    grid(svg, marks, y, left, right)
    const every = small ? 10 : 5
    for (let d = every; d < rows.length; d += every)
      add(svg, 'text', { x: x(d), y: h - 8, class: 'axis mid' }, date(from + d * DAY))
    const path = (k) => rows.map((r, d) => x(d).toFixed(1) + ' ' + y(r[k]).toFixed(1))
    for (const [a, b, name] of [[0, 4, 'outer'], [1, 3, 'inner']])
      add(svg, 'path', { d: 'M' + path(b).join('L') + 'L' + path(a).reverse().join('L') + 'Z', class: 'fan ' + name })
    add(svg, 'line', { x1: left, x2: right, y1: y(start), y2: y(start), class: 'now' })
    add(svg, 'path', { d: 'M' + path(2).join('L'), class: 'line up' })
    const end = rows.at(-1)
    const spots = [4, 2, 0].map((k) => ({ v: end[k], y: y(end[k]), main: k === 2 }))
    for (let i = 1; i < 3; i++) spots[i].y = Math.max(spots[i].y, spots[i - 1].y + 17)
    for (const s of spots) add(svg, 'text', { x: right + 9, y: s.y + 4, class: s.main ? 'name' : 'axis' }, money(s.v, false, 0))
    add(svg, 'circle', { cx: right, cy: y(end[2]), r: 5, class: 'dot up' })
    const cross = add(svg, 'line', { y1: top, y2: bottom, class: 'cross', visibility: 'hidden' })
    let at = rows.length - 1
    const show = (d) => {
      at = Math.min(Math.max(d, 0), rows.length - 1)
      cross.setAttribute('x1', x(at))
      cross.setAttribute('x2', x(at))
      cross.setAttribute('visibility', 'visible')
      const r = rows[at]
      tell(tip, box, x(at), y(r[4]), [money(r[2]), `9 of 10: ${money(r[0])} to ${money(r[4])}`, date(from + at * DAY)])
    }
    const hide = () => {
      tip.hidden = true
      cross.setAttribute('visibility', 'hidden')
    }
    point(svg, (px) => show(Math.round(((px - left) / (right - left)) * (rows.length - 1))), hide)
    svg.addEventListener('focus', () => svg.matches(':focus-visible') && show(at))
    svg.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
      if (!step) return
      e.preventDefault()
      show(at + step)
    })
  })
}
