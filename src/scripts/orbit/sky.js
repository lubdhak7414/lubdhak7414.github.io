/* eslint-disable no-undef, @typescript-eslint/ban-ts-comment */
// @ts-nocheck
// Where the real sky is over Dhaka right now: the sun (day or night) and Sirius, the star called
// Lubdhak in Bengali. Low-precision formulas (good to well under a degree), no network.

const LAT = 23.8103
const LON = 90.4125
const RAD = Math.PI / 180
const SIRIUS = { ra: 101.2872, dec: -16.7161 } // J2000, degrees

const sin = (d) => Math.sin(d * RAD)
const cos = (d) => Math.cos(d * RAD)
const tan = (d) => Math.tan(d * RAD)
const daysSinceJ2000 = (ms) => (ms - 946728000000) / 86400000

/** Altitude above the horizon and azimuth (from north, clockwise) of a point on the sky, in degrees. */
function altAz(ra, dec, ms) {
	const lst = 280.46061837 + 360.98564736629 * daysSinceJ2000(ms) + LON
	const h = lst - ra
	const alt = Math.asin(sin(LAT) * sin(dec) + cos(LAT) * cos(dec) * cos(h)) / RAD
	const az = Math.atan2(sin(h), cos(h) * sin(LAT) - tan(dec) * cos(LAT)) / RAD + 180
	return { alt, az: ((az % 360) + 360) % 360 }
}

export function sunAltitude(ms = Date.now()) {
	const d = daysSinceJ2000(ms)
	const g = 357.528 + 0.9856003 * d
	const lon = 280.46 + 0.9856474 * d + 1.915 * sin(g) + 0.02 * sin(2 * g)
	const tilt = 23.439
	const ra = Math.atan2(cos(tilt) * sin(lon), cos(lon)) / RAD
	const dec = Math.asin(sin(tilt) * sin(lon)) / RAD
	return altAz(ra, dec, ms).alt
}

export const sirius = (ms = Date.now()) => altAz(SIRIUS.ra, SIRIUS.dec, ms)

/** The next time Sirius comes over the Dhaka horizon, to the minute. */
export function siriusRise(from = Date.now()) {
	const step = 60000
	for (let t = from, was = sirius(from).alt; t < from + 25 * 3600000; t += step) {
		const now = sirius(t + step).alt
		if (was < 0 && now >= 0) return t + step
		was = now
	}
	return null
}

const POINTS = [
	'north',
	'northeast',
	'east',
	'southeast',
	'south',
	'southwest',
	'west',
	'northwest'
]
export const compass = (az) => POINTS[Math.round(az / 45) % 8]

// The figure of Canis Major around Sirius: right ascension and declination in degrees, magnitude.
// Brightest first, so the newest writing sits on the brightest stars.
const CANIS_MAJOR = [
	['adhara', 104.656, -28.972, 1.5],
	['wezen', 107.098, -26.393, 1.84],
	['mirzam', 95.675, -17.956, 1.98],
	['aludra', 111.024, -29.303, 2.45],
	['furud', 95.078, -30.063, 3.02],
	['omicron2', 105.756, -23.833, 3.02],
	['sigma', 105.43, -27.935, 3.47],
	['omega', 108.703, -26.773, 3.85],
	['omicron1', 103.533, -24.184, 3.87],
	['nu2', 99.171, -19.256, 3.95],
	['kappa', 102.46, -32.509, 3.96],
	['theta', 103.547, -12.039, 4.07],
	['muliphein', 105.94, -15.633, 4.12],
	['xi1', 97.964, -23.418, 4.33],
	['iota', 104.034, -17.054, 4.37]
]
/** Degrees from Sirius as seen from the ground (east is to the left, north is up). */
export const constellation = CANIS_MAJOR.map(([name, ra, dec, mag]) => ({
	name,
	dx: -(ra - SIRIUS.ra) * cos(dec),
	dy: -(dec - SIRIUS.dec),
	mag
}))
export const figure = [
	['sirius', 'mirzam'],
	['sirius', 'iota'],
	['iota', 'theta'],
	['theta', 'muliphein'],
	['muliphein', 'iota'],
	['sirius', 'omicron2'],
	['omicron2', 'wezen'],
	['wezen', 'omega'],
	['omega', 'aludra'],
	['wezen', 'sigma'],
	['sigma', 'adhara'],
	['adhara', 'furud'],
	['adhara', 'omicron1'],
	['omicron1', 'nu2'],
	['nu2', 'mirzam']
]
