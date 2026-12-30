// node --test tests/*.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { money, ticks } from '../charts.mjs'
import * as lock from '../lock.mjs'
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
