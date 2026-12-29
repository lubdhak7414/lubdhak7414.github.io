/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck
// What the telescope shows: one drawn emblem for each project, saying what the thing does.
// All nine speak one language: a dot is a thing, a thin line joins things, a ring marks where you are. They share
// their weights, their dots and one curve of motion, come out of the one dot in the middle and go back into it.
// Everything is in units of the circle's radius, centred on it; the pointer pushes things aside and they spring back.
import { bezier, clamp } from '../ease.js'

const EASE = bezier(0.7, 0, 0.3, 1), // the camera's own curve
	SPREAD = bezier(0.45, 0, 0.1, 1),
	TAU = Math.PI * 2,
	INK = 'rgba(232,232,228,',
	// the family: dots small, middle and large (px in a circle of 290), lines strong, plain and faint
	S = 1.7,
	M = 3.2,
	L = 5.6,
	STRONG = 0.95,
	PLAIN = 0.7,
	FAINT = 0.26
const lerp = (a, b, t) => a + (b - a) * t
const seg = (t, a, b) => EASE(clamp((t - a) / (b - a)))
const near = (rate, dt) => 1 - Math.exp(-dt / rate) // the same follow at any frame rate
// always the same "random" number for the same n
const hash = (n) => {
	const v = Math.sin(n * 127.1 + 11.7) * 43758.5453
	return v - Math.floor(v)
}

// ---- the frame being drawn ----
let c, // the canvas
	X = 0,
	Y = 0,
	R = 1,
	K = 1,
	T = 0,
	dt = 0,
	calm = false,
	unit = 1, // how large a dot is here
	thin = 1, // and how thick a line
	joined = 1, // lines come after the things they join
	px = 0,
	py = 0, // where at() put the last point
	came = 1 // and how far out of the middle it is
const hand = { x: 0, y: 0, v: 0, on: false }

// ---- springs: one for each point of an emblem, solved exactly, so they feel the same at 60 and 144 Hz ----
const POINTS = 420,
	ox = new Float32Array(POINTS),
	oy = new Float32Array(POINTS),
	vx = new Float32Array(POINTS),
	vy = new Float32Array(POINTS)
let s00 = 1,
	s01 = 0,
	s10 = 0,
	s11 = 1
function tuneSprings(w, z) {
	const e = Math.exp(-z * w * dt),
		wd = w * Math.sqrt(1 - z * z),
		cs = Math.cos(wd * dt),
		sn = Math.sin(wd * dt) / wd
	s00 = e * (cs + z * w * sn)
	s01 = e * sn
	s10 = -e * w * w * sn
	s11 = e * (cs - z * w * sn)
}
function spring(i, tx, ty) {
	const x = ox[i] - tx,
		y = oy[i] - ty
	ox[i] = tx + s00 * x + s01 * vx[i]
	vx[i] = s10 * x + s11 * vx[i]
	oy[i] = ty + s00 * y + s01 * vy[i]
	vy[i] = s10 * y + s11 * vy[i]
}
// how far point i has come out of the middle; `d` (0..1) is its turn
const out = (d) => SPREAD(clamp((K - d * 0.45) / 0.55))
// a point of the drawing on screen: on its way out of the middle, and pushed aside by the pointer
function at(i, x, y, d, push = 0.055, reach = 0.27) {
	came = out(d)
	let tx = 0,
		ty = 0
	if (hand.v > 0.01) {
		const dx = x - hand.x,
			dy = y - hand.y,
			q = Math.hypot(dx, dy)
		if (q < reach && q > 0.0001) {
			const f = (push * hand.v * (1 - q / reach) * (1 + q / reach)) / q
			tx = dx * f
			ty = dy * f
		}
	}
	if (!calm) spring(i, tx, ty)
	const turn = (1 - came) * 0.7, // a slight turn on the way
		cs = Math.cos(turn) * came,
		sn = Math.sin(turn) * came
	px = X + R * (x * cs - y * sn + ox[i])
	py = Y + R * (x * sn + y * cs + oy[i])
}
const ink = (a) => {
	c.strokeStyle = c.fillStyle = INK + clamp(a).toFixed(3) + ')'
}
function dot(size, a) {
	if (came <= 0 || a <= 0.004 || size <= 0) return
	ink(a)
	c.beginPath()
	c.arc(px, py, size * unit, 0, TAU)
	c.fill()
}
function ring(r, a, w = 1) {
	if (came <= 0 || a <= 0.004 || r <= 0) return
	ink(a * came)
	c.lineWidth = w * thin
	c.beginPath()
	c.arc(px, py, r * R * came, 0, TAU)
	c.stroke()
}
const pen = (a, w = 1) => {
	ink(a * joined)
	c.lineWidth = w * thin
	c.beginPath()
}
const to = (first) => (first ? c.moveTo(px, py) : c.lineTo(px, py))

// ======================= Pacioli: every entry is posted twice =======================
// The T of a ledger is a balance. One dot splits into a debit and a credit, the beam dips under the first and is
// level again with the second. Five entries, the double rule under both columns, and each pair cancels out.
const ENTRIES = [1, 0.72, 1.25, 0.86, 1.1],
	STEP = 1.75,
	CLOSE = ENTRIES.length * STEP,
	BOOK = CLOSE + 4.2
const pacioli = {
	reset(s) {
		s.tilt = s.turn = 0
	},
	draw(s) {
		const now = calm ? CLOSE + 1.6 : (T + CLOSE - 0.2) % BOOK,
			top = -0.42,
			arm = 0.5,
			foot = 0.4,
			gap = 0.135
		// where the two halves of entry e are: along the beam (0..1), then down the thread (0..1)
		const run = (e, side) => seg(now, e * STEP + 0.35 + side * 0.42, e * STEP + 1.0 + side * 0.42),
			fall = (e, side) => {
				const q = clamp((now - e * STEP - 0.9 - side * 0.42) / 0.55)
				return q * q * (3 - 2 * q)
			},
			meet = (e) => seg(now, CLOSE + 1.9 + e * 0.1, CLOSE + 2.7 + e * 0.1),
			rise = (e) => seg(now, CLOSE + 2.7 + e * 0.1, CLOSE + 3.6 + e * 0.1)
		let load = 0
		for (let e = 0; e < 5; e++) load += ENTRIES[e] * (run(e, 1) - run(e, 0))
		if (!calm) {
			const pull = load * 0.17 + 0.2 * hand.v * clamp((hand.x + 1) / 2) - 0.1 * hand.v
			for (let i = 0, h = dt / 4; i < 4; i++) {
				s.turn += (64 * (pull - s.tilt) - 5.2 * s.turn) * h
				s.tilt += s.turn * h
			}
		}
		const cs = Math.cos(s.tilt),
			sn = Math.sin(s.tilt)
		// the stem of the T
		pen(PLAIN)
		at(0, 0, top, 0, 0)
		to(1)
		at(1, 0, foot + 0.2, 0.3, 0)
		to()
		at(2, -arm * cs, top - arm * sn, 0.1, 0)
		to(1)
		at(3, 0, top, 0, 0)
		to()
		at(4, arm * cs, top + arm * sn, 0.1, 0)
		to()
		c.stroke()
		// the ring it turns on: the lines end at it, and do not run through it
		at(0, 0, top, 0, 0)
		c.fillStyle = '#000'
		c.beginPath()
		c.arc(px, py, 0.032 * R * came, 0, TAU)
		c.fill()
		ring(0.032, PLAIN)
		for (let side = 0; side < 2; side++) {
			const dir = side ? 1 : -1,
				hx = dir * arm * cs,
				hy = top + dir * arm * sn,
				len = foot - top,
				n0 = 10 + side * 12
			// the thread: it hangs straight down from the beam, and bends round the pointer
			pen(FAINT + 0.12)
			for (let i = 0; i < 10; i++) {
				at(n0 + i, hx, hy + (len * i) / 9, 0.12 + i * 0.05, i ? 0.09 : 0)
				to(!i)
			}
			c.stroke()
			for (let e = 0; e < 5; e++) {
				const r = run(e, side),
					f = fall(e, side),
					g = meet(e)
				if (r <= 0 || g >= 1) continue
				const rest = len - 0.05 - e * gap, // down the thread from the beam
					y = f * rest,
					i = n0 + Math.min(9, Math.round((y / len) * 9))
				let bx = lerp(dir * arm * r * cs, hx, f),
					by = lerp(top + dir * arm * r * sn - 0.03, hy + y, f)
				bx = lerp(bx, 0, g)
				at(i, bx, by, 0.15 + e * 0.12)
				dot(L * ENTRIES[e], STRONG)
			}
			// the double rule under a column that is added up
			const rule =
				seg(now, CLOSE + 0.1 + side * 0.15, CLOSE + 0.8 + side * 0.15) *
				(1 - seg(now, CLOSE + 1.9, CLOSE + 2.5))
			if (rule > 0) {
				pen(STRONG)
				for (let k = 0; k < 2; k++) {
					const y = foot + 0.075 + k * 0.035
					at(50 + side * 4 + k * 2, dir * arm - 0.15 * rule, y, 0.4, 0.03)
					to(1)
					at(51 + side * 4 + k * 2, dir * arm + 0.15 * rule, y, 0.4, 0.03)
					to()
				}
				c.stroke()
			}
		}
		// each pair cancels out on the stem, and what is left is the next entry
		for (let e = 0; e < 5; e++) {
			const r = rise(e)
			if (meet(e) < 1 || (e && r >= 1)) continue // up there they are one
			at(60 + e, 0, lerp(foot - 0.05 - e * gap, top - 0.2, r), 0)
			dot(L * lerp(ENTRIES[e], 1, r), STRONG)
		}
		for (let e = 0; e < 5; e++) {
			const born = e ? seg(now, e * STEP - 0.1, e * STEP + 0.25) : 1,
				gone = clamp((now - e * STEP - 0.35) / 0.42)
			if (now < e * STEP - 0.1 || gone >= 1) continue
			const down = seg(now, e * STEP + 0.05, e * STEP + 0.4)
			at(66, 0, lerp(top - 0.2, top - 0.03, down), 0)
			dot(L * ENTRIES[e] * born * (1 - gone * 0.3), STRONG)
		}
	}
}

