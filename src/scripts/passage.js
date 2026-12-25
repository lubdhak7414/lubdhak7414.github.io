/* eslint-disable no-undef, @typescript-eslint/ban-ts-comment */
// @ts-nocheck
// The way from one page to the next, the same as between the places of the home page: what is on screen
// gathers into one black circle, and the next page opens out of it.
// The circle is made of the page's sections. It breaks into one piece for each, which flies to that section's
// dot in the contents and stays there while the page is read; what is left goes up to be the star in the menu.
// Leaving, the pieces fly home and each one makes the circle larger. A page without sections (the lists) has
// the whole circle go up to the star and come down again.
// The home page draws its own half (orbit/engine.js); look: .passage in app.css.
import { bezier, clamp } from './ease.js'
import { lensAt } from './lens.js'

const DOT = { x: 0.5, y: 0.42, r: 10 } // as in engine.js
const OUT_MS = 520,
	IN_MS = 600
const CAMERA = bezier(0.7, 0, 0.3, 1),
	RISE = 'cubic-bezier(0.16, 1, 0.3, 1)',
	SINK = 'cubic-bezier(0.5, 0, 0.9, 0.4)'
// The pieces leave and land on a bell: a few, then most of them, then the last few. The circle shrinks and
// grows on the same bell, so every piece is a part of it.
const SPLIT = { ms: 900, sigma: 70, ease: bezier(0.2, 0.7, 0.2, 1) }, // launched hard, lands softly
	MERGE = { ms: 430, sigma: 48, ease: bezier(0.55, 0, 0.9, 0.45) }, // faster all the way in
	Z0 = 2.3, // where the bell starts and ends
	MOST = 14 // more sections than this only fade in and out
const still = matchMedia('(prefers-reduced-motion: reduce)')
const root = document.documentElement
const mix = (a, b, t) => a + (b - a) * t

// how far along the bell z is, 0 to 1 (a logistic curve this close to the bell's own sum is all it takes)
const sum = (z) => 1 / (1 + Math.exp(-1.702 * z))
const bell = (z) => clamp((sum(z) - sum(-Z0)) / (sum(Z0) - sum(-Z0)))
const bellAt = (p) => {
	const q = sum(-Z0) + p * (sum(Z0) - sum(-Z0))
	return Math.log(q / (1 - q)) / 1.702
}

// ---- where things are, in px of the drawing ----
const stage = () => document.getElementById('passage')
let hub = DOT // where the circle stands, as a share of the window: the middle, or a close-up's telescope
function box() {
	const { left, top } = stage().getBoundingClientRect() // it starts after the scrollbar's strip
	return { left, top, x: hub.x * innerWidth - left, y: hub.y * innerHeight - top }
}
const centre = (el, b, dx) => {
	const r = el.getBoundingClientRect()
	return {
		x: r.left - b.left + (dx ?? r.width / 2),
		y: r.top - b.top + r.height / 2,
		on: r.width > 0
	}
}
function menuStar(b) {
	const s = document.querySelector('.nav .mark circle')
	if (!s) return null
	return { ...centre(s, b), r: s.getBoundingClientRect().width / 2 }
}
/** The dots of this page's sections: beside the text, at its head on a narrow window, or in the text itself. */
function dots(b, leaving) {
	const seen = (q) => [...document.querySelectorAll(q)].filter((el) => el.getClientRects().length)
	let all = seen('.toc a').map((a) => {
		// the dot is drawn on the line's first row, 7.5px in (app.css)
		const r = a.getBoundingClientRect(),
			top = parseFloat(getComputedStyle(a, '::before').top) || 0
		return {
			x: r.left - b.left + 7.5,
			y: r.top - b.top + top + 7.5,
			r: 3,
			tone: getComputedStyle(a).getPropertyValue('--dot')
		}
	})
	if (!all.length) {
		const marks = seen('.bits i, .row-dot').map((el) => ({
			...centre(el, b),
			r: 3,
			tone: getComputedStyle(el).color
		}))
		const onScreen = marks.some((m) => m.y > 0 && m.y < innerHeight)
		// read past the head: the headings themselves let go of their dots
		all =
			leaving && !onScreen && marks.length
				? seen('.prose > h2').map((h) => ({
						...centre(h, b, 4.5),
						y: h.getBoundingClientRect().top - b.top,
						r: 4.5
					}))
				: marks
	}
	// Leaving, what is far out of sight above or below is only a piece or two: all of them would come from one
	// point and draw one thick bar.
	if (leaving && all.length) {
		const above = all.filter((d) => d.y < -40).slice(0, -2),
			below = all.filter((d) => d.y > innerHeight + 40).slice(2)
		all = all.filter((d) => !above.includes(d) && !below.includes(d))
	}
	// what is out of sight comes from just outside the window
	return all
		.map((d) => ({ ...d, y: Math.max(-40, Math.min(innerHeight + 40, d.y)) }))
		.slice(0, MOST)
}

