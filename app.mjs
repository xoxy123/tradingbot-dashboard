import { mountSwitcher } from './switch.mjs'
import { mount as feedback } from './feedback.mjs'
import { mount as healthy } from './healthy.mjs'
import { bars, date, fan, line, moment, money } from './charts.mjs'
import { code, findCode, forget, link, load, use } from './lock.mjs'
import { qr } from './qr.mjs'

const $ = (q) => document.querySelector(q)
const main = $('#main')
const HOUR = 3_600_000
const DAY = 24 * HOUR
const LATE = 25 * 60_000 // the Mac sends every five minutes
const noon = (d) => new Date(d + 'T12:00:00').getTime() // the middle of a day in this browser's time
const pages = { overview: 'Overview', trades: 'Trades', real: 'Real money', farm: 'Farm', feedback: 'Feedback', healthy: 'Healthy' }
const icons = {
  overview: 'M4 4v16h17M8 15l4-5 3 2 6-8',
  trades: 'M7 4v16m-4-4 4 4 4-4M17 20V4m-4 4 4-4 4 4',
  real: 'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2Zm1 0V8c0-7 10-7 10 0v2',
  farm: 'M2 11 5 5 12 2 19 5 22 11M4 10v11h16V10M8 21V11h8v10m-8-9 8 9m0-9-8 9M10 7h4',
  feedback: 'M4 4h16q1 0 1 2v10q0 2-2 2h-9l-6 4v-4q-2 0-2-2V6q0-2 2-2Zm3 5h9m-9 4h6',
  healthy: 'M20 13c7-9-4-13-8-6C8 0-3 4 4 13l8 8z',
  phone: 'M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2Zm3 16.500h2',
  check: 'm5 12 5 5L20 7',
  wait: 'M12 7v5l3 2M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Z',
  buy: 'M12 5v14m-6-6 6 6 6-6',
  sell: 'M12 19V5m-6 6 6-6 6 6',
}
const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`
const safe = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const get = (k) => {
  try {
    return localStorage.getItem('tradingbot.' + k)
  } catch {
    return null
  }
}
const put = (k, v) => {
  try {
    localStorage.setItem('tradingbot.' + k, v)
  } catch {}
}

const ranges = { day: '24 hours', week: '7 days', month: '30 days', all: 'All' }
let data = null
let trouble = ''
let view = 'overview'
let range = Object.hasOwn(ranges, get('range')) ? get('range') : 'week'
let mode = 'real'
let tableOpen = false
let undo = []

// --- what the numbers mean ----------------------------------------------------------

const book = () => (data.real && mode === 'real' ? data.real : data.practice)
const isReal = () => book() === data.real && !!data.real

const PAUSED = {
  day: "Today's limit for losses is reached. It buys again tomorrow.",
  button: 'Buying is paused.',
  'fast part loses': 'The small trades lose money, so buying is paused.',
  'books differ': 'The exchange shows another sum than the diary, so buying is paused.',
  'too much money': 'There is more than $100 on the account, so buying is paused.',
  fees: 'The exchange now charges for waiting orders, so buying is paused.',
}
const STOPPED = {
  button: 'Stopped by hand.',
  fall: 'Stopped, because the money fell too far.',
  fees: 'Stopped, because the exchange now charges for waiting orders.',
  poor: 'Stopped, because there is too little money on the account.',
}

/** One lamp and, only when something is wrong, one sentence. */
function health() {
  const b = data.bot
  if (Date.now() - data.at > LATE) return ['off', 'No news', 'The Mac is asleep, switched off or offline.']
  if (!b.on) return ['off', 'Off', 'The bot is not running on the Mac.']
  if (b.trouble === 'full') return ['bad', 'Stuck', "The Mac's disk is full."]
  if (b.trouble === 'offline') return ['bad', 'Offline', 'The Mac has no internet. It tries again by itself.']
  if (b.trouble) return ['bad', 'Trying again', 'Something broke. It starts over by itself.']
  if (!b.ready) return ['wait', 'Starting', '']
  if (b.state === 'stopped') return ['bad', 'Stopped', STOPPED[b.why] || STOPPED.button]
  if (b.state === 'sell_only') return ['wait', 'Only selling', PAUSED[b.why] || 'Buying is paused.']
  if (b.quiet) return ['wait', 'Waiting', 'No fresh prices right now.']
  if (b.rest_until) return ['wait', 'Resting', 'The small trades lost money. It rests until ' + moment(b.rest_until) + '.']
  if (b.hold) return ['wait', 'Waiting', 'The odds are too poor to buy right now.']
  return ['on', 'On', '']
}

/** Points for the line and rows for the bars, for the chosen period. */
function slice(b) {
  const end = b.at
  const from = { day: end - DAY, week: end - 7 * DAY, month: end - 30 * DAY, all: 0 }[range]
  const now = [end, b.profit]
  const tidy = (list) => [...list.filter((p) => p[0] >= from && p[0] < end), now]
  if (range === 'day') {
    const rows = b.hours
      .filter(([t]) => t > from)
      .map(([t, , value, off]) => {
        const at = Math.floor(t / HOUR) * HOUR
        return { name: new Date(at).toLocaleTimeString('en-US', { hour: 'numeric' }), at, value, off }
      })
    return { points: tidy(b.fine), gap: 20 * 60_000, rows, per: 'hour' }
  }
  const days = b.days.filter(([d]) => noon(d) > from - DAY / 2)
  const old = b.hours[0]?.[0] ?? end
  let sum = 0
  // Hours are kept for a month. Before that there is one point a day, so there a day between two points is no pause.
  const ends = b.days.map(([d, on, , , , off]) => [noon(d) + 11.9 * HOUR, (sum += on + off), 1.5 * DAY]).filter(([t]) => t < old)
  const hours = b.hours.map(([t, p], i) => (i || !ends.length ? [t, p] : [t, p, 1.5 * DAY]))
  let rows = days.map(([d, value, trades, dollars, minutes, off]) => ({ name: date(noon(d)), at: noon(d), value, trades, dollars, minutes, off }))
  let per = 'day'
  if (rows.length > 45) {
    per = 'week'
    const weeks = new Map()
    for (const r of rows) {
      const day = new Date(r.at)
      day.setDate(day.getDate() - ((day.getDay() + 6) % 7))
      const w = weeks.get(+day) || { name: date(day), at: +day, value: 0, trades: 0, dollars: 0, minutes: 0, off: 0 }
      for (const k of ['value', 'trades', 'dollars', 'minutes', 'off']) w[k] += r[k]
      weeks.set(+day, w)
    }
    rows = [...weeks.values()]
  }
  return { points: tidy([...ends, ...hours]), gap: 2.5 * HOUR, rows, per }
}
const hoursOn = (minutes) => (minutes >= 60 ? Math.round(minutes / 60) + ' h' : minutes + ' min')

// --- the pages ----------------------------------------------------------------------

function stateLine() {
  const [lamp, word, more] = health()
  return `<div class="state"><p><i class="lamp ${lamp}"></i><b>${word}</b><span>Updated ${moment(data.at)}</span></p>
    ${more ? `<p class="why">${safe(more)}</p>` : ''}</div>`
}
function modes() {
  if (!data.real) return '<span class="pretend">Pretend money</span>'
  return `<div class="x-tabs" role="group" aria-label="Which money">
    ${[['real', 'Real money'], ['practice', 'Practice']].map(([k, name]) => `<button type="button" data-mode="${k}" aria-pressed="${mode === k}">${name}</button>`).join('')}</div>`
}
const sign = (v) => (v > 0.004 ? 'up' : v < -0.004 ? 'down' : '')
const change = (v) => `<span class="sum ${sign(v)}">${money(v, true)}</span>`

function overview() {
  const b = book()
  if (!b || b.at === null) return nothing('Profit', 'The bot has not started its diary yet.')
  const today = b.days.find(([d]) => d === data.today)
  const percent = (b.profit / b.put_in) * 100
  const cut = slice(b)
  const week = b.hours.findLast(([t]) => t <= b.at - 7 * DAY)
  const off = cut.rows.reduce((a, r) => a + r.off, 0)
  const gaps = cut.points.some((p, i) => i && p[0] - cut.points[i - 1][0] > (p[2] ?? cut.gap))
  const second = isReal()
    ? ['Last 7 days', b.profit - (week?.[1] ?? 0)]
    : b.rules && ['14-day test', b.profit - b.rules.profit]
  main.innerHTML = `
    <div class="heading">${stateLine()}<div class="actions">${modes()}<button class="btn" type="button" data-phone>${icon('phone')}Phone</button></div></div>
    <section class="lead">
      <div class="hero"><h1>Profit</h1><strong class="${sign(b.profit)}">${money(b.profit, true)}</strong>
        <p>${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent).toFixed(1)}% on ${money(b.put_in)} since ${date(b.began)}</p></div>
      <dl class="facts">
        <div><dt>Today</dt><dd>${change(today ? today[1] : 0)}</dd></div>
        ${second ? `<div><dt>${second[0]}</dt><dd>${change(second[1])}</dd></div>` : ''}
        <div><dt>Account</dt><dd>${money(b.usd)}</dd></div>
        <div><dt>Trades today</dt><dd>${today ? today[2] : 0}</dd></div>
      </dl>
    </section>
    <div class="x-tabs range" role="group" aria-label="Period">
      ${Object.entries(ranges).map(([k, name]) => `<button type="button" data-range="${k}" aria-pressed="${range === k}">${name}</button>`).join('')}
    </div>
    <section class="panel plot"><h2>Profit over time</h2>${gaps ? '<p class="key"><i></i>Bot off</p>' : ''}<div class="chart" id="over-time"></div></section>
    <section class="panel plot"><h2>Profit per ${cut.per}</h2><div class="chart" id="per"></div>
      ${Math.abs(off) >= 0.05 ? `<p class="muted">Another ${money(off, true)} came while the bot was off, because its coins changed price.</p>` : ''}</section>
    <details class="panel table"${tableOpen ? ' open' : ''}><summary>Show as table</summary>
      <div class="scroll"><table><thead><tr><th scope="col">${cut.per === 'hour' ? 'Hour' : cut.per === 'day' ? 'Day' : 'Week from'}</th><th scope="col">Profit</th><th scope="col">While off</th>
      ${cut.per === 'hour' ? '' : '<th scope="col">Trades</th><th scope="col">Traded for</th><th scope="col">Bot on</th>'}</tr></thead>
      <tbody>${[...cut.rows].reverse().map((r) => `<tr><th scope="row">${cut.per === 'hour' ? moment(r.at) : r.name}</th><td>${change(r.value)}</td><td>${Math.abs(r.off) >= 0.005 ? change(r.off) : ''}</td>
      ${cut.per === 'hour' ? '' : `<td>${r.trades}</td><td>${money(r.dollars)}</td><td>${hoursOn(r.minutes)}</td>`}</tr>`).join('')}</tbody></table></div></details>`
  if (cut.points.length > 1)
    undo.push(line($('#over-time'), cut.points, { gap: cut.gap, label: `Profit over time, now ${money(b.profit, true)}. Arrow keys move along the line.` }))
  else $('#over-time').textContent = 'The line starts in a few minutes.'
  if (cut.rows.length)
    undo.push(
      bars($('#per'), cut.rows.map((r) => ({
        name: r.name,
        value: r.value,
        more: cut.per === 'hour' ? [moment(r.at)] : [(cut.per === 'week' ? 'Week from ' : '') + r.name, `${r.trades} trades`, `Bot on ${hoursOn(r.minutes)}`],
      })), { label: `Profit per ${cut.per}. Arrow keys move between them.` }),
    )
  main.querySelector('details').ontoggle = (e) => (tableOpen = e.target.open)
}

function trades() {
  const b = book()
  if (!b || !b.fills.length) return nothing('Trades', 'No trades yet.')
  const held = isReal() === (data.bot.mode === 'live') ? (data.bot.holdings || []).filter((h) => h[1] >= 0.05) : []
  const best = b.coins.filter((c) => Math.abs(c[1]) >= 0.005)
  const list = best.length > 12 ? [...best.slice(0, 6), ...best.slice(-6)] : best
  const most = Math.max(...list.map((c) => Math.abs(c[1])), 0.01)
  const share = [Math.max(0, ...list.map((c) => -c[1])) / most, Math.max(0, ...list.map((c) => c[1])) / most]
  main.innerHTML = `
    <div class="heading"><h1>Trades</h1><div class="actions">${data.real ? modes() : ''}<span class="muted">${b.fills_all.toLocaleString('en-US')} so far</span></div></div>
    <div class="two">
      <section class="panel table"><h2>Latest</h2><div class="scroll"><table>
        <thead><tr><th scope="col">Time</th><th scope="col">Coin</th><th scope="col">Trade</th><th scope="col">For</th><th scope="col" class="wide">Price</th></tr></thead>
        <tbody>${b.fills.map(([t, name, side, usd, price]) => {
          const [coin, paid] = name.split('-')
          return `<tr><td>${moment(t)}</td><th scope="row">${safe(coin)}</th><td class="side">${icon(side === 'buy' ? 'buy' : 'sell')}${side === 'buy' ? 'Bought' : 'Sold'}</td><td>${money(usd)}</td><td class="wide">${price.toLocaleString('en-US', { maximumSignificantDigits: 5 })} ${safe(paid)}</td></tr>`
        }).join('')}</tbody></table></div></section>
      <div class="side-by">
        ${list.length ? `<section class="panel"><h2>Best and worst coins</h2><ol class="ranks">${list.map((c) => `<li><b>${safe(c[0])}</b><span class="track"><i class="${c[1] < 0 ? 'down' : 'up'}"></i></span><span>${money(c[1], true)}</span></li>`).join('')}</ol><p class="muted">From coins already sold.</p></section>` : ''}
        ${held.length ? `<section class="panel"><h2>Holding now</h2><ul class="held">${held.map(([coin, usd, cost]) => `<li><b>${safe(coin)}</b><span>${money(usd)}</span>${change(usd - cost)}</li>`).join('')}</ul></section>` : ''}
      </div>
    </div>`
  const zero = (share[0] / (share[0] + share[1] || 1)) * 100
  main.querySelectorAll('.ranks li').forEach((li, i) => {
    const part = (Math.abs(list[i][1]) / most / (share[0] + share[1])) * 100
    const bar = li.querySelector('i')
    bar.style.width = part + '%'
    bar.style.left = (list[i][1] < 0 ? zero - part : zero) + '%'
    li.querySelector('.track').style.setProperty('--zero', zero + '%')
  })
}

function real() {
  const p = data.practice
  if (!p) return nothing('Real money', 'The bot has not started its diary yet.')
  const { need, minutes, done, today, earliest } = p.practice
  const last = data.bot.ready && data.bot.mode === 'practice' ? data.bot : data.bot.last || {}
  const [edge, own] = [last.edge?.verdict, last.own?.verdict]
  const proven = !!data.real || (edge === 'earns' && own === 'earns') // real money cannot start before it
  const luck = data.real ? 'Done.' : proven ? 'Practice earns more than luck explains.' : edge === 'loses' || own === 'loses' ? 'Practice is losing right now.' : edge === 'unclear' || own === 'unclear' ? 'Not proven yet.' : 'Too early to tell.'
  const f = p.forecast
  const words = { exchange: 'Exchange', connect: 'the file that connects it', start: 'the file for real money', tax: 'tax', ...data.words }
  const steps = [
    [done >= need, `${need} practice days`, done >= need ? 'Done.' : `${done} done. A day counts when the bot has been on for ${minutes / 60} hours.`],
    [proven, 'A profit that is not luck', luck],
    [!!f?.go, 'Good odds', f ? `${Math.round(f.loss * 100)} of 100 simulated months end with a loss.` : 'Not worked out yet.'],
    [data.connected, words.exchange + ' connected', data.connected ? 'Done.' : `On the Mac, open ${words.connect} and follow the steps.`],
    [!!data.real, 'Real money started', data.real ? 'Done.' : `When the rest is done, move $80 to the bot's sub-account and open ${words.start} on the Mac.`],
  ]
  const ahead = f?.fan
    ? `<section class="panel plot"><h2>The next ${f.days} days in a million simulated futures</h2><div class="chart" id="ahead"></div>
      <p class="muted">Before tax. After ${safe(words.tax)} the middle is ${money(f.median)}, and nine of ten end between ${money(f.low)} and ${money(f.high)}. A simulation, so it can turn out worse.</p></section>`
    : ''
  main.innerHTML = `
    <div class="heading"><h1>Real money</h1><span class="pretend">${data.real ? 'Started' : 'Locked'}</span></div>
    <section class="lead days"><p class="big"><strong>${Math.min(done, need)}</strong> of ${need} practice days</p>
      <dl class="facts"><div><dt>On today</dt><dd>${Math.floor(today / 60)} h ${today % 60} min</dd></div>
      ${earliest && done < need ? `<div><dt>Ready at the earliest</dt><dd>${date(earliest)}</dd></div>` : ''}</dl>
      <div class="blocks" role="img" aria-label="${done} of ${need} practice days done">${Array.from({ length: need }, () => '<i><b></b></i>').join('')}</div></section>
    <div class="two even">
      <section class="panel"><h2>Before real money</h2><ol class="steps">${steps.map(([ok, name, note]) => `<li class="${ok ? 'ok' : ''}">${icon(ok ? 'check' : 'wait')}<div><b>${safe(name)}</b><p>${safe(note)}</p></div></li>`).join('')}</ol></section>
      ${ahead}
    </div>`
  main.querySelectorAll('.blocks b').forEach((b, i) => {
    b.style.width = (i < done ? 100 : i === done ? Math.min(100, (today / minutes) * 100) : 0) + '%'
  })
  if (f?.fan) undo.push(fan($('#ahead'), f.fan, { from: f.at, start: f.from, label: `Forecast for ${f.days} days. Arrow keys move along it.` }))
}

