// Only public Pages under the owner's account. Never accept arbitrary redirect URLs.
const owner = 'xoxy123'
const here = 'tradingbot-dashboard'
const cache = 'tradingbot.switch.v1'
const labels = {
  'tradingbot-dashboard': 'Trading bot',
  'backlot-dashboard': 'Backlot',
  'shredbound-dashboard': 'Shredbound',
  'clipper-dashboard': 'Shredbound Clippers',
  'studywarts-dashboard': 'StudyWarts',
  scenvik: 'Scenvik',
  dialdesk: 'Dialdesk',
}
const seeded = Object.keys(labels)
const isSlug = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9_.-]{0,99}$/i.test(s)
const title = (slug) =>
  Object.hasOwn(labels, slug)
    ? labels[slug]
    : slug
        .replace(/[-_.]?dashboard$/i, '')
        .replace(/[-_.]+/g, ' ')
        .replace(/\b[a-z]/g, (c) => c.toUpperCase()) || slug
const site = (slug) => 'https://' + owner + '.github.io/' + slug + '/'
export async function discover(load = fetch) {
  const slugs = new Set([here])
  for (let page = 1; ; page++) {
    const response = await load(
      `https://api.github.com/users/${owner}/repos?type=owner&per_page=100&page=${page}`,
      {
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(11000),
      },
    )
    if (!response.ok) throw Error('Discovery failed')
    const repos = await response.json()
    if (!Array.isArray(repos) || (!repos.length && page === 1)) throw Error('Unexpected response')
    for (const r of repos) {
      if (
        r.owner?.login.toLowerCase() !== owner ||
        !r.has_pages ||
        r.archived ||
        r.disabled ||
        r.private ||
        !isSlug(r.name)
      )
        continue
      if (
        seeded.includes(r.name) ||
        /dashboard/i.test(r.name) ||
        r.topics?.includes('dashboard') ||
        /\bdashboard\b/i.test(r.description || '')
      )
        slugs.add(r.name)
    }
    if (repos.length < 100) break
  }
  return [...slugs]
}

export function mountSwitcher() {
  const dialog = document.querySelector('#switcher')
  const list = dialog.querySelector('.destinations'),
    info = dialog.querySelector('[role=status]')
  const check = dialog.querySelector('.refresh')
  const open = document.querySelector('#switch-dashboard')
  let result = { items: seeded, time: 0 }
  try {
    const last = JSON.parse(localStorage.getItem(cache))
    if (last?.items?.includes(here) && last.items.every(isSlug) && Number.isFinite(last.time))
      result = last
  } catch {}
  function show() {
    const other = result.items
      .filter((x) => x !== here)
      .sort((a, b) => title(a).localeCompare(title(b)))
    list.replaceChildren()
    for (const slug of [here, ...other]) {
      const current = slug === here
      const link = document.createElement(current ? 'button' : 'a')
      if (current) {
        link.type = 'button'
        link.setAttribute('aria-current', 'page')
        link.onclick = () => dialog.close()
      } else {
        link.href = site(slug)
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
      }
      const badge = document.createElement('span')
      badge.textContent = title(slug)
        .split(' ')
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
      badge.setAttribute('aria-hidden', 'true')
      const label = document.createElement('b')
      label.textContent = title(slug)
      const state = document.createElement('small')
      state.textContent = current ? 'Current ✓' : '↗'
      link.append(badge, label, state)
      list.append(link)
    }
    info.textContent = result.time
      ? 'Last checked ' + new Date(result.time).toLocaleString()
      : 'Saved dashboards'
  }
  async function refresh() {
    if (check.disabled) return
    check.disabled = true
    info.textContent = 'Checking GitHub Pages…'
    try {
      const items = await discover()
      const added = items.filter((slug) => !result.items.includes(slug))
      const removed = result.items.filter((slug) => !items.includes(slug))
      result = { items, time: Date.now() }
      try {
        localStorage.setItem(cache, JSON.stringify(result))
      } catch {}
      show()
      const message = added.length ? 'Added ' + added.map(title).join(', ') : 'No new dashboards'
      info.textContent =
        message +
        (removed.length ? ' · ' + removed.length + ' removed' : '') +
        ' · ' +
        new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    } catch {
      info.textContent = 'GitHub check unavailable. Showing saved links. Try Refresh again later.'
    } finally {
      check.disabled = false
    }
  }
  open.onclick = () => {
    if (!check.disabled) show()
    dialog.showModal()
    if (Date.now() - result.time > 15 * 60 * 1000) refresh()
  }
  dialog.querySelector('.close-switch').onclick = () => dialog.close()
  check.onclick = refresh
  dialog.onclick = (e) => {
    const box = dialog.getBoundingClientRect()
    if (
      e.target === dialog &&
      (e.clientX < box.left ||
        e.clientX > box.right ||
        e.clientY < box.top ||
        e.clientY > box.bottom)
    )
      dialog.close()
  }
}
