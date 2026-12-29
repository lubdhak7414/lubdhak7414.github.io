/* eslint-disable no-undef, @typescript-eslint/ban-ts-comment */
// @ts-nocheck
// The way from one page to the next, the same as between the places of the home page: what is on screen
// gathers into one black circle, and the next page opens out of it.
// The circle is made of the page's sections. It breaks into one piece for each, which flies to that section's
// dot in the contents and stays there while the page is read; what is left goes up to be the star in the menu.
// Leaving, the pieces fly home and each one makes the circle larger. A page without sections (the lists) has
// the whole circle go up to the star and come down again.
// Nothing is drawn over words that can be read: leaving, the text goes first and the pieces set off after it;
// arriving, each part of the page appears when the last piece has passed the place where it stands.
// The home page draws its own half (orbit/engine.js); look: .passage in app.css.
import { bezier, clamp } from './ease.js'
import { lensAt } from './lens.js'

const DOT = { x: 0.5, y: 0.42, r: 10 } // as in engine.js
const OUT_MS = 460,
	IN_MS = 520,
	HOLD = 190 // leaving: the head start of the text
const CAMERA = bezier(0.7, 0, 0.3, 1),
	RISE = 'cubic-bezier(0.16, 1, 0.3, 1)',
	SINK = [0.4, 0, 0.9, 0.6],
	SINK_MS = 230,
	SINK_TO = 0.84,
	FADE = 'cubic-bezier(0.45, 0, 0.5, 1)',
	MOVE_MS = 220,
	RISE_MS = 480,
	SHIFT = 10 // how far a block moves as it appears, px