// ======================= Circular Alt+Tab: windows round one point =======================
// The strip every desktop has bends round until no window is further than the next. Tab, tab, tab, let go: the wheel
// closes behind the window you stopped at, and that one is open. Then it is held again, and the wheel comes back out
// from behind it. The pointer picks a slice, and the wheel stays open for it.
const SLICES = 8,
	TABS = [3, 2, 3], // steps of each go; together once round
	TAB = 0.5, // seconds for each
	OPENS = 1.05, // and for the wheel to close behind the window, or to come back
	GO = 5.2,
	GAP = 0.014, // half of the space between two slices
	WHEEL = 0.565, // where the windows stand round the middle
	spot = [0, 0]
// what is in each window: lines [x0, y0, x1, y1] in a box of -1..1
const PANES = [
	[
		[-0.7, -0.25, -0.5, -0.05],
		[-0.5, -0.05, -0.7, 0.15],
		[-0.3, 0.15, 0.2, 0.15],
		[-0.7, 0.55, 0.45, 0.55]
	],
	[
		[-0.3, -0.56, -0.3, 1],
		[-0.05, -0.1, 0.7, -0.1],
		[-0.05, 0.25, 0.5, 0.25],
		[-0.05, 0.6, 0.65, 0.6]
	],
	[
		[-1, 0.75, -0.35, 0],
		[-0.35, 0, 0.1, 0.5],
		[0.1, 0.5, 0.4, 0.15],
		[0.4, 0.15, 1, 0.75]
	],
	[
		[-0.6, 0.7, -0.6, 0.2],
		[-0.2, 0.7, -0.2, -0.2],
		[0.2, 0.7, 0.2, 0.05],
		[0.6, 0.7, 0.6, -0.3]
	],
	[
		[-0.7, -0.15, 0.7, -0.15],
		[-0.7, 0.2, 0.7, 0.2],
		[-0.7, 0.55, 0.1, 0.55]
	],
	[
		[-0.22, -0.2, -0.22, 0.6],
		[-0.22, -0.2, 0.4, 0.2],
		[0.4, 0.2, -0.22, 0.6]
	],
	[
		[0, -0.56, 0, 1],
		[-1, 0.2, 1, 0.2]
	],
	[
		[-0.7, 0.55, -0.3, 0.1],
		[-0.3, 0.1, 0.1, 0.3],
		[0.1, 0.3, 0.7, -0.25]
	]
]
const altTab = {
	reset(s) {
		s.at = 0 // the slice picked
		s.angle = 0
		s.since = -9
		s.fold = 0 // 0 the wheel, 1 only the window that was picked
		s.open = PANES.map(() => 0)
		s.lift = PANES.map((_, i) => (i ? 0 : 1))
	},
	draw(s) {
		const bend = calm ? 1 : seg(T, 1.15, 2.45),
			inner = 0.37,
			outer = 0.76
		// tab, tab, tab, then let go
		let pick = 0,
			held = true
		if (!calm) {
			const now = Math.max(0, T - 2.6) % (GO * TABS.length),
				go = Math.min(TABS.length - 1, Math.floor(now / GO)), // (rounding may say one too many)
				q = now - go * GO
			for (let i = 0; i < go; i++) pick += TABS[i]
			pick += Math.min(TABS[go], Math.floor(Math.max(0, q - TAB) / TAB) + (q > TAB ? 1 : 0))
			held = T < 2.7 || q < TAB * (TABS[go] + 1) || q > GO - OPENS
			pick %= SLICES
			const reach = Math.hypot(hand.x, hand.y)
			if (hand.on && reach > 0.16) {
				pick = Math.floor((Math.atan2(hand.x, -hand.y) / TAU + 1) * SLICES) % SLICES
				held = false
			} else if (hand.on) {
				pick = s.at
				held = false
			}
			if (pick !== s.at) {
				s.at = pick
				s.since = T
			}
			if (T - s.since < 0.3) held = true
		} else held = false
		let want = ((pick + 0.5) / SLICES) * TAU
		want += Math.round((s.angle - want) / TAU) * TAU
		s.angle = calm ? want : lerp(s.angle, want, near(0.075, dt))
		const step = dt / (hand.on ? 0.6 : OPENS) // the pointer is answered sooner
		s.fold = calm ? 0 : clamp(s.fold + (held || hand.on ? -step : step))
		for (let i = 0; i < SLICES; i++) {
			const go = i === pick
			s.lift[i] = calm ? +go : lerp(s.lift[i], go ? 1 : 0, near(0.09, dt))
			s.open[i] = calm ? +go : clamp(s.open[i] + (go && !held ? step : -step))
		}
		const closed = EASE(s.fold),
			f = 1 - closed // how large the wheel is
		// the slices: the boxes of the strip, bent with it
		if (f > 0.02)
			for (let i = 0; i < SLICES; i++) {
				const which = (i + SLICES / 2) % SLICES,
					mid = ((which + 0.5) / SLICES) * TAU - Math.PI / 2,
					up = s.lift[which] * 0.035 * bend * f
				pen(FAINT + (STRONG - FAINT) * s.lift[which])
				if (bend < 1) {
					const half = lerp(0.085, (outer - inner) / 2, bend)
					for (let k = 0; k < 18; k++) {
						// out along the far side, back along the near one
						const far = k < 9,
							v = far ? k / 8 : (17 - k) / 8
						altTab.strip((i + v) / SLICES - 0.5, far ? half : -half, bend, (0.5 - v) * 2 * GAP)
						at(
							60 + i,
							spot[0] + Math.cos(mid) * up,
							spot[1] + Math.sin(mid) * up,
							Math.abs(i - 3.5) / 5,
							0
						)
						to(!k)
					}
				} else {
					const half = TAU / SLICES / 2,
						e = out(0.2),
						cx = X + Math.cos(mid) * up * R * e,
						cy = Y + Math.sin(mid) * up * R * e,
						g0 = GAP / inner,
						g1 = GAP / outer
					c.arc(cx, cy, outer * f * R * e, mid - half + g1, mid + half - g1)
					c.arc(cx, cy, inner * f * R * e, mid + half - g0, mid - half + g0, true)
				}
				c.closePath()
				c.stroke()
			}
		// the dot that says where you are. An open window says it better, and would cross it on its way to the middle
		let mark = clamp((bend - 0.5) * 2)
		for (let i = 0; i < SLICES; i++) mark = Math.min(mark, clamp(1 - 4 * s.open[i]))
		if (mark > 0 && f > 0.02) {
			const e = out(0.1) * f
			came = 1
			px = X + Math.sin(s.angle) * 0.325 * R * e
			py = Y - Math.cos(s.angle) * 0.325 * R * e
			dot(M * mark, STRONG)
		}
		// the windows: the one that is open is drawn last, on top
		for (let pass = 0; pass < 2; pass++)
			for (let i = 0; i < SLICES; i++) {
				// slice 0 is just right of the top
				const which = (i + SLICES / 2) % SLICES,
					up = s.lift[which] * 0.035 * bend,
					o = EASE(s.open[which])
				if (+(s.open[which] > 0) !== pass || (!pass && f < 0.05)) continue
				altTab.strip((i + 0.5) / SLICES - 0.5, 0, bend, 0)
				const x = (spot[0] + Math.sin(((which + 0.5) / SLICES) * TAU) * up) * f,
					y = (spot[1] - Math.cos(((which + 0.5) / SLICES) * TAU) * up) * f
				if (o > 0.01 && f > 0.05) altTab.pane(which, x, y, f, FAINT * o, i, false)
				altTab.pane(
					which,
					x * (1 - o),
					y * (1 - o),
					lerp(
						(lerp(0.62, 0.86, bend) + 0.14 * s.lift[which] * bend) * f,
						lerp(1.95, 3.9, closed),
						o
					),
					lerp(PLAIN, STRONG, Math.max(o, s.lift[which] * bend)),
					i,
					true
				)
			}
	},
	// a point of the strip, bent as far as it is now: u along it (-0.5..0.5), `off` out of it
	strip(u, off, bend, gap) {
		const len = lerp(1.6, TAU * WHEEL, bend * bend)
		if (bend < 0.001) {
			spot[0] = u * len + gap
			spot[1] = -off
			return
		}
		const rho = len / (TAU * bend),
			phi = u * TAU * bend + gap / (rho + off)
		spot[0] = (rho + off) * Math.sin(phi)
		spot[1] = rho - (rho + off) * Math.cos(phi) - WHEEL * bend
	},
	pane(which, x, y, size, a, i, full) {
		at(1 + i, x, y, Math.abs(i - 3.5) / 5, full ? 0.03 : 0)
		if (came <= 0) return
		const w = 0.118 * size * R * came,
			h = 0.082 * size * R * came,
			bx = px,
			by = py
		if (full) {
			c.fillStyle = '#000'
			c.fillRect(bx - w, by - h, 2 * w, 2 * h)
		}
		ink(a)
		c.lineWidth = thin
		c.beginPath()
		c.roundRect(bx - w, by - h, 2 * w, 2 * h, Math.min(5, 0.12 * w))
		if (full) {
			c.moveTo(bx - w, by - h * 0.56)
			c.lineTo(bx + w, by - h * 0.56)
			const L0 = PANES[which]
			for (let k = 0; k < L0.length; k++) {
				const q = L0[k]
				c.moveTo(bx + q[0] * w, by + q[1] * h)
				c.lineTo(bx + q[2] * w, by + q[3] * h)
			}
		}
		c.stroke()
	}
}

