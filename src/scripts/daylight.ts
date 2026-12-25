// The sky over a place: its clock, and where the sun (by day) or the moon (by night) stands on its way from
// one horizon to the other. Computed here from the sun's own movement, no network. Used by the two skies of the
// contact card and by the small one beside the rocket. The list of cities is not imported here: only the card
// needs it, and it is long.

const RAD = Math.PI / 180
const DAY = 86400000

export type Coords = [number, number]
type Parts = { y: number; mo: number; d: number; h: number; mi: number; s: number }

export const DHAKA = { zone: 'Asia/Dhaka', at: [23.81, 90.41] as Coords }

const pad = (n: number) => String(n).padStart(2, '0')
const mod = (n: number, m: number) => ((n % m) + m) % m
// The home page's clock: "11:36 pm".
const clockOf = (p: Parts) => `${p.h % 12 || 12}:${pad(p.mi)} ${p.h < 12 ? 'am' : 'pm'}`

// Wall-clock fields in a zone (the visitor's own when `timeZone` is undefined).
function partsIn(at: Date, timeZone?: string): Parts {
	const f = new Intl.DateTimeFormat('en-GB', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric',
		second: 'numeric'
	})
	const p: Record<string, number> = {}
	for (const { type, value } of f.formatToParts(at)) p[type] = Number(value)
	return { y: p.year, mo: p.month, d: p.day, h: p.hour % 24, mi: p.minute, s: p.second }
}
// Minutes east of UTC for a zone at an instant, from the zone's own wall clock.
function offsetOf(parts: Parts, at: Date) {
	const wall = Date.UTC(parts.y, parts.mo - 1, parts.d, parts.h, parts.mi, parts.s)
	return Math.round((wall - Math.floor(at.getTime() / 1000) * 1000) / 60000)
}
/** How far Dhaka's clock is from the visitor's: "6 hours ahead of you", "5 h 30 min behind you". */
export function apart(minutes: number) {
	if (minutes === 0) return 'same time as you'
	const all = Math.abs(minutes)
	const h = Math.floor(all / 60)
	const m = all % 60
	const long = m
		? [h ? `${h} h` : '', `${m} min`].filter(Boolean).join(' ')
		: `${h} hour${h > 1 ? 's' : ''}`
	return `${long} ${minutes > 0 ? 'ahead of' : 'behind'} you`
}
function utcLabel(offset: number) {
	const sign = offset < 0 ? '-' : '+'
	const abs = Math.abs(offset)
	return `UTC${sign}${Math.floor(abs / 60)}${abs % 60 ? `:${pad(abs % 60)}` : ''}`
}
// Old IANA names some browsers still report.
const renamed: Record<string, string> = {
	Calcutta: 'Kolkata',
	Saigon: 'Ho Chi Minh',
	Katmandu: 'Kathmandu',
	Rangoon: 'Yangon',
	Kiev: 'Kyiv'
}
/** "Europe/London" -> "London", "America/Argentina/Buenos_Aires" -> "Buenos Aires". */
export function cityOf(zone: string | undefined, offset: number) {
	if (!zone || !zone.includes('/') || zone.startsWith('Etc/')) return utcLabel(offset)
	const city = zone.slice(zone.lastIndexOf('/') + 1)
	return renamed[city] ?? city.replace(/_/g, ' ')
}

// NOAA general solar position approximation: sunrise and sunset instants at a place for a
// calendar date there (zenith 90.833 degrees for refraction and the sun's disc), given the
// zone's offset in minutes. The solar noon is the one nearest local noon of that date, so it
// holds where the clock is far from the longitude too (Samoa, Kiribati). NaN when the sun
// doesn't rise or set that day.
function sunTimes([lat, lon]: Coords, y: number, m: number, d: number, off: number) {
	const midnight = Date.UTC(y, m - 1, d)
	const doy = Math.round((midnight - Date.UTC(y, 0, 1)) / DAY) + 1
	const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
	const g = ((2 * Math.PI) / (leap ? 366 : 365)) * (doy - 1)
	const eqtime =
		229.18 *
		(0.000075 +
			0.001868 * Math.cos(g) -
			0.032077 * Math.sin(g) -
			0.014615 * Math.cos(2 * g) -
			0.040849 * Math.sin(2 * g))
	const decl =
		0.006918 -
		0.399912 * Math.cos(g) +
		0.070257 * Math.sin(g) -
		0.006758 * Math.cos(2 * g) +
		0.000907 * Math.sin(2 * g) -
		0.002697 * Math.cos(3 * g) +
		0.00148 * Math.sin(3 * g)
	const ha =
		Math.acos(
			Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(decl)) -
				Math.tan(lat * RAD) * Math.tan(decl)
		) / RAD
	const noon = midnight + (720 - 4 * lon - eqtime) * 60000
	const shift = Math.round((midnight - off * 60000 + DAY / 2 - noon) / DAY) * DAY
	return { rise: noon + shift - 4 * ha * 60000, set: noon + shift + 4 * ha * 60000 }
}

// Where the sun or moon is on the arc at instant t, for a place, its wall-clock date and its
// offset: by day from sunrise to sunset, by night from the last sunset to the next sunrise
// (looked for across three days, since a night can end or start on another date). Without a
// place, or next to a polar day or night, 06:00-18:00 by the clock.
function skyAt(t: number, p: Parts, where: Coords | undefined, off: number) {
	const clock = () => {
		const m = p.h * 60 + p.mi
		return m >= 360 && m < 1080
			? { f: (m - 360) / 720, night: false }
			: { f: mod(m - 1080, 1440) / 720, night: true }
	}
	if (!where) return clock()
	const day = (k: number) => {
		const o = new Date(Date.UTC(p.y, p.mo - 1, p.d) + k * DAY)
		return sunTimes(where, o.getUTCFullYear(), o.getUTCMonth() + 1, o.getUTCDate(), off)
	}
	const days = [day(-1), day(0), day(1)]
	if (days.some((e) => Number.isNaN(e.rise))) return clock()
	const today = days[1]
	if (t >= today.rise && t <= today.set) {
		return { f: (t - today.rise) / (today.set - today.rise), night: false }
	}
	const from = Math.max(...days.map((e) => e.set).filter((x) => x <= t))
	const to = Math.min(...days.map((e) => e.rise).filter((x) => x > t))
	if (!Number.isFinite(from) || !Number.isFinite(to)) return clock()
	return { f: (t - from) / (to - from), night: true }
}

/** The clock of a zone (the visitor's own when it is undefined), its minutes east of UTC, and its sky: f runs
    from 0 at the left foot of the arc to 1 at the right one. */
export function skyOver(at: Date, zone: string | undefined, where: Coords | undefined) {
	const parts = partsIn(at, zone)
	const offset = offsetOf(parts, at)
	return { clock: clockOf(parts), offset, ...skyAt(at.getTime(), parts, where, offset) }
}
