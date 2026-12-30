// The numbers are locked on the Mac and opened here. The access code stays in this browser and is sent nowhere.
const NAME = 'tradingbot-dashboard.v1'
const KEPT = 'tradingbot.code.v1'
const REPO = 'xoxy123/tradingbot-dashboard'
const text = new TextEncoder()
let held = ''

const fits = (s) => /^[\w-]{16,64}$/.test(s)
/** Takes the code itself or a whole link with the code in it. */
export const findCode = (typed) => {
  const s = String(typed ?? '').trim()
  const found = s.match(/#code=([\w-]+)/)?.[1] ?? s
  return fits(found) ? found : ''
}

export const use = (code) => (held = code)
/** Kept in this browser only after it has opened the numbers. One that fits no longer stays until a better one is given. */
function keep() {
  try {
    localStorage.setItem(KEPT, held)
  } catch {}
}
export const forget = () => (held = '')
export function code() {
  const given = location.hash.startsWith('#code=') ? findCode(location.hash) : ''
  if (location.hash.startsWith('#code=')) history.replaceState(null, '', location.pathname + '#overview')
  if (given) held = given
  if (held) return held
  try {
    held = findCode(localStorage.getItem(KEPT))
  } catch {}
  return held
}
export const link = () => location.origin + location.pathname + '#code=' + held

async function get(url, headers) {
  const answer = await fetch(url, {
    headers,
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(12000),
  })
  if (!answer.ok) throw Error('net')
  return new Uint8Array(await answer.arrayBuffer())
}

/** The locked file. A page opened from the Mac itself reads the copy beside it. */
async function fetchLocked() {
  if (['127.0.0.1', 'localhost'].includes(location.hostname)) return get('./live.bin')
  const minute = Math.floor(Date.now() / 60000)
  try {
    return await get(`https://raw.githubusercontent.com/${REPO}/data/live.bin?${minute}`)
  } catch {
    return get(`https://api.github.com/repos/${REPO}/contents/live.bin?ref=data`, { accept: 'application/vnd.github.raw+json' })
  }
}

export async function unlock(locked, code) {
  const key = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', text.encode(NAME + ':' + code)), 'AES-GCM', false, ['decrypt'])
  let open
  try {
    open = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: locked.subarray(0, 12), additionalData: text.encode(NAME) }, key, locked.subarray(12))
  } catch {
    throw Error('code')
  }
  return new Response(new Blob([open]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
}

export async function load() {
  const data = await unlock(await fetchLocked(), code())
  keep()
  return data
}