// ======================= KDoit: a list, done one by one =======================
// The gaps between the words close, and the task is one struck line. It closes to a dot, the dot goes down to the
// done ones and opens there; the oldest of those closes too, and its dot goes up to be the next thing to do.
// The pointer picks what is done next.
const ROWS = 6,
	TASK = 4.6,
	MOVE = 1.5 // both are dots, and set off
const taskOf = (id) => {
	const words = []
	let x = 0
	for (let i = 0, n = 2 + Math.floor(hash(id * 3.1) * 3); i < n; i++) {
		const w = 0.09 + 0.17 * hash(id * 7.3 + i)
		words.push([x, x + w])
		x += w + 0.045
	}
	return { id, words, end: x - 0.045, urgent: hash(id * 5.9) > 0.68, slot: 0, from: 0 }
}
const kdoit = {
	reset(s) {
		s.rows = [5, 1, 3, 9, 4, 6].map((id, i) => ({ ...taskOf(id), slot: i, from: i }))
		s.next = 10
		s.t = 2.4
		s.goes = 0
		s.pick = 1
	},
	draw(s) {
		if (!calm) {
			s.t += dt
			const row = Math.round(hand.y / 0.19 + 2.5),
				asked = hand.on && row >= 0 && row < 4 && Math.abs(hand.x) < 0.7
			if (s.t > TASK || (asked && s.t > 3.4)) {
				s.t = asked ? 0 : s.t % TASK
				s.goes++
				s.pick = asked ? row : [1, 0, 2, 1, 3, 0][s.goes % 6]
				s.moved = false
				s.rows.forEach((r) => {
					r.from = r.slot
					r.fresh = r.went = false
				})
			}
			if (s.t > MOVE && s.moved === false) {
				// the ticked one goes to the head of the done ones; the last of those leaves; a new one comes in on top
				s.moved = true
				s.rows.forEach((r) => {
					r.from = r.slot
					if (r.slot < s.pick) r.slot++
					else if (r.slot === s.pick) {
						r.slot = 4
						r.went = true
					} else if (r.slot >= 4) r.slot++
				})
				s.rows = s.rows.filter((r) => r.slot < ROWS)
				s.rows.push({ ...taskOf(s.next++), slot: 0, from: 0, fresh: true })
			}
		}
		const moving = calm ? 1 : seg(s.t, 1.6, 2.2)
		s.rows.forEach((r) => {
			const now = s.moved === false && r.slot === s.pick, // the one being ticked
				last = s.moved === false && r.slot === ROWS - 1
			let grow = 1, // 0 is only the dot
				hoop = 1,
				y = lerp(r.from, r.slot, moving)
			if (now || last) {
				grow = 1 - seg(s.t, 1.0, MOVE)
				hoop = 1 - seg(s.t, 1.2, MOVE)
			} else if (r.went) {
				if (kdoit.trip(200, (s.t - MOVE) / 0.7, r.from, 4, 0.19)) return
				y = 4
				grow = seg(s.t, 2.2, 2.75)
				hoop = seg(s.t, 2.2, 2.5)
			} else if (r.fresh) {
				if (kdoit.trip(201, (s.t - MOVE) / 1.05, ROWS - 1, 0, 0.27)) return
				grow = seg(s.t, 2.55, 3.3)
				hoop = seg(s.t, 2.55, 2.85)
			}
			const ticked = now || r.slot >= 4,
				tick = now ? seg(s.t, 0, 0.35) : +ticked,
				strike = now ? seg(s.t, 0.15, 0.8) : +ticked
			kdoit.row(r, y, tick, strike, grow, hoop, 1 - 0.55 * clamp(ticked ? y - 3 : 0) * grow)
		})
	},
	// a dot on its way from one place in the list to another, round the outside; false when it is there
	trip(i, p, from, to, wide) {
		if (p >= 1) return false
		const y = lerp(from, to, seg(p, 0.1, 0.9))
		at(i, -0.5 - wide * seg(p, 0, 0.36) * (1 - seg(p, 0.64, 1)), (y - 2.5) * 0.19, 0.5, 0.02)
		dot(M * 1.15, STRONG)
		return true
	},
	row(r, slot, tick, strike, grow, hoop, a) {
		const y = (slot - 2.5) * 0.19,
			x = -0.5,
			i = (r.id % 24) * 8,
			d = clamp(slot / 6),
			near = clamp(grow * 5) // the words draw in all the way to the dot
		at(i, x, y, d, 0.02)
		ring(0.042 * hoop, a * STRONG)
		dot(M * 1.15 * Math.max(tick, 1 - grow), a * STRONG)
		if (grow <= 0) return
		if (r.urgent) {
			// what cannot wait carries a stripe
			pen(a * PLAIN, 1.6)
			at(i + 1, x - 0.105, y - 0.042 * grow, d, 0.02)
			to(1)
			at(i + 2, x - 0.105, y + 0.042 * grow, d, 0.02)
			to()
			c.stroke()
		}
		const x0 = x + 0.115 * near,
			end = grow * r.end
		pen(a * STRONG * (1 - 0.55 * strike), 2.2)
		r.words.forEach((w, k) => {
			if (w[0] >= end) return
			at(i + 3 + k, x0 + w[0], y, d)
			const lift = py
			to(1)
			px += (Math.min(w[1], end) - w[0]) * R * came
			py = lift
			to()
		})
		c.stroke()
		if (strike > 0) {
			pen(a * STRONG, 1)
			at(i, x, y, d, 0.02)
			px += 0.075 * near * R * came
			to(1)
			r.words.forEach((w, k) => {
				if (w[0] > strike * end) return
				at(i + 3 + k, x0 + w[0], y, d)
				to()
				px += (Math.min(w[1], strike * end) - w[0]) * R * came
				to()
			})
			c.stroke()
		}
	}
}

// ======================= Chiptune SFX Maestro: a coin, a jump, an explosion =======================
// The ground is the sound. The dot runs along it, takes a coin, jumps the block and bursts, and the line behind it
// becomes the 8-bit wave each of those makes: two notes, a rising sweep, noise dying away.
const CELLS = 78,
	EDGE = 0.79,
	GROUND = 0.17,
	RUN = 5.2, // seconds from the left end to the burst
	COIN_X = -0.56,
	JUMP_X = -0.08,
	BURST_X = 0.36,
	HOP = 0.46,
	GAME = 11.6
