import { mountSwitcher } from './switch.mjs'
import { mount as feedback } from './feedback.mjs'
import { mount as healthy } from './healthy.mjs'
import { bars, date, fan, line, moment, money } from './charts.mjs'
import { code, findCode, forget, link, load, use } from './lock.mjs'
import { apart, DAY, lastWeek, noon, slice } from './numbers.mjs'
import { qr } from './qr.mjs'

const $ = (q) => document.querySelector(q)
const main = $('#main')
const LATE = 25 * 60_000 // the Mac sends every five minutes
const FEW = 10 // trades shown before somebody asks for more, and coins before the small ones are put together
const pages = { overview: 'Overview', trades: 'Trades', day: 'Day trading', real: 'Real money', farm: 'Farm', feedback: 'Feedback', healthy: 'Healthy' }
const icons = {
  overview: 'M4 4v16h17M8 15l4-5 3 2 6-8',
  trades: 'M7 4v16m-4-4 4 4 4-4M17 20V4m-4 4 4-4 4 4',
  day: 'M7 3v3m0 9v6M17 3v5m0 8v5M4 6h6v9H4zM14 8h6v8h-6z',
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
let mode = '' // chosen by hand, otherwise the money that is at work is shown
let tableOpen = false
let allTrades = false
let drawn = ''
let undo = []

// --- what the numbers mean ----------------------------------------------------------

const late = () => Date.now() - data.at > LATE
/** The day the numbers are from, once it is no longer today. */
const oldDay = () => (data && late() && new Date(noon(data.today)).toDateString() !== new Date().toDateString() ? date(noon(data.today)) : '')
/** Real money that is at work, or was when the bot was last on. */
const isLive = () => !!data.real && (data.bot.on ? data.bot.mode === 'live' : data.real.at > (data.practice?.at ?? 0))
const isReal = () => !!data.real && (mode ? mode === 'real' : isLive())
const book = () => (isReal() ? data.real : data.practice)

const PAUSED = {
  day: "Today's limit for losses is reached. It buys again within a day.",
  button: 'Buying is paused.',
  'fast part loses': 'The small trades lose money, so buying is paused.',
  'books differ': 'The exchange shows another sum than the diary, so buying is paused.',
  'too much money': 'There is more money on the account than the bot may use, so buying is paused.',
  fees: 'The fees went up, so buying is paused.',
}
const STOPPED = {
  button: 'Stopped by hand.',
  fall: 'Stopped, because the money fell too far.',
  fees: 'Stopped, because the fees went up.',
  poor: 'Stopped, because there is too little money on the account.',
}

/** One lamp and, only when something is wrong, one sentence. */
function health() {
  const b = data.bot
  if (late()) return ['off', 'No news', trouble === 'net' ? 'This page cannot get the numbers right now.' : 'The Mac has sent nothing since then. It may be asleep or offline.']
  if (!b.on) return ['off', 'Off', 'The bot is not running on the Mac.']
  if (data.real && isReal() !== isLive()) return ['off', 'Off', isReal() ? 'Real money is not running.' : 'Practice is not running.']
  if (b.trouble === 'full') return ['bad', 'Stuck', "The Mac's disk is full."]
  if (b.trouble === 'offline') return ['bad', 'No contact', b.standing ? 'The bot cannot reach the exchange. Orders that wait there can still buy and sell.' : 'The bot cannot reach the exchange. It tries again by itself.']
  if (b.trouble) return ['bad', 'Trying again', 'Something broke. It starts over by itself.']
  if (!b.ready) return ['wait', 'Starting', '']
  if (b.state === 'stopped') return ['bad', 'Stopped', STOPPED[b.why] || STOPPED.button]
  if (b.state === 'sell_only') return ['wait', 'Only selling', PAUSED[b.why] || 'Buying is paused.']
  if (b.quiet) return ['wait', 'Waiting', 'No fresh prices right now.']
  if (b.rest_until) return ['wait', 'Resting', 'The small trades lost money. It rests until ' + moment(b.rest_until) + '.']
  if (b.hold) return ['wait', 'Waiting', 'The odds are too poor to buy right now.']
  return ['on', 'On', '']
}

const hoursOn = (minutes) => (minutes >= 60 ? Math.round(minutes / 60) + ' h' : minutes + ' min')
const several = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`

// --- the pages ----------------------------------------------------------------------

function stateLine() {
  const [lamp, word, more] = health()
  return `<div class="state"><p><i class="lamp ${lamp}"></i><b>${word}</b><span>Updated ${moment(data.at)}</span></p>
    ${more ? `<p class="why">${safe(more)}</p>` : ''}</div>`
}
function modes() {
  if (!data.real) return '<span class="pretend">Pretend money</span>'
  return `<div class="x-tabs" role="group" aria-label="Which money">
    ${[['real', 'Real money'], ['practice', 'Practice']].map(([k, name]) => `<button type="button" data-mode="${k}" aria-pressed="${isReal() === (k === 'real')}">${name}</button>`).join('')}</div>`
}
const sign = (v) => (v >= 0.005 ? 'up' : v <= -0.005 ? 'down' : '')
const change = (v) => `<span class="sum ${sign(v)}">${money(v, true)}</span>`

/** The line and the bars for the chosen period, the same for every account. `more`: a last line under the bars. */
function plots(gaps, cut, more = '') {
  return `<div class="x-tabs range" role="group" aria-label="Period">
      ${Object.entries(ranges).map(([k, name]) => `<button type="button" data-range="${k}" aria-pressed="${range === k}">${name}</button>`).join('')}
    </div>
    <section class="panel plot"><h2>Profit over time</h2>${gaps ? '<p class="key"><i></i>Bot off</p>' : ''}<div class="chart" id="over-time"></div></section>
    <section class="panel plot"><h2>Profit per ${cut.per}</h2><div class="chart" id="per"></div>${more}</section>`
}
const pauses = (cut) => cut.points.some((p, i) => i && p[0] - cut.points[i - 1][0] > (p[2] ?? cut.gap))
function drawPlots(b, cut) {
  undo.push(line($('#over-time'), cut.points, { gap: cut.gap, label: `Profit over time, now ${money(b.profit, true)}. Arrow keys move along the line.` }))
  if (cut.rows.length)
    undo.push(
      bars($('#per'), cut.rows.map((r) => ({
        name: r.name,
        value: r.value,
        more: [
          ...(Math.abs(r.off) >= 0.005 ? [money(r.off, true) + ' while off'] : []),
          ...(cut.per === 'hour' ? [moment(r.at)] : [(cut.per === 'week' ? 'Week from ' : '') + r.name, several(r.trades, 'trade'), `Bot on ${hoursOn(r.minutes)}`]),
        ],
      })), { label: `Profit per ${cut.per}. Arrow keys move between them.` }),
    )
}
const whileOff = (cut, cents = 0) => {
  const off = cut.rows.reduce((a, r) => a + r.off, 0)
  const said = [
    ...(Math.abs(off) >= 0.05 ? [`While the bot was off, its coins ${off > 0 ? 'gained' : 'lost'} ${money(Math.abs(off))}.`] : []),
    ...(cents >= 0.05 ? [`Rounding to whole cents has taken ${money(cents)} in all.`] : []),
  ]
  return said.length ? `<p class="muted">${said.join(' ')}</p>` : ''
}
const percent = (profit, of) => `${profit > 0 ? '+' : profit < 0 ? '−' : ''}${Math.abs((profit / of) * 100).toFixed(1)}%`

function overview() {
  const b = book()
  if (!b || b.at === null) return nothing('Profit', 'The bot has not started its diary yet.')
  const today = b.days.find(([d]) => d === data.today)
  const most = b.most ?? b.put_in
  const cut = slice(b, range, apart(data))
  const gaps = pauses(cut)
  const second = isReal()
    ? [oldDay() ? '7 days to ' + oldDay() : 'Last 7 days', lastWeek(b, data.today)]
    : b.rules && ['Test since ' + date(b.rules.at), b.profit - b.rules.profit]
  main.innerHTML = `
    <div class="heading">${stateLine()}<div class="actions">${modes()}<button class="btn to-phone" type="button" data-phone>${icon('phone')}Phone</button></div></div>
    <section class="lead">
      <div class="hero"><h1>Profit</h1><strong class="${sign(b.profit)}">${money(b.profit, true)}</strong>
        <p>${percent(b.profit, most)} on ${money(most)} since ${date(b.began)}</p></div>
      <dl class="facts">
        <div><dt>${oldDay() || 'Today'}</dt><dd>${change(today ? today[1] + today[5] : 0)}</dd></div>
        ${second ? `<div><dt>${second[0]}</dt><dd>${change(second[1])}</dd></div>` : ''}
        <div><dt>Account</dt><dd>${money(b.usd)}</dd></div>
        <div><dt>Trades ${oldDay() || 'today'}</dt><dd>${today ? today[2] : 0}</dd></div>
      </dl>
    </section>
    ${plots(gaps, cut, whileOff(cut, b.cents))}
    <details class="panel table"${tableOpen ? ' open' : ''}><summary>Show as table</summary>
      <div class="scroll"><table><thead><tr><th scope="col">${cut.per === 'hour' ? 'Hour' : cut.per === 'day' ? 'Day' : 'Week from'}</th><th scope="col">Profit</th><th scope="col">While off</th>
      ${cut.per === 'hour' ? '' : '<th scope="col">Trades</th><th scope="col">Traded for</th><th scope="col">Bot on</th>'}</tr></thead>
      <tbody>${[...cut.rows].reverse().map((r) => `<tr><th scope="row">${cut.per === 'hour' ? moment(r.at) : r.name}</th><td>${change(r.value)}</td><td>${Math.abs(r.off) >= 0.005 ? change(r.off) : ''}</td>
      ${cut.per === 'hour' ? '' : `<td>${r.trades}</td><td>${money(r.dollars)}</td><td>${hoursOn(r.minutes)}</td>`}</tr>`).join('')}</tbody></table></div></details>`
  drawPlots(b, cut)
  main.querySelector('details').ontoggle = (e) => (tableOpen = e.target.open)
}

function trades() {
  const b = book()
  if (!b || !b.fills.length) return nothing('Trades', 'No trades yet.')
  let held = isReal() === isLive() ? (data.bot.holdings || []).filter((h) => h[1] >= 0.05) : []
  if (held.length > FEW + 1) {
    const rest = held.slice(FEW)
    held = [...held.slice(0, FEW), [rest.length + ' more', ...[1, 2].map((k) => rest.reduce((sum, h) => sum + h[k], 0))]]
  }
  const best = b.coins.filter((c) => Math.abs(c[1]) >= 0.005)
  const list = best.length > 12 ? [...best.slice(0, 6), ...best.slice(-6)] : best
  const most = Math.max(...list.map((c) => Math.abs(c[1])), 0.01)
  const share = [Math.max(0, ...list.map((c) => -c[1])) / most, Math.max(0, ...list.map((c) => c[1])) / most]
  main.innerHTML = `
    <div class="heading"><h1>Trades</h1><div class="actions">${data.real ? modes() : ''}<span class="muted">${b.fills_all.toLocaleString('en-US')} so far</span></div></div>
    <div class="two">
      <section class="panel table"><h2>Latest</h2><div class="scroll"><table>
        <thead><tr><th scope="col">Time</th><th scope="col">Coin</th><th scope="col">Trade</th><th scope="col">For</th><th scope="col" class="wide">Price</th></tr></thead>
        <tbody>${b.fills.slice(0, allTrades ? undefined : FEW).map(([t, name, side, usd, price]) => {
          const [coin, paid] = name.split('-')
          return `<tr><td>${moment(t)}</td><th scope="row">${safe(coin)}</th><td class="side">${icon(side === 'buy' ? 'buy' : 'sell')}${side === 'buy' ? 'Bought' : 'Sold'}</td><td>${money(usd)}</td><td class="wide">${price.toLocaleString('en-US', { maximumSignificantDigits: 5 })} ${safe(paid)}</td></tr>`
        }).join('')}</tbody></table></div>
        ${b.fills.length > FEW ? `<button class="btn more" type="button" data-all>${allTrades ? 'Show fewer' : 'Show more'}</button>` : ''}</section>
      <div class="side-by">
        ${held.length ? holding(held) : ''}
        ${list.length ? `<section class="panel"><h2>Best and worst coins</h2><ol class="ranks">${list.map((c) => `<li><b>${safe(c[0])}</b><span class="track"><i class="${c[1] < 0 ? 'down' : 'up'}"></i></span><span>${money(c[1], true)}</span></li>`).join('')}</ol><p class="muted">From coins already sold.</p></section>` : ''}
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

const holding = (held) => `<section class="panel"><h2>${late() ? 'Held ' + moment(data.at) : 'Holding now'}</h2><ul class="held">${held.map(([coin, usd, cost]) => `<li><b>${safe(coin)}</b><span>${money(usd)}</span>${change(usd - cost)}</li>`).join('')}</ul></section>`

const DAY_STATES = {
  off: ['off', 'Off', 'Day trading is turned off on the Mac.'],
  selling: ['wait', 'Selling', 'It sells what is left and buys nothing more.'],
  paused: ['wait', 'Paused', "Today's limit for losses is reached. It buys again tomorrow."],
  stopped: ['bad', 'Stopped', 'Stopped, because the money fell too far.'],
  trouble: ['bad', 'Broken', 'Its diary cannot be read. The rest of the bot goes on.'],
}
function dayHealth() {
  const d = data.bot.day
  if (late() || !data.bot.on || !data.bot.ready) return health()
  if (!d) return DAY_STATES.trouble
  if (DAY_STATES[d.state]) return DAY_STATES[d.state]
  if (d.trouble) return ['bad', 'Trying again', 'Something broke. It starts over by itself.']
  return data.bot.quiet ? ['wait', 'Waiting', 'No fresh prices right now.'] : ['on', 'On', '']
}

function dayTrading() {
  const b = data.day
  const [lamp, word, more] = dayHealth()
  if (!b || b.at === null) return nothing('Day trading', lamp === 'bad' && more ? more : 'Day trading has not started its diary yet.')
  const now = (!late() && data.bot.day) || {}
  const today = b.days.find(([d]) => d === data.today)
  const cut = slice(b, range, apart(data))
  const [n, won] = b.today
  const says = {
    early: `Too early to tell if it is more than luck. ${Math.min(...b.proof.hours)} of ${b.proof.hours[1]} hours so far.`,
    open: 'It cannot be told from luck yet.',
    earns: 'It earns more than luck explains.',
    loses: 'It is losing money.',
  }[b.proof.says]
  const facts = [
    [oldDay() || 'Today', change(today ? today[1] + today[5] : 0)],
    ['Trades ' + (oldDay() || 'today'), n ? `${n}, ${won} won` : '0'],
    ['Account', money(b.usd)],
    ['After tax', money(b.after_tax, true)],
  ]
  const set = [
    ['How bold', { careful: 'Careful', normal: 'Normal', bold: 'Bold' }[b.level]],
    ['All trades', b.trades ? `${b.trades.toLocaleString('en-US')}, ${Math.round((b.won / b.trades) * 100)}% won` : ''],
    ['Prices compared today', now.checks ? now.checks.toLocaleString('en-US') : ''],
    ['From seeing it to buying it', now.fast ? `${now.fast.toFixed(1)} seconds` : ''],
    ['Empty offers it walked past', now.traps ? now.traps.toLocaleString('en-US') : ''],
  ].filter(([, v]) => v)
  const held = now.holdings || []
  const time = (s) => (s < 60 ? Math.round(s) + ' s' : s < 5400 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1) + ' h')
  main.innerHTML = `
    <div class="heading"><div class="state"><p><i class="lamp ${lamp}"></i><b>${word}</b><span>Updated ${moment(data.at)}</span></p>${more ? `<p class="why">${safe(more)}</p>` : ''}</div>
      <div class="actions"><span class="pretend">${b.real ? 'Real' : 'Pretend'} money</span></div></div>
    <section class="lead">
      <div class="hero"><h1>Day trading</h1><strong class="${sign(b.profit)}">${money(b.profit, true)}</strong>
        <p>${percent(b.profit, b.most)} on ${money(b.most)} since ${date(b.began)}</p><p>${says}</p></div>
      <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    </section>
    ${plots(pauses(cut), cut, whileOff(cut))}
    <div class="two">
      <section class="panel table"><h2>Latest trades</h2>${b.last.length ? `<div class="scroll"><table>
        <thead><tr><th scope="col">Sold</th><th scope="col">Coin</th><th scope="col">Held for</th><th scope="col">Result</th></tr></thead>
        <tbody>${b.last.slice(0, allTrades ? undefined : FEW).map(([t, coin, usd, s]) => `<tr><td>${moment(t)}</td><th scope="row">${safe(coin)}</th><td>${time(s)}</td><td>${change(usd)}</td></tr>`).join('')}</tbody></table></div>
        ${b.last.length > FEW ? `<button class="btn more" type="button" data-all>${allTrades ? 'Show fewer' : 'Show more'}</button>` : ''}` : '<p class="muted">No trades yet.</p>'}</section>
      <div class="side-by">
        ${held.length ? holding(held) : ''}
        <section class="panel"><h2>How it works now</h2><dl class="set">${set.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><p class="muted">Change it on the Mac, on the bot's own page.</p></section>
      </div>
    </div>`
  drawPlots(b, cut)
}