function farm() {
  const b = data?.practice && book()
  // Today and the six days before it, against the seven before those.
  const week = (from) => (b?.days || []).filter(([d]) => {
    const age = (data.at - noon(d)) / DAY - from
    return age < 6.5 && (from === 0 || age >= -0.5)
  })
  const sum = (rows, value) => Math.round(rows.reduce((a, r) => a + value(r), 0) * 100) / 100
  const earned = (r) => r[1] + r[5]
  const before = b && b.began <= data.at - 13.5 * DAY ? week(7) : null
  const summary = b && {
    company: 'tradingbot',
    asOf: new Date(data.at).toISOString(),
    source: 'Trading bot diary',
    period: isReal() ? 'Real money' : 'Practice with pretend money',
    account: {
      currency: 'USD', total: Math.round(b.profit * 100) / 100, balance: Math.round(b.usd * 100) / 100,
      profit: sum(week(0), earned), tradeCount: sum(week(0), (r) => r[2]),
      ...(before && { previousProfit: sum(before, earned), previousTradeCount: sum(before, (r) => r[2]) }),
      ...(isReal() ? {} : { practiceDayCount: data.practice.practice.done }),
    },
  }
  const url = 'http://127.0.0.1:47329/?company=tradingbot' + (summary ? '#metrics=' + encodeURIComponent(JSON.stringify(summary)) : '')
  main.innerHTML = `<div class="heading"><h1>Farm</h1><a class="btn primary" href="${safe(url)}" target="_blank" rel="noopener noreferrer">Open the Farm</a></div>
    <a class="scene" href="${safe(url)}" target="_blank" rel="noopener noreferrer"><img src="./farm.png" width="1038" height="585" alt="The mint on the Farm, with Iris and Nils"></a>
    <p class="muted">Iris does marketing and Nils is the analyst. The Farm runs on the Mac, so open it there.</p>`
}