const cellX = (i) => lerp(-EDGE, EDGE, i / CELLS)
// the pitch of a jump goes up: every half wave is shorter than the last
const SWEEP = [4, 4, 3, 2, 2, 1, 1, 1].flatMap((n, i) =>
	Array(n).fill((i % 2 ? -1 : 1) * (0.6 + i * 0.05))
)
const WAVE = (() => {
	const w = new Float32Array(CELLS),
		level = (v) => Math.round(v * 8) / 8
	let n = 0
	for (let i = 0; i < CELLS; i++) {
		const x = cellX(i)
		if (x >= COIN_X && x < JUMP_X - 0.08) {
			const u = (x - COIN_X) / (JUMP_X - 0.08 - COIN_X),
				half = u < 0.25 ? 3 : 2
			w[i] = level(
				(Math.floor((i % (half * 2)) / half) ? 1 : -1) * (u < 0.25 ? 0.7 : 1.05 * (1.05 - u))
			)
		} else if (x >= JUMP_X && x < BURST_X - 0.08) {
			w[i] = SWEEP[n++] || 0
		} else if (x >= BURST_X) {
			const u = (x - BURST_X) / (EDGE - BURST_X)
			w[i] = level((i % 2 ? 1 : -1) * (0.3 + 1.1 * hash(i * 3.7)) * Math.pow(1 - u, 1.1) * 1.1)
		}
	}
	return w
})()
const BITS = Array.from({ length: 15 }, (_, i) => {
	// high enough to stay clear of the wave that grows under them
	const a = Math.PI * (1.3 + (0.48 * (i + 0.5)) / 15),
		r = 0.36 + 0.16 * hash(i + 40)
	return [Math.cos(a) * r, Math.sin(a) * r, 0.55 + 0.75 * hash(i + 80)]
})
const chiptune = {
	draw() {
		const now = calm ? RUN + 2 : (T + RUN + 1.2) % GAME,
			back = RUN + 3.6, // the pieces go home
			speed = (BURST_X + 0.76) / RUN,
			x = -0.76 + speed * now,
			jump = clamp((x - JUMP_X) / 0.3),
			hop = 4 * jump * (1 - jump) * HOP
		// the line, in steps
		const wipe = lerp(EDGE + 0.1, -EDGE - 0.1, seg(now, back, back + 1.5))
		pen(STRONG, 1.1)
		let last = 0
		for (let i = 0; i <= CELLS; i++) {
			const cx = cellX(i),
				t = Math.min(1, i / CELLS)
			let h = 0
			if (i < CELLS) {
				const age = (x - cx) / speed
				h =
					WAVE[i] * 0.25 * (age <= 0 || cx > wipe ? 0 : 1 - Math.exp(-age * 9) * Math.cos(age * 22))
				// the block to jump over, still ahead of the dot
				if (cx > JUMP_X + 0.115 && cx < JUMP_X + 0.185)
					h += 0.075 * (1 - clamp(age * 4 + 1) + (cx > wipe ? 1 : 0))
				if (hand.v > 0.01) {
					// pointed at, the line plays louder
					const q = Math.abs(cx - hand.x) / 0.24
					if (q < 1) {
						const f = hand.v * (1 - q * q)
						h = h * (1 + 0.7 * f) + (Math.abs(h) < 0.02 ? (i % 4 < 2 ? 0.055 : -0.055) * f : 0)
					}
				}
				h = Math.round(h * 50) / 50
			}
			const e = out(Math.abs(t - 0.5) * 1.3)
			px = X + R * cx * e
			if (!i) c.moveTo(px, Y + R * GROUND * e)
			c.lineTo(px, Y + R * (GROUND - last) * e)
			c.lineTo(px, Y + R * (GROUND - h) * e)
			last = h
		}
		c.stroke()
		// the coin: a ring that turns, and pops up when it is taken
		const got = clamp((now - (COIN_X + 0.76) / speed) / 0.7),
			lift = 1 - Math.pow(1 - got, 3),
			put = seg(now, back + 1.0, back + 1.9), // it is put back for the next run
			coinY = lerp(GROUND - 0.085, -0.29, lift * (1 - put)),
			// two whole turns up and two down, so it stands the same way when the next run begins
			spin = Math.cos(calm ? 0.6 : T * 1.7 + 2 * TAU * lift * (1 - put))
		at(1, COIN_X + 0.16 * lift * (1 - put), coinY + (calm ? 0 : 0.008 * Math.sin(T * 2)), 0.2)
		if (came > 0) {
			ink(STRONG * came)
			c.lineWidth = thin
			c.beginPath()
			c.ellipse(
				px,
				py,
				Math.max(0.6, Math.abs(spin) * 0.066 * R * came),
				0.066 * R * came,
				0,
				0,
				TAU
			)
			c.stroke()
			c.beginPath()
			c.moveTo(px, py - 0.024 * R * came)
			c.lineTo(px, py + 0.024 * R * came)
			c.stroke()
		}
		// where it jumped
		for (let i = 0; i <= 8; i++) {
			const u = i / 8,
				gone = clamp((x - JUMP_X - u * 0.3) / 0.06) * (1 - seg(now, back + 0.4, back + 1))
			if (gone <= 0) continue
			at(4 + i, JUMP_X + u * 0.3, GROUND - 0.045 - 4 * u * (1 - u) * HOP, 0.3 + u * 0.2)
			dot(S, gone * 0.6)
		}
		// the dot, until it bursts; then its pieces, until they are the dot again
		if (now < RUN) {
			at(0, x, GROUND - 0.035 - hop, 0)
			dot(L, STRONG)
		} else {
			const boom = 1 - Math.exp(-(now - RUN) * 5.5)
			BITS.forEach((b, i) => {
				const home = seg(now, back + i * 0.03, back + 1.7 + i * 0.03),
					fall = 0.02 * Math.min(3, now - RUN),
					bx = lerp(BURST_X + 0.05 + b[0] * boom, -0.76, home),
					by = lerp(GROUND - 0.05 + b[1] * boom + fall, GROUND - 0.035, home)
				at(20 + i, bx, by - Math.sin(Math.PI * home) * 0.1 * b[2], 0.25 + i * 0.02)
				// the first one home takes the others in, and is the dot again
				if (!i) dot(lerp(M * b[2], L, seg(now, back + 1.4, back + 2.2)), STRONG)
				else if (home < 1) dot(M * b[2], STRONG)
			})
		}
	}
}

// ======================= Three tiny generators: one small model, three kinds of text =======================
// One grid of 24 by 12 characters, as large as the maps it makes. One token after the other turns it into a map, a
// cat and assembly; from the token being written, six thin lines go back to what it is looking at, one for each head.
const COLS = 24,
	LINES = 12
const PAGES = [
	[
		'#########      ########',
		'#.......#      #......#',
		'#.......+......+......#',
		'#....@..#      #..~~..#',
		'#.......#      #.~~~~.#',
		'####+####      #..~~..#',
		'    .          ####+###',
		'    .              .',
		'  ##+##########    .',
		'  #.....~~~...+.....',
		'  #....~~~....#',
		'  #############'
	],
	[
		'',
		'      /\\        /\\',
		'     /  \\______/  \\',
		'    /              \\',
		'   |   ___    ___   |',
		'   |    o      o    |',
		'  =|       \\/       |=',
		'  =|      ____      |=',
		'    \\              /',
		'     \\____________/',
		'',
		''
	],
	[
		'START:',
		'    MOV  AX, DOOR',
		'    CMP  AX, OPEN',
		'    JE   INSIDE',
		'    JMP  START',
		'',
		'INSIDE:',
		'    MOV  BX, BOWL',
		'    CMP  BX, 0',
		'    JE   START',
		'    HLT',
		''
	]
].map((p) => p.map((l) => l.padEnd(COLS)).join(''))
// the letters, as thin as everything else: pen strokes on a grid of 0..4 by 0..6, x then y
const FONT = {
	'#': '11 15|31 35|02 42|04 44',
	'.': '25 25',
	'+': '21 25|03 43',
	'~': '03 12 23 34 43',
	'@': '34 24 23 33 34 43 41 30 10 01 05 16 36',
	'/': '40 06',
	'\\': '00 46',
	_: '06 46',
	'|': '20 26',
	'=': '02 42|04 44',
	'(': '30 11 15 36',
	o: '12 32 43 44 35 15 04 03 12',
	',': '25 16',
	':': '22 22|25 25',
	0: '10 30 41 45 36 16 05 01 10|31 15',
	A: '06 20 46|14 34',
	B: '00 06 36 45 44 33 03|33 42 41 30 00',
	C: '41 30 10 01 05 16 36 45',
	D: '00 06 26 44 42 20 00',
	E: '40 00 06 46|03 33',
	H: '00 06|40 46|03 43',
	I: '10 30|20 26|16 36',
	J: '40 45 36 16 05',
	L: '00 06 46',
	M: '06 00 23 40 46',
	N: '06 00 46 40',
	O: '10 30 41 45 36 16 05 01 10',
	P: '06 00 30 41 42 33 03',
	R: '06 00 30 41 42 33 03|23 46',
	S: '41 30 10 01 02 13 33 44 45 36 16 05',
	T: '00 40|20 26',
	V: '00 26 40',
	W: '00 16 23 36 40',
	X: '00 46|40 06'
}
const GLYPHS = Object.fromEntries(
	Object.entries(FONT).map(([k, v]) => [
		k,
		v.split('|').map((l) => l.split(' ').map((p) => [p[0] / 4 - 0.5, p[1] / 6 - 0.5]))
	])
)
const CW = 0.056,
	CH = 0.088,
	WRITE = 8.6,
	READ = 2.2,
	PAGE = WRITE + READ
const spotX = (i) => ((i % COLS) - (COLS - 1) / 2) * CW,
	spotY = (i) => (Math.floor(i / COLS) - (LINES - 1) / 2) * CH
const generators = {
	reset(s) {
		s.x = s.y = 0
		s.heads = Array.from({ length: 6 }, () => ({ x: 0, y: 0 }))
	},
	draw(s) {
		const all = COLS * LINES,
			time = calm ? PAGE * 1.7 : T + WRITE + 0.4,
			page = Math.floor(time / PAGE) % 3,
			q = time % PAGE,
			writing = q < WRITE,
			token = writing ? Math.floor((q / WRITE) * all) : all,
			fresh = PAGES[page],
			old = PAGES[(page + 2) % 3],
			blink = !calm && T % 4.2 > 4.05
		c.lineCap = c.lineJoin = 'round'
		pen(STRONG)
		c.globalAlpha = 1
		for (let i = 0; i < all; i++) {
			let g = i < token ? fresh[i] : old[i]
			if (g === ' ') continue
			if (g === 'o' && blink) g = '_'
			const far = Math.hypot(spotX(i), spotY(i)) / 0.86
			at(i, spotX(i), spotY(i), far * 0.8, 0.045, 0.24)
			if (came <= 0) continue
			let gw = 0.036 * R * came,
				gh = 0.056 * R * came,
				bx = px,
				by = py
			if (g === '_' || g === '/' || g === '\\' || g === '|') {
				gw = CW * R * came // the strokes of a drawing touch
				gh = CH * R * came
			}
			if (g === 'o' && hand.v > 0.01) {
				// the cat looks at you
				const dx = hand.x - spotX(i),
					dy = hand.y - spotY(i),
					d = Math.hypot(dx, dy) || 1
				bx += (dx / d) * 0.016 * R * hand.v
				by += (dy / d) * 0.012 * R * hand.v
			}
			const lines = GLYPHS[g]
			for (let l = 0; l < lines.length; l++)
				for (let k = 0, n = lines[l].length; k < n; k++) {
					const p = lines[l][k]
					if (k) c.lineTo(bx + p[0] * gw + 0.01, by + p[1] * gh)
					else c.moveTo(bx + p[0] * gw, by + p[1] * gh)
				}
		}
		c.stroke()
		c.lineCap = c.lineJoin = 'butt'
		c.lineJoin = 'miter'
		// the token being written, and its six heads
		const show = calm ? 1 : clamp(q / 0.3) * (1 - clamp((q - WRITE) / 0.35)),
			tx = spotX(Math.min(token, all - 1)),
			ty = spotY(Math.min(token, all - 1))
		s.x = calm ? tx : lerp(s.x, tx, near(0.05, dt))
		s.y = calm ? ty : lerp(s.y, ty, near(0.05, dt))
		if (show <= 0) return
		const sx = X + s.x * R * out(0),
			sy = Y + s.y * R * out(0)
		pen(0.42 * show, 0.8)
		s.heads.forEach((h, j) => {
			// each looks at something already there, and looks elsewhere in its own time
			const beat = Math.floor(time * 1.25 + j / 6),
				seen = Math.max(1, token)
			let k = Math.floor(hash(beat * 6 + j) * seen)
			for (let n = 0; n < 40 && fresh[k] === ' '; n++) k = (k + 7) % seen
			h.x = calm ? spotX(k) : lerp(h.x, spotX(k), near(0.12, dt))
			h.y = calm ? spotY(k) : lerp(h.y, spotY(k), near(0.12, dt))
			c.moveTo(sx, sy)
			c.lineTo(X + h.x * R * out(0), Y + h.y * R * out(0))
		})
		c.stroke()
		came = 1
		px = sx
		py = sy
		dot(L * show, STRONG)
	}
}