// ---- the drawing ----
const ink = '#000'
let raf = 0,
	run = null // the move that is on screen: { pieces, core, pose(ms), ms, then }
function paint(now) {
	if (!run) return
	const canvas = stage()?.querySelector('canvas')
	if (!canvas) {
		finish()
		return
	}
	const ms = now - run.t0,
		dpr = Math.min(devicePixelRatio || 1, 2),
		w = canvas.clientWidth,
		h = canvas.clientHeight
	if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
		canvas.width = Math.round(w * dpr)
		canvas.height = Math.round(h * dpr)
	}
	const c = canvas.getContext('2d')
	c.setTransform(dpr, 0, 0, dpr, 0, 0)
	c.clearRect(0, 0, w, h)
	run.pieces.forEach((d) => piece(c, d, ms))
	const core = run.core(ms)
	c.fillStyle = ink
	c.globalAlpha = 1
	c.beginPath()
	c.arc(core.x, core.y, Math.max(0, core.r), 0, 7)
	c.fill()
	run.now = ms
	if (ms >= run.ms) finish()
	else raf = requestAnimationFrame(paint)
}
// one shape that changes as it goes: the faster, the longer, thinner and lighter; at rest exactly a round dot
function piece(c, d, ms) {
	const p = d.at(ms)
	if (p.k <= 0) return
	const q = d.at(ms - 16.7),
		vx = p.x - q.x,
		vy = p.y - q.y,
		speed = Math.hypot(vx, vy),
		long = Math.min(150, speed * 1.15, Math.hypot(p.x - d.home.x, p.y - d.home.y) / 2),
		size = mix(2.4, d.r, p.k),
		thick = Math.max(0.7, size / (1 + speed * 0.035)),
		a = Math.atan2(vy, vx),
		light = 1 / (1 + speed * 0.045)
	c.beginPath()
	if (long > 0.3) {
		const tail = c.createLinearGradient(
			p.x,
			p.y,
			p.x - Math.cos(a) * long * 2,
			p.y - Math.sin(a) * long * 2
		)
		tail.addColorStop(0, `rgba(0,0,0,${light})`)
		tail.addColorStop(1, `rgba(0,0,0,${light * (1 - clamp(speed / 4))})`)
		c.fillStyle = tail
		c.ellipse(p.x - Math.cos(a) * long, p.y - Math.sin(a) * long, long + thick, thick, a, 0, 7)
	} else {
		c.fillStyle = ink
		c.arc(p.x, p.y, size, 0, 7)
	}
	// it takes on the tone of its place in the list as it lands: black where read, grey where not
	const settle = d.tone ? clamp((p.k - 0.9) / 0.1) : 0
	c.globalAlpha = 1 - settle
	c.fill()
	if (settle) {
		c.globalAlpha = settle
		c.fillStyle = d.tone
		c.beginPath()
		c.arc(p.x, p.y, size, 0, 7)
		c.fill()
	}
	c.globalAlpha = 1
}
function play(move) {
	run?.then?.()
	run = { ...move, t0: performance.now(), now: 0 }
	stage().classList.add('drawn') // the circle in the HTML hands over to the drawing
	const done = new Promise((then) => (run.then = then))
	cancelAnimationFrame(raf)
	paint(run.t0) // at once: no frame goes by without the circle
	return done
}
function finish() {
	const then = run?.then
	run = null
	then?.()
}
function wipe() {
	const canvas = stage()?.querySelector('canvas')
	canvas?.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
	stage()?.classList.remove('drawn')
}

/** The pieces' launches and hits: n moments on the bell, the middle of it c ms from the start. */
const hits = (n, c, sigma) => Array.from({ length: n }, (_, i) => c + bellAt((i + 0.5) / n) * sigma)

/** The parts of the page that are on screen, in reading order. */
function parts() {
	const all = []
	document.querySelectorAll('.rail > *, .main > *, .column > .foot').forEach((el) => {
		if (el.matches('.doc, #posts')) all.push(...el.children)
		else all.push(el)
	})
	return all.filter((el) => {
		const r = el.getBoundingClientRect()
		return r.height > 0 && r.bottom > 0 && r.top < innerHeight
	})
}