function nothing(title, say) {
  main.innerHTML = `<div class="heading"><h1>${title}</h1></div><div class="panel x-empty"><b>${say}</b></div>`
}

function gate(wrong) {
  document.title = 'Trading bot dashboard'
  $('#nav').hidden = true
  $('#nav').replaceChildren()
  main.innerHTML = `<form class="panel gate"><h1>Trading bot</h1>
    <label>Access code<input name="code" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
    <p role="alert">${wrong ? 'That code does not fit.' : ''}</p>
    <button class="btn primary">Open</button>
    <p class="muted">On the Mac: open Trading bot on the desktop. On the phone: press Phone on the Mac and scan the square.</p></form>`
  main.querySelector('form').onsubmit = async (e) => {
    e.preventDefault()
    const typed = findCode(new FormData(e.target).get('code'))
    if (!typed) return (main.querySelector('[role=alert]').textContent = 'That code does not fit.')
    use(typed)
    await pull()
    render()
  }
}

// --- moving around ------------------------------------------------------------------

function render() {
  undo.forEach((f) => f())
  undo = []
  if (!code() || trouble === 'code') return gate(trouble === 'code')
  if (location.hash === '#main') return main.focus()
  const asked = location.hash.slice(1)
  const next = Object.hasOwn(pages, asked) ? asked : 'overview'
  if (next !== view) scrollTo(0, 0)
  view = next
  document.title = pages[view] + ' · Trading bot'
  const nav = $('#nav')
  nav.hidden = false
  nav.innerHTML = Object.entries(pages)
    .map(([k, name]) => `<a href="#${k}"${view === k ? ' aria-current="page"' : ''}>${icon(k)}${name}</a>`)
    .join('')
  const here = nav.querySelector('[aria-current]').getBoundingClientRect() // on a phone the row is wider than the screen
  nav.scrollLeft += here.left + here.width / 2 - nav.getBoundingClientRect().left - nav.clientWidth / 2
  if (view === 'feedback' || view === 'healthy') {
    main.replaceChildren()
    undo.push((view === 'healthy' ? healthy : feedback)(main))
  } else if (view === 'farm') farm()
  else if (!data) main.innerHTML = `<p class="muted loading" role="status">${trouble ? 'Could not get the numbers. Trying again in a minute.' : 'Getting the numbers…'}</p>`
  else ({ overview, trades, real })[view]()
}