// ======================= BIZ BEE: six departments round one hive =======================
// The bee goes from cell to cell with a loop in each, and what it visits fills up. It comes to the pointer.
const HEX = 0.27,
	ROUND = 16
const cells = Array.from({ length: 7 }, (_, i) => {
	const a = ((i - 1) / 6) * TAU - Math.PI / 3
	return i ? [Math.cos(a) * HEX * 1.75, Math.sin(a) * HEX * 1.75] : [0, 0]
})
const TRAIL = 40,
	beeAt = (t, o) => {
		const a = (t / ROUND) * TAU - Math.PI / 3
		o.x = 0.43 * Math.cos(a) + 0.125 * Math.cos(-5 * a)
		o.y = 0.43 * Math.sin(a) + 0.125 * Math.sin(-5 * a)
	}
const bizbee = {
	reset(s) {
		s.trail = Array.from({ length: TRAIL }, (_, i) => {
			const o = { x: 0, y: 0 }
			beeAt(-i * 0.075 + 1.2, o)
			return o
		})
		s.bee = { x: s.trail[0].x, y: s.trail[0].y }
		s.goal = { x: 0, y: 0 }
		s.clock = 0
		s.dir = 0
		s.lift = cells.map(() => 0)
		s.fill = cells.map((_, i) => (i ? clamp(1 - ((7 - i) % 6) / 6) : 0))
	},
	draw(s) {
		if (!calm) {
			beeAt(T + 1.2, s.goal)
			if (hand.v > 0.01) {
				s.goal.x = lerp(s.goal.x, hand.x * 0.94 + 0.075 * Math.cos(T * 3.1), hand.v)
				s.goal.y = lerp(s.goal.y, hand.y * 0.94 + 0.075 * Math.sin(T * 3.1), hand.v)
			}
			const f = near(0.09 + 0.16 * hand.v, dt),
				mx = (s.goal.x - s.bee.x) * f,
				my = (s.goal.y - s.bee.y) * f
			s.bee.x += mx
			s.bee.y += my
			if (Math.hypot(mx, my) > 0.0001) {
				const want = Math.atan2(my, mx)
				s.dir += Math.atan2(Math.sin(want - s.dir), Math.cos(want - s.dir)) * near(0.08, dt)
			}
			s.clock += dt
			while (s.clock > 0.075) {
				s.clock -= 0.075
				const o = s.trail.pop()
				o.x = s.bee.x
				o.y = s.bee.y
				s.trail.unshift(o)
			}
		} else s.dir = Math.atan2(s.trail[0].y - s.trail[1].y, s.trail[0].x - s.trail[1].x)
		cells.forEach((q, i) => {
			const inside = Math.hypot(s.bee.x - q[0], s.bee.y - q[1]) < HEX * 0.72
			if (!calm) {
				s.fill[i] = inside ? Math.min(1, s.fill[i] + dt / 1.1) : Math.max(0, s.fill[i] - dt / 13)
				s.lift[i] = lerp(s.lift[i], inside ? 1 : 0, near(0.16, dt))
			}
			// the wall, then one line inside the other as it fills
			const d = i ? 0.1 + i * 0.09 : 0
			at(i, q[0], q[1], d, 0.02)
			for (let k = 0; k < 4; k++) {
				const f = k ? clamp(s.fill[i] * 3 - (k - 1)) : 1
				if (f <= 0 || came <= 0) continue
				const r = (HEX * 0.95 * (1 + 0.035 * s.lift[i]) - k * 0.042) * R * came
				ink((k ? 0.5 * f : lerp(PLAIN, STRONG, s.lift[i])) * (k ? joined : 1))
				c.lineWidth = thin
				bizbee.hex(px, py, r * (k ? 1 - 0.05 * (1 - f) : 1), 0.16)
			}
		})
		// where it has been
		for (let i = 1; i < TRAIL; i++) {
			const p = s.trail[i]
			at(20 + i, p.x, p.y, 0.3, 0)
			dot(S * 0.85, 0.85 * (1 - i / TRAIL))
		}
		at(8, s.bee.x, s.bee.y, 0, 0)
		if (came <= 0) return
		const beat = calm ? 0.2 : 0.22 * Math.sin(T * 34),
			w = 0.042 * R * came,
			bx = px,
			by = py
		c.fillStyle = '#000'
		c.lineWidth = thin
		c.strokeStyle = INK + STRONG * came + ')'
		for (let side = -1; side < 2; side += 2) {
			const a = s.dir + Math.PI + side * (1.05 + beat)
			c.beginPath()
			c.ellipse(bx + Math.cos(a) * w * 1.25, by + Math.sin(a) * w * 1.25, w, w * 0.52, a, 0, TAU)
			c.fill()
			c.stroke()
		}
		dot(L, 1)
	},
	hex(x, y, r, round) {
		c.beginPath()
		for (let k = 0; k < 6; k++) {
			const a = (k / 6) * TAU + Math.PI / 6,
				b = a + TAU / 6,
				p = a - TAU / 6,
				ax = Math.cos(a) * r,
				ay = Math.sin(a) * r
			c.lineTo(x + lerp(ax, Math.cos(p) * r, round), y + lerp(ay, Math.sin(p) * r, round))
			c.quadraticCurveTo(
				x + ax,
				y + ay,
				x + lerp(ax, Math.cos(b) * r, round),
				y + lerp(ay, Math.sin(b) * r, round)
			)
		}
		c.closePath()
		c.stroke()
	}
}

// ======================= Green Bangla Foundation: its own sign, alive =======================
// A sun over ploughed fields between two sprays of leaves. The sun goes over, the leaves open to it and fold for the
// night. The pointer is the time of day.
const DAY = 15,
	LEAVES = 8