function real() {
  const p = data.practice
  if (!p) return nothing('Real money', 'The bot has not started its diary yet.')
  const words = { exchange: 'Exchange', connect: 'the file that connects it', start: 'the file for real money', tax: 'tax', move: 'move the money', ...data.words }
  const f = (isLive() ? data.real : p).forecast
  const losses = f ? `${Math.round(f.loss * 100)} of 100 simulated months end with a loss.` : 'Not worked out yet.'
  const end = f?.fan?.at(-1)
  const ahead = end
    ? `<section class="panel plot"><h2>The next ${f.days} days in a million simulated futures</h2><div class="chart" id="ahead"></div>
      <p class="muted">Before tax, nine of ten end between ${money(end[0], false, 0)} and ${money(end[4], false, 0)}. After ${safe(words.tax)} the middle one is ${money(f.median, false, 0)}. ${isLive() ? losses + ' ' : ''}The simulated bot is on day and night, and real life can turn out worse.</p></section>`
    : ''
  const heading = (word) => `<div class="heading"><h1>Real money</h1><span class="pretend">${word}</span></div>`
  if (isLive()) {
    const { began, put_in, usd } = data.real
    main.innerHTML = `${heading('Started')}<dl class="facts lead">${[['Since', date(began)], ['Put in', money(put_in)], ['Account', money(usd ?? 0)]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>${ahead}`
  } else {
    const { need, minutes, today, earliest } = p.practice
    const passed = !!data.real?.passed
    const fell = p.stopped === 'fall'
    const done = passed ? need : fell ? 0 : Math.min(p.practice.done, need)
    const { says, trades, hours } = p.proof || {}
    const far = ([n, of]) => `${Math.min(n, of)} of ${of}`
    const luck = { earns: 'Practice earns more than luck explains.', loses: 'Practice is losing right now.', unclear: 'Not proven yet.' }
    const steps = [
      [done >= need, `${need} practice days`, done >= need ? 'Done.' : fell ? 'Practice lost too much and stopped. The days start over when it goes on.' : `${done} done. A day counts when the bot has been on and free to buy for ${minutes / 60} hours.`],
      [passed || says === 'earns', 'A profit that is not luck', passed ? 'Done.' : luck[says] || `Too early to tell.${trades ? ` ${far(trades)} trades and ${far(hours)} hours so far.` : ''}`],
      [!!f?.go, 'Good odds', losses],
      [data.connected, words.exchange + ' connected', data.connected ? 'Done.' : `On the Mac, open ${words.connect} and follow the steps.`],
    ]
    const ready = steps.every(([ok]) => ok)
    const last = `${data.real ? '' : words.move + '. Then '}open ${words.start} on the Mac.`
    steps.push([false, 'Real money started', ready ? last[0].toUpperCase() + last.slice(1) : 'When the rest is done, ' + last])
    main.innerHTML = `${heading(data.real ? 'Not running' : ready ? 'Ready' : 'Locked')}
      <section class="lead days"><p class="big"><strong>${done}</strong> of ${need} practice days</p>
        <dl class="facts">${done < need ? `<div><dt>Practised ${oldDay() || 'today'}</dt><dd>${Math.floor(today / 60)} h ${today % 60} min</dd></div>` : ''}
        ${earliest && done < need && !late() && !p.stopped && !p.paused ? `<div><dt>Ready at the earliest</dt><dd>${date(earliest)}</dd></div>` : ''}</dl>
        <div class="blocks" role="img" aria-label="${done} of ${need} practice days done">${Array.from({ length: need }, () => '<i><b></b></i>').join('')}</div></section>
      <div class="two even">
        <section class="panel"><h2>Before real money</h2><ol class="steps">${steps.map(([ok, name, note]) => `<li class="${ok ? 'ok' : ''}">${icon(ok ? 'check' : 'wait')}<div><b>${safe(name)}</b><p>${safe(note)}</p></div></li>`).join('')}</ol></section>
        ${ahead}
      </div>`
    main.querySelectorAll('.blocks b').forEach((b, i) => {
      b.style.width = (i < done ? 100 : i === done && today < minutes ? (today / minutes) * 100 : 0) + '%'
    })
  }
  if (end) undo.push(fan($('#ahead'), f.fan, { from: f.at, start: f.from, label: `Forecast for ${f.days} days. Arrow keys move along it.` }))
}

