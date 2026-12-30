// A QR code for a short link: bytes, error correction M, versions 1 to 6.
const TOTAL = [26, 44, 70, 100, 134, 172]
const CHECK = [10, 16, 26, 18, 24, 16]
const BLOCKS = [1, 1, 1, 2, 2, 4]
const EXP = new Uint8Array(510)
const LOG = new Uint8Array(256)
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x
  LOG[x] = i
  x <<= 1
  if (x & 256) x ^= 285
}
const times = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0)

function checkBytes(data, n) {
  let poly = [1]
  for (let i = 0; i < n; i++) {
    const next = Array(poly.length + 1).fill(0)
    poly.forEach((c, j) => {
      next[j] ^= c
      next[j + 1] ^= times(c, EXP[i])
    })
    poly = next
  }
  const left = [...data, ...Array(n).fill(0)]
  for (let i = 0; i < data.length; i++) {
    const f = left[i]
    if (f) poly.forEach((c, j) => (left[i + j] ^= times(c, f)))
  }
  return left.slice(data.length)
}

const MASKS = [
  (x, y) => (x + y) % 2,
  (x, y) => y % 2,
  (x) => x % 3,
  (x, y) => (x + y) % 3,
  (x, y) => ((y >> 1) + Math.floor(x / 3)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3),
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
]

function penalty(m) {
  const n = m.length
  let sum = 0
  let dark = 0
  for (const at of [(i, j) => m[i][j], (i, j) => m[j][i]]) {
    for (let i = 0; i < n; i++) {
      let run = 0
      let line = ''
      for (let j = 0; j < n; j++) {
        line += at(i, j) ? 1 : 0
        run = j && at(i, j) === at(i, j - 1) ? run + 1 : 1
        if (run === 5) sum += 3
        else if (run > 5) sum++
      }
      for (const eye of ['10111010000', '00001011101'])
        for (let k = line.indexOf(eye); k >= 0; k = line.indexOf(eye, k + 1)) sum += 40
    }
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      dark += m[y][x] ? 1 : 0
      if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) sum += 3
    }
  return sum + 10 * Math.floor(Math.abs((dark * 20) / (n * n) - 10))
}

/** Rows of true (dark) and false, without the white edge. */
export function qr(text) {
  const bytes = new TextEncoder().encode(text)
  const v = TOTAL.findIndex((t, i) => t - CHECK[i] * BLOCKS[i] >= bytes.length + 2)
  if (v < 0) throw Error('Too long for a QR code')
  const room = TOTAL[v] - CHECK[v] * BLOCKS[v]
  let bits = '0100' + bytes.length.toString(2).padStart(8, '0')
  for (const b of bytes) bits += b.toString(2).padStart(8, '0')
  bits += '0000'.slice(0, room * 8 - bits.length)
  const data = bits.match(/.{1,8}/g).map((b) => parseInt(b.padEnd(8, '0'), 2))
  for (let i = 0; data.length < room; i++) data.push(i % 2 ? 17 : 236)
  const size = room / BLOCKS[v]
  const parts = Array.from({ length: BLOCKS[v] }, (_, i) => data.slice(i * size, (i + 1) * size))
  const checks = parts.map((p) => checkBytes(p, CHECK[v]))
  const stream = []
  for (let i = 0; i < size; i++) for (const p of parts) stream.push(p[i])
  for (let i = 0; i < CHECK[v]; i++) for (const c of checks) stream.push(c[i])

  const n = 21 + 4 * v
  const m = Array.from({ length: n }, () => Array(n).fill(null))
  const eye = (cx, cy, r) => {
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        const far = Math.max(Math.abs(x), Math.abs(y))
        if (m[cy + y]?.[cx + x] !== undefined) m[cy + y][cx + x] = r === 4 ? far !== 2 && far !== 4 : far !== 1
      }
  }
  eye(3, 3, 4)
  eye(n - 4, 3, 4)
  eye(3, n - 4, 4)
  if (v) eye(n - 7, n - 7, 2)
  for (let i = 8; i < n - 8; i++) m[6][i] = m[i][6] = i % 2 === 0
  const format = (mask) => {
    let rest = mask
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >> 9) * 0x537)
    const code = ((mask << 10) | rest) ^ 0x5412
    const bit = (i) => ((code >> i) & 1) === 1
    for (let i = 0; i < 6; i++) m[i][8] = bit(i)
    m[7][8] = bit(6)
    m[8][8] = bit(7)
    m[8][7] = bit(8)
    for (let i = 9; i < 15; i++) m[8][14 - i] = bit(i)
    for (let i = 0; i < 8; i++) m[8][n - 1 - i] = bit(i)
    for (let i = 8; i < 15; i++) m[n - 15 + i][8] = bit(i)
    m[n - 8][8] = true
  }
  format(0)
  const free = m.map((row) => row.map((c) => c === null))
  let k = 0
  for (let right = n - 1; right > 0; right -= 2) {
    if (right === 6) right = 5
    for (let i = 0; i < n; i++)
      for (const x of [right, right - 1]) {
        const y = ((right + 1) & 2) === 0 ? n - 1 - i : i
        if (!free[y][x]) continue
        m[y][x] = k < stream.length * 8 && ((stream[k >> 3] >> (7 - (k & 7))) & 1) === 1
        k++
      }
  }
  let best = null
  MASKS.forEach((mask, id) => {
    const flip = () => {
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (free[y][x] && mask(x, y) === 0) m[y][x] = !m[y][x]
    }
    flip()
    format(id)
    const cost = penalty(m)
    if (!best || cost < best.cost) best = { cost, rows: m.map((r) => [...r]) }
    flip()
  })
  return best.rows
}