const green = {
	reset(s) {
		s.hour = 0.3
	},
	draw(s) {
		let hour = calm ? 0.42 : (0.3 + T / DAY) % 1.12 // past 1 it is night
		if (!calm && hand.v > 0.01) {
			const asked = clamp((hand.x + 0.62) / 1.24)
			hour = lerp(hour, asked, hand.v)
		}
		s.hour = hour
		const high = Math.sin(Math.PI * clamp(hour)),
			light = seg(high, 0.05, 0.6),
			e = out(0),
			rim = 0.575 * R * e
		if (e > 0) {
			c.save()
			c.beginPath()
			c.arc(X, Y, rim, 0, TAU)
			c.clip()
			// a few stars at night
			for (let i = 0; i < 9; i++) {
				const a = Math.PI * (1.12 + 0.76 * hash(i * 2.3)),
					r = 0.24 + 0.28 * hash(i * 9.1)
				came = 1
				px = X + Math.cos(a) * r * R * e
				py = Y + Math.sin(a) * r * R * e
				dot(S * (0.6 + 0.5 * hash(i)) * (1 - seg(high, 0.05, 0.3)), 0.8 * joined)
			}
			// the sun: it comes up from behind the fields and is all the way behind them at night
			const sa = Math.PI * (0.92 + 1.16 * clamp(hour)),
				sx = X + Math.cos(sa) * 0.36 * R * e,
				sy = Y + (0.12 + Math.sin(sa) * 0.42) * R * e,
				sr = lerp(0.03, 0.088, e) * R // the one dot is the sun
			ink(STRONG)
			c.beginPath()
			c.arc(sx, sy, sr, 0, TAU)
			c.fill()
			pen(PLAIN, 0.8)
			for (let i = 0; i < 28; i++) {
				const a = (i / 28) * TAU,
					l = (i % 2 ? 0.034 : 0.056) * (calm ? 1 : 1 + 0.16 * Math.sin(T * 1.3 + i * 2.4)) * R * e
				c.moveTo(sx + Math.cos(a) * (sr + 0.018 * R), sy + Math.sin(a) * (sr + 0.018 * R))
				c.lineTo(sx + Math.cos(a) * (sr + 0.018 * R + l), sy + Math.sin(a) * (sr + 0.018 * R + l))
			}
			c.stroke()
			// the fields, one behind the other
			const p = (x, y) => [X + x * R * e, Y + y * R * e],
				hill = (x0, y0, cx0, cy0, x1, y1) => {
					c.fillStyle = '#000'
					c.beginPath()
					c.moveTo(...p(x0, y0))
					c.quadraticCurveTo(...p(cx0, cy0), ...p(x1, y1))
					c.lineTo(...p(x1, 0.7))
					c.lineTo(...p(x0, 0.7))
					c.closePath()
					c.fill()
					pen(STRONG)
					c.moveTo(...p(x0, y0))
					c.quadraticCurveTo(...p(cx0, cy0), ...p(x1, y1))
					c.stroke()
				}
			hill(-0.7, 0.1, -0.1, -0.06, 0.7, 0.16)
			hill(-0.2, 0.19, 0.25, 0.02, 0.7, 0.03)
			pen(FAINT + 0.14)
			for (let i = 0; i < 4; i++) {
				c.moveTo(...p(0.64, 0.08 + i * 0.055))
				c.quadraticCurveTo(...p(0.3, 0.08 + i * 0.05), ...p(0.02 + i * 0.06, 0.24 + i * 0.05))
			}
			c.stroke()
			hill(-0.7, 0.2, -0.2, 0.08, 0.7, 0.42)
			pen(FAINT + 0.14)
			for (let i = 0; i < 7; i++) {
				const u = i / 6
				c.moveTo(...p(-0.56 + 0.62 * u, 0.175 + 0.075 * u * u))
				c.quadraticCurveTo(...p(-0.42 + 0.72 * u, 0.36), ...p(-0.62 + 1.15 * u, 0.62))
			}
			c.stroke()
			c.restore()
			pen(FAINT)
			c.arc(X, Y, rim, 0, TAU)
			c.stroke()
		}
		// the two sprays
		for (let side = -1; side < 2; side += 2) {
			const n0 = side < 0 ? 0 : 40
			pen(PLAIN)
			for (let i = 0; i <= 16; i++) {
				const a = Math.PI / 2 - side * (0.1 + (i / 16) * 2.05)
				at(n0 + i, Math.cos(a) * 0.715, Math.sin(a) * 0.715, (i / 16) * 0.8, 0.03)
				to(!i)
			}
			c.stroke()
			pen(STRONG)
			for (let i = 0; i < LEAVES * 2 + 1; i++) {
				const tip = i === LEAVES * 2,
					u = tip ? 1 : (Math.floor(i / 2) + 0.75) / (LEAVES + 0.4),
					a = Math.PI / 2 - side * (0.1 + u * 2.05),
					j = n0 + Math.round(u * 16),
					grown = seg(K, 0.35 + u * 0.35, 0.7 + u * 0.3),
					dirOut = i % 2 ? 1 : -1,
					stem = a - side * (Math.PI / 2), // the way the spray grows
					breeze = calm ? 0 : 0.045 * Math.sin(T * 1.1 + u * 5 + side),
					openBy = tip ? 0 : lerp(0.2, 0.62, light)
				if (grown <= 0) continue
				at(j, Math.cos(a) * 0.715, Math.sin(a) * 0.715, u * 0.8, 0.03)
				// a leaf bends away from the pointer
				let bend = 0
				if (hand.v > 0.01) {
					const lx = Math.cos(a) * 0.715 - hand.x,
						ly = Math.sin(a) * 0.715 - hand.y,
						q = Math.hypot(lx, ly)
					if (q < 0.34) bend = Math.sin(Math.atan2(ly, lx) - stem) * 0.75 * (1 - q / 0.34) * hand.v
				}
				const li = 100 + n0 + i
				if (!calm) spring(li, bend, 0)
				const d = stem - side * dirOut * openBy + breeze + ox[li],
					len = (tip ? 0.12 : 0.145 - 0.045 * u) * grown * R * came,
					wide = len * lerp(0.2, 0.29, light),
					ca = Math.cos(d),
					sa = Math.sin(d),
					mx = px + ca * len * 0.45,
					my = py + sa * len * 0.45
				c.moveTo(px, py)
				c.quadraticCurveTo(mx - sa * wide, my + ca * wide, px + ca * len, py + sa * len)
				c.quadraticCurveTo(mx + sa * wide, my - ca * wide, px, py)
			}
			c.stroke()
		}
	}
}

// ======================= NI Driving Test Routes: out from the test centre and back =======================
// On the left, clockwise round the roundabout, slowing for the bends and giving way. The route is drawn as it is
// driven. The driver stops for the pointer.
const curve = (p, n) => {
	const o = []
	for (let i = 0; i <= n; i++) {
		const t = i / n,
			u = 1 - t
		o.push([
			u * u * u * p[0] + 3 * u * u * t * p[2] + 3 * u * t * t * p[4] + t * t * t * p[6],
			u * u * u * p[1] + 3 * u * u * t * p[3] + 3 * u * t * t * p[5] + t * t * t * p[7]
		])
	}
	return o
}
const chain = (...parts) => parts.reduce((a, b) => a.concat(a.length ? b.slice(1) : b), [])
const CENTRE = [-0.655, 0.21],
	toCentre = (p) => Math.hypot(p[0] - CENTRE[0], p[1] - CENTRE[1])
const HUB = [0.25, -0.27],
	HUB_R = 0.155,
	LANE = 0.03,
	ROAD = 0.125
const roadUp = chain(
		curve([-0.47, 0.42, -0.5, 0.25, -0.54, 0.05, -0.5, -0.1], 12),
		curve([-0.5, -0.1, -0.46, -0.25, -0.34, -0.29, HUB[0] - HUB_R, HUB[1]], 14)
	),
	roadDown = chain(
		curve([HUB[0], HUB[1] + HUB_R, 0.25, 0, 0.36, 0.12, 0.33, 0.27], 11),
		curve([0.33, 0.27, 0.3, 0.44, 0.1, 0.5, -0.1, 0.45], 12),
		curve([-0.1, 0.45, -0.24, 0.415, -0.34, 0.4, -0.47, 0.42], 8)
	),
	hub = Array.from({ length: 33 }, (_, i) => [
		HUB[0] + Math.cos((i / 32) * TAU) * HUB_R,
		HUB[1] + Math.sin((i / 32) * TAU) * HUB_R
	]),
	ROADS = [
		roadUp,
		roadDown,
		hub,
		curve([-0.47, 0.42, -0.45, 0.52, -0.42, 0.62, -0.38, 0.75], 6),
		curve([HUB[0], HUB[1] - HUB_R, 0.25, -0.5, 0.2, -0.65, 0.22, -0.81], 6),
		curve([HUB[0] + HUB_R, HUB[1], 0.52, -0.27, 0.65, -0.2, 0.82, -0.2], 6),
		curve([0.335, 0.2, 0.48, 0.24, 0.62, 0.3, 0.79, 0.29], 7),
		curve([-0.515, 0.02, -0.6, 0.03, -0.7, 0, -0.84, 0.02], 6)
	]