async function pull() {
  if (!code()) return
  try {
    const fresh = await load()
    const newer = !data || fresh.at > data.at
    if (newer) data = fresh
    trouble = ''
    return newer
  } catch (e) {
    const before = trouble
    trouble = e.message === 'code' ? 'code' : 'net'
    if (trouble === 'code') forget()
    return trouble !== before && !data
  }
}
const still = () => ['overview', 'trades', 'real'].includes(view)
async function again() {
  if (document.hidden || !code()) return
  const newer = await pull()
  if (trouble === 'code') return render()
  if (newer && (still() || view === 'farm')) render()
  else if (data && view === 'overview' && $('.state')) $('.state').outerHTML = stateLine()
}

main.addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (!b) return
  if (b.dataset.range) {
    range = b.dataset.range
    put('range', range)
    render()
    $(`[data-range=${range}]`).focus({ preventScroll: true })
  }
  if (b.dataset.mode) {
    mode = b.dataset.mode
    render()
    $(`[data-mode=${mode}]`).focus({ preventScroll: true })
  }
  if ('phone' in b.dataset) phone()
})

function phone() {
  const box = $('#phone')
  const rows = qr(link())
  const n = rows.length + 8
  const path = rows.map((r, y) => r.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : '')).join('')).join('')
  box.querySelector('.code').innerHTML = `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="Code for the phone's camera" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${path}"/></svg>`
  box.showModal()
  const copy = box.querySelector('.copy-link')
  copy.textContent = 'Copy link'
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(link())
      copy.textContent = 'Copied'
    } catch {
      copy.textContent = 'Could not copy'
    }
  }
}
for (const box of [$('#phone')]) {
  box.querySelector('.close-phone').onclick = () => box.close()
  box.addEventListener('close', () => box.querySelector('.code').replaceChildren())
  box.addEventListener('click', (e) => e.target === box && box.close())
}

$('.skip').onclick = (e) => {
  e.preventDefault()
  main.focus()
}
mountSwitcher()
addEventListener('hashchange', async () => {
  if (location.hash.startsWith('#code=')) {
    code()
    trouble = ''
    await pull()
  }
  render()
})
document.addEventListener('visibilitychange', again)
render()
await pull()
render()
setInterval(again, 60_000)
