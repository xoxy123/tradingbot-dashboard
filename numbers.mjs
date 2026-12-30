// Which part of the diary belongs to a chosen period. The line, the bars and the sums all come from here.
import { date } from './charts.mjs'

export const HOUR = 3_600_000
export const DAY = 24 * HOUR
export const noon = (d) => new Date(d + 'T12:00:00').getTime() // the middle of a day in this browser's time
/** The start of the day, so many days earlier. */
const daysBack = (t, n) => {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.setDate(d.getDate() - n)
}
/** How far the Mac's clock is from this browser's. The days in the numbers are the Mac's, also when somebody looks from another country. */
export const apart = ({ today, midnight }) => (midnight ? midnight - new Date(today + 'T00:00:00').getTime() : 0)

/** Points for the line and rows for the bars, for the chosen period. It begins with a full hour or day, so both add up to the same sum. */
export function slice(b, range, away = 0) {
  const end = b.at
  const begins = (n) => daysBack(end - away, n) + away // for numbers that do not say it themselves
  const [week, month] = b.from || [begins(6), begins(29)]
  const from = { day: Math.ceil((end - DAY) / HOUR) * HOUR, week, month, all: 0 }[range]
  /** From what was known when the period began, up to now. */
  const tidy = (list) => {
    const before = list.findLast((p) => p[0] < from)
    return [before ? [from, before[1]] : [Math.max(from, Math.min(b.began, end)), 0], ...list.filter((p) => p[0] >= from && p[0] < end), [end, b.profit]]
  }
  if (range === 'day') {
    const rows = b.hours
      .filter(([t]) => t >= from)
      .map(([t, , on, off]) => {
        const at = Math.floor(t / HOUR) * HOUR
        return { name: new Date(at).toLocaleTimeString('en-US', { hour: 'numeric' }), at, value: on + off, off }
      })
    return { points: tidy(b.fine), gap: 20 * 60_000, rows, per: 'hour' }
  }
  const days = b.days.filter(([d]) => noon(d) + away > from)
  const old = b.hours[0]?.[0] ?? end
  let sum = 0
  // Hours are kept for a month. Before that there is one point a day, so there a day between two points is no pause.
  const ends = b.days.map(([d, on, , , , off]) => [noon(d) + away + 11.9 * HOUR, (sum += on + off), 1.5 * DAY]).filter(([t]) => t > b.began && t < old)
  const hours = b.hours.map(([t, p], i) => (i || !ends.length ? [t, p] : [t, p, 1.5 * DAY]))
  let rows = days.map(([d, on, trades, dollars, minutes, off]) => ({ name: date(noon(d)), at: noon(d), value: on + off, trades, dollars, minutes, off }))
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
  const points = tidy([...ends, ...hours])
  return { points: points.length > 3 || b.began < from ? points : tidy(b.fine), gap: 2.5 * HOUR, rows, per } // in its first hours an account has only the fine ones
}

/** What the last seven days have earned, counted from the day the numbers are from. An account that stands still earns nothing. */
export const lastWeek = (b, today) => b.days.filter(([d]) => noon(d) > noon(today) - 6.5 * DAY).reduce((sum, [, on, , , , off]) => sum + on + off, 0)