const ROUTE = (() => {
	const left = (p) =>
		p.map((q, i) => {
			const a = p[Math.max(0, i - 1)],
				b = p[Math.min(p.length - 1, i + 1)],
				d = Math.hypot(b[0] - a[0], b[1] - a[1])
			return [q[0] + ((b[1] - a[1]) / d) * LANE, q[1] - ((b[0] - a[0]) / d) * LANE]
		})
	const onHub = (a) => [
			HUB[0] + Math.cos(a) * (HUB_R + 0.008),
			HUB[1] + Math.sin(a) * (HUB_R + 0.008)
		],
		swing = (a, ad, b, bd, k) =>
			curve(
				[...a, a[0] + ad[0] * k, a[1] + ad[1] * k, b[0] - bd[0] * k, b[1] - bd[1] * k, ...b],
				10
			)
	const up = left(roadUp).slice(2, -4),
		down = left(roadDown).slice(3, -3),
		dir = (p, q) => {
			const d = Math.hypot(q[0] - p[0], q[1] - p[1])
			return [(q[0] - p[0]) / d, (q[1] - p[1]) / d]
		},
		on = Math.PI + 0.62,
		off = Math.PI * 2.5 - 0.66,
		tangent = (a) => [-Math.sin(a), Math.cos(a)]
	const round = Array.from({ length: 24 }, (_, i) => onHub(lerp(on, off, i / 23)))
	const all = chain(
		up,
		swing(up.at(-1), dir(up.at(-2), up.at(-1)), onHub(on), tangent(on), 0.05),
		round,
		swing(onHub(off), tangent(off), down[0], dir(down[0], down[1]), 0.05),
		down,
		swing(down.at(-1), dir(down.at(-2), down.at(-1)), up[0], dir(up[0], up[1]), 0.07)
	)
	// even steps, so speed is speed
	const n = 260,
		sum = [0]
	for (let i = 1; i < all.length; i++)
		sum.push(sum[i - 1] + Math.hypot(all[i][0] - all[i - 1][0], all[i][1] - all[i - 1][1]))
	const len = sum.at(-1),
		p = []
	for (let i = 0, k = 1; i < n; i++) {
		const d = (i / n) * len
		while (sum[k] < d) k++
		const f = (d - sum[k - 1]) / (sum[k] - sum[k - 1])
		p.push([lerp(all[k - 1][0], all[k][0], f), lerp(all[k - 1][1], all[k][1], f)])
	}
	// where the test centre stands, beside the road up
	let START = 0
	for (let i = 1; i < n; i++) if (toCentre(p[i]) < toCentre(p[START])) START = i
	const pts = p.slice(START).concat(p.slice(0, START)),
		g = (i) => pts[((i % n) + n) % n],
		turn = pts.map((_, i) => {
			const a = dir(g(i - 5), g(i)),
				b = dir(g(i), g(i + 5))
			return Math.asin(Math.max(-1, Math.min(1, a[0] * b[1] - a[1] * b[0])))
		}),
		wide = (i, m, w) => {
			let v = 0
			for (let k = -w; k <= w; k++) v = Math.max(v, Math.abs(m[(((i + k) % n) + n) % n]))
			return v
		},
		pace = pts.map((_, i) => 1 - 0.58 * clamp(wide(i, turn, 7) / 0.5))
	// where it gives way: just before the roundabout
	let give = 0
	while (Math.hypot(pts[give][0] - HUB[0], pts[give][1] - HUB[1]) > HUB_R + 0.12) give++
	return { pts, turn, pace, n, len, give }
})()
const driving = {
	reset(s) {
		s.s = ROUTE.n * 0.7
		s.v = 0
		s.tail = 0
		s.wait = 0
		s.gave = true
		s.x = s.y = 0
		s.pts = ROADS.map((r) => r.map(() => [0, 0]))
	},
	draw(s) {
		const { pts, turn, pace, n, len, give } = ROUTE
		if (!calm && K > 0.98) {
			const i = Math.floor(s.s) % n
			let go = pace[i]
			if (s.wait > 0) {
				s.wait -= dt
				go = 0
			}
			if (!s.gave && s.s > give - 14) go *= clamp((give - s.s) / 14 + 0.06)
			if (!s.gave && s.s > give - 1.2) {
				s.gave = true
				s.wait = 0.55
			}
			go *= clamp((n - s.s) / 16 + 0.06) // and it draws up at the test centre
			if (hand.v > 0.3) {
				// someone is on the road
				for (let k = 2; k < 26; k += 2) {
					const q = pts[(i + k) % n]
					if (Math.hypot(q[0] - hand.x, q[1] - hand.y) < 0.085) {
						go = Math.min(go, clamp((k - 9) / 16))
						break
					}
				}
			}
			s.v = lerp(s.v, go, near(go < s.v ? 0.12 : 0.3, dt))
			if (s.home > 0) {
				// back at the test centre: the line is taken in, and it sets off again
				s.home -= dt
				s.tail = n * EASE(clamp(1 - (s.home - 0.3) / 2.2))
				if (s.home <= 0) {
					s.s = s.tail = s.v = 0
					s.gave = false
				}
			} else {
				s.s += (s.v * 0.36 * dt * n) / len
				if (s.s >= n - 0.05) {
					s.s = n - 0.01
					s.home = 3.3
					s.v = 0
				}
			}
		}
		if (calm) s.s = n * 0.72
		// the roads: one wide line, hollowed out, so every junction opens by itself
		let k = 0
		ROADS.forEach((r, j) =>
			r.forEach((q, i) => {
				at(k++, q[0], q[1], clamp(Math.hypot(q[0], q[1]) / 0.86) * 0.7, 0.03, 0.3)
				s.pts[j][i][0] = px
				s.pts[j][i][1] = py
			})
		)
		const trace = () => {
			c.beginPath()
			s.pts.forEach((r) => r.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))))
			c.stroke()
		}
		const e = out(0.1)
		if (e > 0) {
			c.lineJoin = 'round'
			c.strokeStyle = INK + 0.62 * joined + ')'
			c.lineWidth = ROAD * R * e
			trace()
			c.strokeStyle = '#000'
			c.lineWidth = Math.max(0, ROAD * R * e - 2)
			trace()
			c.strokeStyle = INK + 0.3 * joined + ')'
			c.lineWidth = thin
			c.setLineDash([0.026 * R, 0.03 * R])
			c.beginPath()
			s.pts.forEach((r, j) => {
				if (j !== 2) r.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])))
			})
			c.stroke()
			c.setLineDash([])
			// the roundabout is clear of lines, and has its island
			came = e
			px = X + HUB[0] * R * e
			py = Y + HUB[1] * R * e
			c.fillStyle = '#000'
			c.beginPath()
			c.arc(px, py, Math.max(0, (HUB_R + ROAD / 2) * R * e - 1.5), 0, TAU)
			c.fill()
			ring(HUB_R - ROAD / 2, 0.62 * joined)
			ring(HUB_R - ROAD / 2 - 0.035, FAINT * joined)
		}
		// what has been driven
		const spot = (i) => {
			const f = i - Math.floor(i),
				a = pts[Math.floor(i) % n],
				b = pts[(Math.floor(i) + 1) % n]
			at(
				200 + (Math.floor(i / 2) % (n / 2)),
				lerp(a[0], b[0], f),
				lerp(a[1], b[1], f),
				0.15,
				0.03,
				0.3
			)
		}
		pen(STRONG, 1.7)
		let first = true
		for (let i = s.tail; i < s.s; i += 1.5) {
			spot(i)
			to(first)
			first = false
		}
		spot(s.s)
		to(first)
		c.stroke()
		c.lineJoin = 'miter'
		// the test centre: a ring beside the road, one more each time a drive is over
		at(199, CENTRE[0], CENTRE[1], 0.2, 0.02)
		dot(M, STRONG)
		ring(0.045, PLAIN)
		if (s.home > 0) {
			const q = 1 - clamp((s.home - 1.9) / 1.4)
			ring(0.045 + 0.06 * q, PLAIN * (1 - q) * clamp(q * 8))
		}
		// the car, and its indicator
		spot(s.s)
		const cx = px,
			cy = py,
			i = Math.floor(s.s) % n
		dot(L, 1)
		ring(0.04, PLAIN)
		let side = 0
		for (let q = 6; q < 26; q += 2) side += turn[(i + q) % n]
		if (!calm && Math.abs(side) > 1.6 && !(s.home > 0) && T % 0.7 < 0.38) {
			const a = pts[i],
				b = pts[(i + 2) % n],
				d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
				w = Math.sign(side) * 0.062 * R * came
			px = cx - ((b[1] - a[1]) / d) * w
			py = cy + ((b[0] - a[0]) / d) * w
			dot(S, STRONG)
		}
	}
}

// ======================= Three apps in raw PHP: rows, and all or nothing =======================
// The same sixty records, set by hand: a table, then a cup for the café, a book for the library, a dumbbell for the
// gym. They land together or not at all: when one stays behind, every one of them goes back, and they try again.
const N = 60
const along = (p, n) => {
	// n even steps along a line of points
	const sum = [0]
	for (let i = 1; i < p.length; i++)
		sum.push(sum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]))
	return Array.from({ length: n }, (_, i) => {
		const d = (i / (n - 1)) * sum.at(-1)
		let k = 1
		while (k < p.length - 1 && sum[k] < d) k++
		const f = (d - sum[k - 1]) / (sum[k] - sum[k - 1])
		return [lerp(p[k - 1][0], p[k][0], f), lerp(p[k - 1][1], p[k][1], f)]
	})
}
const table = Array.from({ length: N }, (_, i) => [
	((i % 10) - 4.5) * 0.125,
	(Math.floor(i / 10) - 2.5) * 0.15 + 0.06
])
// each drawing is a few lines of dots: [points, is it closed]
const line = (n, ...p) => along(p, n)
const bow = (n, ...p) => along(curve(p, 20), n)
const plate = (x) => [
	...line(3, [x - 0.09, -0.34], [x + 0.09, -0.34]),
	...line(8, [x + 0.09, -0.34], [x + 0.09, 0.34]).slice(1),
	...line(3, [x + 0.09, 0.34], [x - 0.09, 0.34]).slice(1),
	...line(8, [x - 0.09, 0.34], [x - 0.09, -0.34]).slice(1, -1)
]
const cap = (dir) => [
	...line(3, [dir * 0.44, -0.2], [dir * 0.62, -0.2]),
	...line(4, [dir * 0.62, -0.2], [dir * 0.62, 0.2]).slice(1),
	...line(3, [dir * 0.62, 0.2], [dir * 0.44, 0.2]).slice(1)
]
const THINGS = [
	[
		[
			[
				...along(
					chain(
						curve([-0.42, -0.1, -0.42, 0.32, -0.3, 0.42, -0.07, 0.42], 20),
						curve([-0.07, 0.42, 0.16, 0.42, 0.28, 0.32, 0.28, -0.1], 20)
					),
					21
				),
				...line(11, [0.28, -0.1], [-0.42, -0.1]).slice(1, -1)
			],
			1
		],
		[bow(8, 0.278, 0, 0.56, -0.05, 0.52, 0.28, 0.235, 0.23)],
		[line(12, [-0.45, 0.53], [0.31, 0.53])],
		[bow(5, -0.18, -0.2, -0.28, -0.32, -0.08, -0.42, -0.18, -0.56)],
		[bow(5, 0.04, -0.2, -0.06, -0.32, 0.14, -0.42, 0.04, -0.56)]
	],
	[
		[
			[
				...bow(9, 0, -0.26, -0.16, -0.4, -0.42, -0.4, -0.62, -0.32),
				...line(6, [-0.62, -0.32], [-0.62, 0.32]).slice(1),
				...bow(9, -0.62, 0.32, -0.42, 0.24, -0.16, 0.24, 0, 0.38).slice(1),
				...line(6, [0, 0.38], [0, -0.26]).slice(1, -1)
			],
			1
		],
		[
			[
				...bow(9, 0, -0.26, 0.16, -0.4, 0.42, -0.4, 0.62, -0.32).slice(1),
				...line(6, [0.62, -0.32], [0.62, 0.32]).slice(1),
				...bow(9, 0.62, 0.32, 0.42, 0.24, 0.16, 0.24, 0, 0.38).slice(1, -1)
			],
			0,
			[0, 21] // both pages hang on the spine
		],
		[bow(4, -0.49, -0.17, -0.4, -0.2, -0.3, -0.19, -0.2, -0.13)],
		[bow(4, -0.49, 0.02, -0.4, -0.01, -0.3, 0, -0.2, 0.06)],
		[bow(3, 0.2, -0.13, 0.3, -0.19, 0.4, -0.2, 0.49, -0.17)],
		[bow(3, 0.2, 0.06, 0.3, 0, 0.4, -0.01, 0.49, 0.02)]
	],
	[[line(8, [-0.26, 0], [0.26, 0])], [plate(-0.35), 1], [plate(0.35), 1], [cap(-1)], [cap(1)]]
].map((parts) => {
	const p = [],
		lines = []
	parts.forEach(([q, closed, spine]) => {
		lines.push({ from: p.length, n: q.length, closed, spine })
		p.push(...q)
	})
	if (p.length > N) throw new Error('too many dots: ' + p.length)
	// a record left over waits on the line it is nearest to
	const used = p.length
	while (p.length < N) p.push(p[(p.length * 7) % used])
	// which record goes where: swap until no swap makes the way shorter, so nobody crosses the page
	const of = p.map((_, i) => i),
		far = (r, k) => (table[r][0] - p[k][0]) ** 2 + (table[r][1] - p[k][1]) ** 2
	for (let again = true, n = 0; again && n < 30; n++) {
		again = false
		for (let a = 0; a < N; a++)
			for (let b = a + 1; b < N; b++)
				if (far(of[a], a) + far(of[b], b) > far(of[b], a) + far(of[a], b) + 1e-9) {
					;[of[a], of[b]] = [of[b], of[a]]
					again = true
				}
	}
	return { p, lines, of }
})
// one app: the table is read (0), the records set out (0.8), are there (2), and go back (4.6)
const APP = 6,
	FAILED = 2.6, // an attempt that is rolled back comes first, once in the three
	SHOW = APP * 3 + FAILED
