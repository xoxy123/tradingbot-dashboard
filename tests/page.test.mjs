// node --test tests/*.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { money, ticks } from '../charts.mjs'
import * as lock from '../lock.mjs'
import { apart, DAY, HOUR, lastWeek, noon, slice } from '../numbers.mjs'
import { qr } from '../qr.mjs'

const root = new URL('..', import.meta.url)
const read = (name) => readFileSync(new URL(name, root), 'utf8')
const CODE = 'test-code-0123456789ab'
// Locked with the sender on the Mac: {"v":1,"profit":1.5,"text":"å €"}
const SAMPLE = 'Aev0h5twislRmWbcEvb8ziBW7Hnq/3knoXR8WAtQCv/27tfhNvtdWEMqVYx38hx8lxzbAXLaNYKEsStTaU+UbmCl8tA54QjgMVZ0TAFxKn0rpR0sAwa5lw=='
const sample = () => new Uint8Array(Buffer.from(SAMPLE, 'base64'))

test('What the Mac locks can be opened here, with the right code only', async () => {
  assert.deepEqual(await lock.unlock(sample(), CODE), { v: 1, profit: 1.5, text: 'å €' })
  await assert.rejects(lock.unlock(sample(), CODE + 'x'), { message: 'code' })
  const touched = sample()
  touched[40] ^= 1
  await assert.rejects(lock.unlock(touched, CODE), { message: 'code' })
})

test('A code is found alone or in a link, and nothing else passes', () => {
  assert.equal(lock.findCode('  ' + CODE + ' '), CODE)
  assert.equal(lock.findCode('https://example.invalid/page/#code=' + CODE), CODE)
  for (const bad of ['', null, undefined, 'short', 'has spaces in the middle of it', '<b>0123456789abcdef</b>', 'x'.repeat(65)]) assert.equal(lock.findCode(bad), '')
})

test('A code is kept only after it has opened the numbers, and a bad download does not throw it away', async () => {
  const kept = new Map()
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }
  globalThis.location = { hash: '', hostname: 'localhost' }
  let file = sample()
  globalThis.fetch = async () => new Response(file)
  lock.use(CODE + 'x')
  await assert.rejects(lock.load(), { message: 'code' })
  assert.equal(kept.size, 0)
  lock.use(CODE)
  assert.equal((await lock.load()).profit, 1.5)
  assert.deepEqual([...kept.values()], [CODE])
  file = new Uint8Array(200)
  await assert.rejects(lock.load(), { message: 'code' })
  lock.forget()
  file = sample()
  assert.equal((await lock.load()).profit, 1.5)
})

test('Money has a real minus, and a plus only for a change', () => {
  assert.equal(money(1.155, true), '+$1.16')
  assert.equal(money(-2.5, true), '−$2.50')
  assert.equal(money(0, true), '$0.00')
  assert.equal(money(-0.001, true), '$0.00')
  assert.equal(money(1234.5), '$1,234.50')
})

test('The lines of a chart are round numbers around everything in it', () => {
  for (const [low, high] of [[0, 0.03], [-0.4, 3.9], [-12, 0], [80, 151.3], [0, 0]]) {
    const marks = ticks(low, high)
    assert.ok(marks[0] <= low + 1e-9 && marks.at(-1) >= high - 1e-9, `${low} ${high} ${marks}`)
    assert.ok(marks.length >= 2 && marks.length <= 8, String(marks))
  }
})

/** An account the way the sender describes it: a line a minute while the bot is on, and nothing while it is off. The days are those where the Mac is. */
function account(days, off, timeZone, end = new Date(2026, 11, 30, 15, 20).getTime()) {
  const clock = new Intl.DateTimeFormat('sv-SE', { timeZone })
  const names = new Map()
  const day = (t) => {
    const hour = Math.floor(t / HOUR)
    return names.get(hour) || names.set(hour, clock.format(hour * HOUR)).get(hour)
  }
  const [hours, table, fine] = [new Map(), new Map(), new Map()]
  let [seed, p, before] = [7, 0, null]
  const began = end - days * DAY
  for (let t = began; t <= end; t += 60_000) {
    if (off.some(([a, b]) => t >= end - a * DAY && t < end - b * DAY)) continue
    seed = (seed * 16807) % 2147483647
    const step = seed / 2147483647 - 0.495
    const gone = before !== null && t - before > 10 * 60_000
    p += step
    const h = hours.get(Math.floor(t / HOUR)) || [t, p, 0, 0]
    ;[h[0], h[1]] = [t, p]
    h[gone ? 3 : 2] += step
    hours.set(Math.floor(t / HOUR), h)
    const d = table.get(day(t)) || [day(t), 0, 1, 2, 0, 0]
    d[gone ? 5 : 1] += step
    d[4]++
    table.set(day(t), d)
    fine.set(Math.floor(t / 300_000), [t, p])
    before = t
  }
  const at = before
  const near = [...fine.values()]
  const today = day(at)
  let midnight = Math.floor(at / HOUR) * HOUR
  while (day(midnight - HOUR) === today) midnight -= HOUR
  /** When the Mac's day began, so many days before the last one. The clock may have changed since then. */
  const start = (n) => [-HOUR, 0, HOUR].map((h) => midnight - n * DAY + h).find((t) => day(t) !== day(t - HOUR))
  const old = near.findLast(([t]) => t < at - DAY - HOUR)
  return { away: apart({ today, midnight }), today, from: [start(6), start(29)], at, began, profit: p, hours: [...hours.values()].filter(([t]) => t >= at - 31 * DAY), days: [...table.values()], fine: [...(old ? [old] : []), ...near.filter(([t]) => t >= at - DAY - HOUR)] }
}
const nights = (days) => Array.from({ length: days }, (_, i) => [i + 0.8, i + 0.4])
const adds = (rows) => rows.reduce((sum, r) => sum + r.value, 0)