let going = null
/** The page gathers into the circle. Resolves when only the circle is left. */
export function gather(to) {
	going ??= gatherNow(to)
	return going
}
async function gatherNow(to) {
	const page = document.querySelector('.column')
	if (still.matches || !page || !stage()) return
	// a case study goes back into its own close-up, right where the telescope is
	const closeup = document.querySelector('.doc--case') && document.querySelector('.skyway-a')?.hash
	const before = run,
		waiting = root.classList.contains('passing')
	if (!waiting) hub = DOT
	if (!waiting && closeup && to?.pathname === '/' && to.hash === closeup) {
		const l = lensAt(innerWidth, innerHeight)
		hub = { x: l.lx / innerWidth, y: l.ly / innerHeight }
	}
	stage().style.setProperty('--x', hub.x)
	stage().style.setProperty('--y', hub.y)
	const b = box(),
		at = page.getBoundingClientRect(),
		star = menuStar(b)
	clearTimeout(window.passageTimer)
	// a page that is still opening turns round where it is
	const core = before ? before.core(before.now) : waiting ? { x: b.x, y: b.y, r: DOT.r } : null
	const from = before
		? before.pieces.map((d) => ({ ...d.at(before.now), r: d.r })).filter((d) => d.k > 0)
		: waiting
			? []
			: dots(b, true)
	root.classList.remove('opening')
	root.classList.add('passing', 'lifted')
	page.style.transformOrigin = `${hub.x * innerWidth - at.left}px ${hub.y * innerHeight - at.top}px`
	const sunk = page.animate(
		[
			{ opacity: 1, transform: 'none' },
			{ opacity: 0, transform: 'scale(0.6)' }
		],
		{ duration: OUT_MS * 0.8, easing: SINK, fill: 'forwards' }
	)
	const c = MERGE.ms + Z0 * MERGE.sigma,
		hit = hits(from.length, c, MERGE.sigma),
		start = core ?? (from.length ? { x: b.x, y: b.y, r: 0 } : (star ?? { x: b.x, y: b.y, r: 0 }))
	const drawn = play({
		ms: from.length ? c + Z0 * MERGE.sigma : OUT_MS,
		pieces: from.map((d, i) => ({
			...d,
			home: b,
			tone: '',
			at(ms) {
				const k = 1 - MERGE.ease(clamp((ms - hit[i] + MERGE.ms) / MERGE.ms))
				return { x: mix(b.x, d.x, k), y: mix(b.y, d.y, k), k }
			}
		})),
		core(ms) {
			const k = CAMERA(clamp(ms / OUT_MS)),
				full = from.length ? Math.sqrt(bell((ms - c) / MERGE.sigma)) : k
			return { x: mix(start.x, b.x, k), y: mix(start.y, b.y, k), r: mix(start.r, DOT.r, full) }
		}
	})
	await Promise.all([drawn, sunk.finished.catch(() => {})])
	wipe()
}

/** The page opens out of the circle. */
export function open() {
	clearTimeout(window.passageTimer)
	going = null
	const page = document.querySelector('.column')
	page?.getAnimations().forEach((a) => a.cancel())
	if (page) page.style.transformOrigin = ''
	if (!root.classList.contains('passing')) return
	root.classList.remove('passing')
	if (still.matches || !stage()) {
		root.classList.remove('lifted')
		return
	}
	root.classList.add('opening')
	hub = {
		x: +(stage().style.getPropertyValue('--x') || DOT.x),
		y: +(stage().style.getPropertyValue('--y') || DOT.y)
	}
	const b = box(),
		to = dots(b),
		n = to.length,
		star = menuStar(b) ?? { x: b.x, y: b.y, r: 0 },
		c = Z0 * SPLIT.sigma,
		start = hits(n, c, SPLIT.sigma),
		up = n ? c : 0 // the rest of it leaves for the menu when most of the pieces are out
	root.classList.toggle('lifted', n > 0)
	play({
		ms: Math.max(up + IN_MS, n && start[n - 1] + SPLIT.ms),
		pieces: to.map((d, i) => ({
			...d,
			home: b,
			at(ms) {
				const k = SPLIT.ease(clamp((ms - start[i]) / SPLIT.ms))
				return { x: mix(b.x, d.x, k), y: mix(b.y, d.y, k), k }
			}
		})),
		core(ms) {
			const k = CAMERA(clamp((ms - up) / IN_MS)),
				left = n ? mix(DOT.r, 4, bell((ms - c) / SPLIT.sigma)) : DOT.r
			return { x: mix(b.x, star.x, k), y: mix(b.y, star.y, k), r: mix(left, star.r, k) }
		}
	}).then(() => {
		if (run || root.classList.contains('passing')) return // it was turned round
		root.classList.remove('opening', 'lifted')
		wipe()
	})
	// block by block, out of the circle: down from it below, up from it above
	parts().forEach((el, i) =>
		el.animate(
			[
				{
					opacity: 0,
					transform: `translateY(${el.getBoundingClientRect().top > innerHeight * hub.y ? -22 : 22}px)`
				},
				{ opacity: 1, transform: 'none' }
			],
			{
				duration: 720,
				delay: (n ? 280 : 240) + Math.min(i, 6) * 60,
				easing: RISE,
				fill: 'backwards'
			}
		)
	)
}

/** The first opening after a full load, unless another page was asked for already. */
export const openFirst = () => going || open()

/** Tell the next page that it starts from the circle, and where that is. */
export function passOn() {
	try {
		sessionStorage.setItem('passage', [Date.now(), hub.x, hub.y].join(' '))
	} catch {
		/* storage is off: the next page simply appears */
	}
}