const php = {
	draw() {
		let now = calm ? 3 : (T + 1.9) % SHOW,
			app = 0,
			fail = -1
		if (now >= APP) {
			now -= APP
			app = 1
			if (now < FAILED) fail = now
			else {
				now -= FAILED
				if (now >= APP) {
					now -= APP
					app = 2
				}
			}
		}
		const thing = THINGS[app],
			lost = 34, // the one that stays behind
			tried = fail >= 0 ? seg(fail, 0.3, 1.1) * (1 - seg(fail, 1.35, 2.2)) : 0,
			go = (r) => {
				if (fail >= 0) return r === lost ? 0 : tried * 0.72
				const d = Math.floor(r / 10) * 0.07
				return seg(now, 0.8 + d, 1.75 + d) * (1 - seg(now, 4.7 + d, 5.6 + d))
			},
			there = fail >= 0 ? 0 : seg(now, 1.9, 2.5) * (1 - seg(now, 4.4, 4.8)),
			rows = fail >= 0 ? 1 - tried : 1 - seg(now, 0.7, 1.2) + seg(now, 5.2, 5.8),
			sway = calm ? 0 : Math.sin((now - 2) * 2.2) * there
		// the table: a head, and a line under every row
		if (rows > 0.01)
			for (let i = 0; i < 7; i++) {
				const y = table[0][1] - 0.075 + i * 0.15,
					w = 0.66 * Math.min(1, rows + 0.2)
				pen((i ? FAINT : STRONG) * rows)
				at(70 + i * 2, -w, y, 0.3, 0.02)
				to(1)
				at(71 + i * 2, w, y, 0.3, 0.02)
				to()
				c.stroke()
			}
		// its small life while it is there: steam, a page, a lift
		const place = (k) => {
			const q = thing.p[k],
				r = thing.of[k],
				g = go(r)
			let x = q[0],
				y = q[1]
			if (app === 0 && y < -0.2) x += 0.022 * there * Math.sin((calm ? 0 : T * 1.8) + y * 11)
			if (app === 2) {
				const a = sway * 0.13
				y += -0.03 * sway
				;[x, y] = [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]
			}
			const way = Math.sin(Math.PI * g) * 0.05 * (r % 2 ? 1 : -1)
			at(
				r,
				lerp(table[r][0], x, g) + way,
				lerp(table[r][1], y, g) - way,
				Math.hypot(table[r][0], table[r][1]) * 0.8
			)
		}
		if (there > 0.01) {
			pen(PLAIN * there)
			thing.lines.forEach((l) => {
				if (l.spine) {
					place(l.spine[0])
					to(1)
				}
				for (let i = 0; i < l.n; i++) {
					place(l.from + i)
					to(!i && !l.spine)
				}
				if (l.spine) {
					place(l.spine[1])
					to()
				}
				if (l.closed) c.closePath()
			})
			c.stroke()
			if (app === 1) {
				// a page turns
				const f = calm ? 0.3 : clamp((now - 2.4) / 1.9),
					a = Math.PI * EASE(f),
					e = out(0) * R,
					w = Math.cos(a) * e,
					up = Math.sin(a) * 0.2
				if (f > 0 && f < 1) {
					// it lifts off the right page and lies down on the left one, line on line
					pen(PLAIN * there * clamp(f * 12) * clamp((1 - f) * 12))
					c.moveTo(X, Y - 0.26 * e)
					c.bezierCurveTo(
						X + 0.16 * w,
						Y - (0.4 + up * 0.26) * e,
						X + 0.42 * w,
						Y - (0.4 + up * 0.68) * e,
						X + 0.62 * w,
						Y - (0.32 + up) * e
					)
					c.lineTo(X + 0.62 * w, Y + (0.32 - up) * e)
					c.bezierCurveTo(
						X + 0.42 * w,
						Y + (0.24 - up * 0.68) * e,
						X + 0.16 * w,
						Y + (0.24 - up * 0.26) * e,
						X,
						Y + 0.38 * e
					)
					c.stroke()
				}
			}
		}
		for (let k = 0; k < N; k++) {
			place(k)
			const r = thing.of[k],
				key = r % 10 === 0 ? 1.25 : 1
			dot(lerp(M * 0.72 * key, M * 0.72, there), STRONG)
			if (r === lost && tried > 0) ring(0.034, STRONG * clamp(tried * 1.6))
		}
	}
}

const EMBLEMS = {
	pacioli,
	'circular-alt-tab': altTab,
	'kdoit-kde-todo': kdoit,
	'chiptune-sfx-maestro': chiptune,
	'fun-ai-experiments': generators,
	'bizbee-bracu': bizbee,
	'green-bangla-foundation': green,
	'ni-driving-test-routes': driving,
	'php-no-framework': php
}
let shown = null, // the emblem in the circle, and what it remembers
	state = null,
	lastT = 0

// x, y, r: the circle on screen. t: seconds since it began to arrive. k: 0 nothing, 1 all there; at 0 the page
// draws the dot it comes out of. m: the pointer in units of r from the middle, or null. still: one good frame.
export function drawEmblem(id, ctx, x, y, r, { t = 0, k = 1, m = null, still = false } = {}) {
	const emblem = EMBLEMS[id]
	if (!emblem || k <= 0) return
	c = ctx
	X = x
	Y = y
	R = r
	K = clamp(k)
	calm = still
	unit = 0.42 + (0.58 * r) / 290
	thin = Math.min(1, 0.76 + (0.24 * r) / 290)
	joined = clamp((K - 0.2) / 0.6)
	if (shown !== id || t < lastT || calm) {
		shown = id
		state = {}
		ox.fill(0)
		oy.fill(0)
		vx.fill(0)
		vy.fill(0)
		hand.v = 0
		hand.on = false
		lastT = t
		T = t
		emblem.reset?.(state)
	}
	dt = Math.min(0.05, t - lastT)
	lastT = t
	T = t
	tuneSprings(15, 0.42)
	const on = !!m && !calm && K > 0.6 && Math.hypot(m.x, m.y) < 1
	if (on) {
		const f = hand.v < 0.05 ? 1 : near(0.045, dt)
		hand.x = lerp(hand.x, m.x, f)
		hand.y = lerp(hand.y, m.y, f)
	}
	hand.on = on
	hand.v = calm ? 0 : lerp(hand.v, on ? 1 : 0, near(on ? 0.13 : 0.3, dt))
	ctx.save()
	emblem.draw(state)
	ctx.restore()
	// the dot it all comes out of, smaller with everything that leaves it
	const seed = (9 / 290) * r * (1 - SPREAD(clamp(K / 0.5)))
	if (seed > 0.05) {
		ctx.fillStyle = INK + '1)'
		ctx.beginPath()
		ctx.arc(x, y, seed, 0, TAU)
		ctx.fill()
	}
}