function farm() {
  const b = data?.practice && book()
  // Today and the six days before it, against the seven before those.
  const week = (from) => (b?.days || []).filter(([d]) => {
    const age = (data.at - apart(data) - noon(d)) / DAY - from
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
  main.innerHTML = `<div class="heading"><h1>${title}</h1>${data.real && ['Profit', 'Trades'].includes(title) ? modes() : ''}</div><div class="panel x-empty"><b>${say}</b></div>`
}

function gate(wrong) {
  document.title = 'Trading bot dashboard'
  $('#nav').hidden = true
  $('#nav').replaceChildren()
  main.innerHTML = `<form class="panel gate"><h1>Trading bot</h1>
    <label>Access code<input name="code" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
    <p role="alert">${wrong ? 'Wrong code.' : ''}</p>
    <button class="btn primary">Open</button>
    <p class="muted">On the Mac: open Trading bot on the desktop once more. On the phone: press Phone on the Mac and scan the square.</p></form>`
  main.querySelector('form').onsubmit = async (e) => {
    e.preventDefault()
    const typed = findCode(new FormData(e.target).get('code'))
    if (!typed) return (main.querySelector('[role=alert]').textContent = 'Wrong code.')
    use(typed)
    await pull()
    render()
  }
}

// --- moving around ------------------------------------------------------------------

function render() {
  undo.forEach((f) => f())
  undo = []
  drawn = oldDay()
  if (!code() || trouble === 'code') return gate(trouble === 'code')
  if (location.hash === '#main' && main.childElementCount) return main.focus()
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
  else if (!data) main.innerHTML = `<p class="muted loading" role="status">${!window.DecompressionStream ? 'This browser is too old for the page. Update it, or use another one.' : trouble ? 'Could not get the numbers. Trying again in a minute.' : 'Getting the numbers…'}</p>`
  else ({ overview, trades, day: dayTrading, real })[view]()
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
/** New numbers take nobody's place on the page who uses the keyboard. */
function redraw() {
  const stops = () => [...document.querySelectorAll('#nav a, #main :is(a, button, summary, svg[tabindex])')]
  const at = stops().indexOf(document.activeElement)
  render()
  stops()[at]?.focus({ preventScroll: true })
}
/** Feedback and Healthy have no numbers. Drawing them again would throw away what is being written or watched. */
const hasNumbers = () => !['feedback', 'healthy'].includes(view)
async function again() {
  if (document.hidden || !code()) return
  const shut = !!$('.gate')
  const newer = await pull()
  if (shut && trouble) return // somebody may be writing the code
  if (shut || trouble === 'code' || ((newer || drawn !== oldDay()) && hasNumbers())) redraw()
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
  if ('all' in b.dataset) {
    allTrades = !allTrades
    render()
    $('[data-all]').focus({ preventScroll: allTrades })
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
if (trouble === 'code' || hasNumbers()) render()
setInterval(again, 60_000)