test('The line, the bars and the sum say the same for every period, also far from the Mac', () => {
  const situations = { 'day and night': account(100, []), 'off at night': account(60, nights(60)), 'off for a week': account(40, [[9.2, 1.1]]), 'off until just now': account(20, [[3, 0.001]]), 'two days': account(2, []), 'one hour': account(1 / 24, []), 'one minute': account(0, []), 'begun three minutes before midnight': account(3 + (15 * 60 + 20 + 3) / 1440, []), 'one short try in a long break': account(60, [[9, 3], [2.986, 0.01]]), 'the same, longer': account(80, [[31, 10], [9.986, 0.01]]) }
  for (const zone of ['America/Los_Angeles', 'Europe/Stockholm', 'Asia/Tokyo', 'Pacific/Auckland']) situations['the Mac in ' + zone] = account(40, nights(40), zone)
  for (const [name, b] of Object.entries(situations))
    for (const [range, most] of [['day', 24], ['week', 7], ['month', 30], ['all', 1000]]) {
      const { points, rows } = slice(b, range, b.away)
      const bars = adds(rows)
      assert.ok(Math.abs(points.at(-1)[1] - points[0][1] - bars) < 1e-6, `${name}, ${range}: line ${points.at(-1)[1] - points[0][1]}, bars ${bars}`)
      assert.ok(rows.length >= 1 && rows.length <= most && points.length >= 2, `${name}, ${range}: ${rows.length} bars, ${points.length} points`)
      assert.ok(points.every((p, i) => !i || p[0] >= points[i - 1][0]), `${name}, ${range}: the line goes back in time`)
      assert.equal(points.at(-1)[1], b.profit)
    }
  const all = slice(situations['day and night'], 'all')
  assert.equal(all.per, 'week')
  assert.ok(Math.abs(all.points.at(-1)[1] - all.rows.reduce((s, r) => s + r.value, 0)) < 1e-6)
  assert.equal(slice(situations['off at night'], 'week').rows.length, 7)
  assert.equal(slice(situations['day and night'], 'day').rows.length, 24)
  assert.equal(new Date(noon('2026-12-30')).getHours(), 12)
})

test('They also do in the weeks when the clock has changed in one country and not yet in the other', () => {
  const [here, wrong] = [process.env.TZ, []]
  try {
    for (const [mac, reader] of [['America/Denver', 'Europe/Stockholm'], ['Europe/Stockholm', 'America/Denver'], ['America/Denver', 'America/Denver']]) {
      process.env.TZ = reader
      for (const day of ['2027-03-15', '2027-03-17', '2027-03-28', '2027-04-02', '2027-04-20', '2027-10-31', '2027-11-03', '2027-11-10', '2027-12-02']) {
        const b = account(40, nights(40), mac, Date.parse(day + 'T18:20:00Z'))
        for (const range of ['week', 'month']) {
          const { points, rows } = slice(b, range, b.away)
          if (Math.abs(b.profit - points[0][1] - adds(rows)) > 1e-6 || rows.length !== { week: 7, month: 30 }[range]) wrong.push(`${mac} read in ${reader}, ${day}, ${range}`)
        }
        assert.ok(Math.abs(lastWeek(b, b.today) - adds(slice(b, 'week', b.away).rows)) < 1e-6, day)
      }
    }
  } finally {
    if (here === undefined) delete process.env.TZ
    else process.env.TZ = here
  }
  assert.deepEqual(wrong, [])
})

test('An account that stands still has earned nothing in the last seven days', () => {
  const b = account(40, [])
  assert.equal(lastWeek(b, '2027-01-09'), 0)
  assert.ok(Math.abs(lastWeek(b, '2027-01-02') - b.days.slice(-4).reduce((sum, d) => sum + d[1] + d[5], 0)) < 1e-9)
})

test('The square for the phone is square, with its three corners', () => {
  const rows = qr('https://xoxy123.github.io/tradingbot-dashboard/#code=' + CODE)
  const n = rows.length
  assert.ok(n >= 21 && (n - 17) % 4 === 0 && rows.every((r) => r.length === n))
  for (const [y, x] of [[0, 0], [0, n - 7], [n - 7, 0]])
    for (let i = 0; i < 7; i++) assert.ok(rows[y][x + i] && rows[y + 6][x + i] && rows[y + i][x] && rows[y + i][x + 6])
})

test('Every page file is named in the page, and nothing breaks its own rules', () => {
  const html = read('index.html')
  const rule = html.match(/Content-Security-Policy" content="([^"]+)"/)[1]
  assert.match(rule, /script-src 'self'; style-src 'self';/)
  assert.doesNotMatch(rule, /unsafe/)
  for (const name of readdirSync(root).filter((f) => f.endsWith('.mjs'))) {
    const code = read(name)
    assert.doesNotMatch(code, /<[a-z][^>`]*\sstyle="/, name + ' has a style the page would refuse')
    assert.doesNotMatch(code, /<[a-z][^>`]*\son[a-z]+="/, name)
    for (const [, from] of code.matchAll(/from '\.\/([\w.]+)'/g)) assert.ok(read(from), from)
  }
  for (const [, file] of html.matchAll(/(?:src|href)="\.\/([^"#]+)"/g)) assert.ok(readFileSync(new URL(file, root)).length, file)
})