// The pieces leave and land on a bell: a few, then most of them, then the last few. The circle shrinks and
// grows on the same bell, so every piece is a part of it.
const SPLIT = { ms: 640, sigma: 50, ease: bezier(0.2, 0.7, 0.2, 1) }, // launched hard, lands softly
	MERGE = { ms: 380, sigma: 40, ease: bezier(0.55, 0, 0.9, 0.45) }, // faster all the way in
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
			tone: rgb(getComputedStyle(a).getPropertyValue('--dot'))
		}
	})
	if (!all.length) {
		const marks = seen('.bits i, .row-dot').map((el) => ({
			...centre(el, b),
			r: 3,
			tone: rgb(getComputedStyle(el).color),
			flows: true // it scrolls with the page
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
/** Pages change without a move where nothing can be drawn, or where less motion is asked for. */
const plain = () => still.matches || !stage()?.querySelector('canvas')?.getContext('2d')
// a colour as three numbers, whatever way it is written
function rgb(colour) {
	const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
	c.fillStyle = colour.trim()
	c.fillRect(0, 0, 1, 1)
	return [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)]
}
const BLACK = [0, 0, 0]
const DOTS_IN = 180 // as in app.css
let raf = 0,
	run = null // the move that is on screen: { pieces, core(ms), ms, flown, landed, then }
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
	const resized = canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr),
		core = run.core(ms),
		was = run.drawn
	// all of it has landed and the words are still on their way: the picture stays as it is
	if (
		!resized &&
		was?.ms >= run.flown &&
		ms < run.landed &&
		Math.hypot(core.x - was.x, core.y - was.y, core.r - was.r) < 0.05
	) {
		run.now = ms
		raf = requestAnimationFrame(paint)
		return
	}
	if (resized) {
		canvas.width = Math.round(w * dpr)
		canvas.height = Math.round(h * dpr)
	}
	const c = canvas.getContext('2d')
	c.setTransform(dpr, 0, 0, dpr, 0, 0)
	c.clearRect(0, 0, w, h)
	// landed: the page's own dots come in under these, and then these go, so nothing is swapped in one frame
	if (run.landed && ms >= run.landed) root.classList.remove('lifted')
	c.globalAlpha = run.landed ? 1 - clamp((ms - run.landed - DOTS_IN) / DOTS_IN) : 1
	run.pieces.forEach((d) => piece(c, d, ms))
	c.fillStyle = '#000'
	c.beginPath()
	c.arc(core.x, core.y, Math.max(0, core.r), 0, 7)
	c.fill()
	run.now = ms
	run.drawn = { ...core, ms }
	if (ms >= run.ms) finish()
	else raf = requestAnimationFrame(paint)
}
// one shape that changes as it goes: the faster, the longer, thinner and lighter; at rest exactly a round dot
function shape(d, ms) {
	const p = d.at(ms),
		q = d.at(ms - 16.7),
		vx = p.x - q.x,
		vy = p.y - q.y,
		speed = Math.hypot(vx, vy)
	return {
		...p,
		speed,
		a: Math.atan2(vy, vx),
		long: Math.min(150, speed * 1.15, Math.hypot(p.x - d.home.x, p.y - d.home.y) / 2)
	}
}
function piece(c, d, ms) {
	const { x, y, k, speed, a, long } = shape(d, ms)
	if (k <= 0) return
	const size = mix(2.4, d.r, k),
		thick = Math.max(0.7, size / (1 + speed * 0.035)),
		light = 1 / (1 + speed * 0.045),
		// it takes on the tone of its place in the list as it lands: black where read, grey where not
		settle = d.tone ? clamp((k - 0.9) / 0.1) : 0,
		tone = BLACK.map((v, i) => Math.round(mix(v, d.tone?.[i] ?? 0, settle)))
	c.beginPath()
	if (long > 0.3) {
		const tail = c.createLinearGradient(
			x,
			y,
			x - Math.cos(a) * long * 2,
			y - Math.sin(a) * long * 2
		)
		tail.addColorStop(0, `rgba(${tone},${light})`)
		tail.addColorStop(1, `rgba(${tone},${light * (1 - clamp(speed / 4))})`)
		c.fillStyle = tail
		c.ellipse(x - Math.cos(a) * long, y - Math.sin(a) * long, long + thick, thick, a, 0, 7)
	} else {
		c.fillStyle = `rgb(${tone})`
		c.arc(x, y, size, 0, 7)
	}
	c.fill()
}
/**
 * When each of these boxes is clear of the move for good, in ms from its start: the last moment something is
 * drawn over it. A piece that has all but landed is in its own place, and over nothing.
 */
function clearFrom(boxes, { pieces, core, ms }) {
	const last = boxes.map(() => 0),
		over = (x, y, r, t) =>
			boxes.forEach((q, i) => {
				if (x > q.left - r && x < q.right + r && y > q.top - r && y < q.bottom + r) last[i] = t
			})
	const end = core(ms)
	for (let t = 0; t <= ms; t += 8) {
		const c = core(t)
		if (Math.hypot(c.x - end.x, c.y - end.y) > 2) over(c.x, c.y, c.r + 2, t)
		pieces.forEach((d) => {
			const p = shape(d, t)
			if (p.k <= 0 || Math.hypot(p.x - d.x, p.y - d.y) < 2) return
			for (let i = 0; i <= 8; i++) {
				const back = (p.long * i) / 4
				over(p.x - Math.cos(p.a) * back, p.y - Math.sin(p.a) * back, 4, t)
			}
		})
	}
	return last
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

/** The parts of the page that are on screen, in reading order: the contents line by line, the rest in blocks. */
function parts() {
	const all = []
	document.querySelectorAll('.rail > *, .main > *, .column > .foot').forEach((el) => {
		if (el.matches('.doc, #posts')) all.push(...el.children)
		else if (el.matches('.toc')) all.push(...el.querySelectorAll('.toc-head, li'))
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
	if (!page || plain()) return
	// a case study goes back into its own close-up, right where the telescope is
	const closeup = document.querySelector('.doc--case') && document.querySelector('.skyway-a')?.hash
	const before = run,
		waiting = root.classList.contains('passing')
	if (!waiting) hub = DOT
	if (!waiting && closeup && to?.pathname === '/' && to.hash === closeup) {
		const probe = document.createElement('i')
		probe.style.cssText = 'position:fixed;visibility:hidden;width:var(--safe)'
		document.body.append(probe)
		const l = lensAt(innerWidth, innerHeight, probe.offsetWidth)
		probe.remove()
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
			{ opacity: 0, transform: `scale(${SINK_TO})` }
		],
		{ duration: SINK_MS, easing: `cubic-bezier(${SINK})`, fill: 'forwards' }
	)
	const hold = before || waiting ? 0 : HOLD, // what is in the air already does not stop
		c = hold + MERGE.ms + Z0 * MERGE.sigma,
		hit = hits(from.length, c, MERGE.sigma),
		start = core ?? (from.length ? { x: b.x, y: b.y, r: 0 } : (star ?? { x: b.x, y: b.y, r: 0 }))
	// until they leave, the pieces keep their places in the shrinking page
	const sink = bezier(...SINK),
		shrunk = (ms) => (before ? 1 : mix(1, SINK_TO, sink(clamp(ms / SINK_MS))))
	const drawn = play({
		ms: from.length ? c + Z0 * MERGE.sigma : hold + OUT_MS,
		pieces: from.map((d, i) => ({
			...d,
			home: b,
			tone: null,
			at(ms) {
				const k = 1 - MERGE.ease(clamp((ms - hit[i] + MERGE.ms) / MERGE.ms)),
					far = k * shrunk(ms)
				return { x: mix(b.x, d.x, far), y: mix(b.y, d.y, far), k }
			}
		})),
		core(ms) {
			const k = CAMERA(clamp((ms - hold) / OUT_MS)),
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
	if (plain()) {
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
		c = Z0 * SPLIT.sigma,
		start = hits(n, c, SPLIT.sigma),
		up = n ? c : 0 // the rest of it leaves for the menu when most of the pieces are out
	const scrolled = scrollY,
		move = {
			ms: Math.max(up + IN_MS, n && start[n - 1] + SPLIT.ms),
			pieces: to.map((d, i) => ({
				...d,
				home: b,
				at(ms) {
					const k = SPLIT.ease(clamp((ms - start[i]) / SPLIT.ms)),
						y = d.flows ? d.y - scrollY + scrolled : d.y
					return { x: mix(b.x, d.x, k), y: mix(b.y, y, k), k }
				}
			})),
			core(ms, mark) {
				// the menu may still be growing to its new word: its star is looked up on the way
				const star = mark ?? ((ms > up && menuStar(b)) || { x: b.x, y: b.y, r: 0 }),
					k = CAMERA(clamp((ms - up) / IN_MS)),
					left = n ? mix(DOT.r, 4, bell((ms - c) / SPLIT.sigma)) : DOT.r
				return { x: mix(b.x, star.x, k), y: mix(b.y, star.y, k), r: mix(left, star.r, k) }
			}
		}
	// block by block, out of the circle: down from it below, up from it above. Each waits for its place to be clear
	const all = parts(),
		mark = menuStar(b) ?? { x: b.x, y: b.y, r: 0 }, // one look is enough to plan with
		clear = clearFrom(
			all.map((el) => {
				const { left, right, top, bottom } = el.getBoundingClientRect()
				return {
					left: left - b.left + (el.matches('.toc li') ? 20 : 0), // its dot lands beside the words
					right: right - b.left,
					top: top - b.top - SHIFT,
					bottom: bottom - b.top + SHIFT
				}
			}),
			{ ...move, core: (ms) => move.core(ms, mark) }
		)
	// the word over the contents comes with the first of its lines
	const first = all.findIndex((el) => el.matches('.toc li'))
	if (first > 0) clear[first - 1] = Math.max(clear[first - 1], clear[first] - 50)
	let next = 200,
		shown = 0 // when the contents are there: their dots are part of them, so they come in after that
	all.forEach((el, i) => {
		const line = !!el.closest('.toc'),
			delay = line ? Math.max(200, clear[i]) : (next = Math.max(next, clear[i]))
		if (line) shown = Math.max(shown, delay + RISE_MS)
		else next += 50
		const from = el.getBoundingClientRect().top > innerHeight * hub.y ? -SHIFT : SHIFT
		// Text stands on whole pixels, so the end of a slow landing is a last hop of one pixel. The move is over
		// while the words are still faint, and nothing shifts once they can be read.
		el.animate([{ transform: `translateY(${from}px)` }, { transform: 'none' }], {
			duration: MOVE_MS,
			delay,
			easing: RISE,
			fill: 'backwards'
		})
		el.animate([{ opacity: 0 }, { opacity: 1 }], {
			duration: RISE_MS,
			delay,
			easing: FADE,
			fill: 'backwards'
		})
	})
	root.classList.toggle('lifted', n > 0)
	const landed = Math.max(move.ms, shown),
		flown = to.some((d) => d.flows) ? Infinity : move.ms // dots in the text scroll with it, so they are redrawn
	play({ ...move, flown, landed, ms: landed + 2 * DOTS_IN }).then(() => {
		if (run || root.classList.contains('passing')) return // it was turned round
		root.classList.remove('opening', 'lifted')
		wipe()
	})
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
