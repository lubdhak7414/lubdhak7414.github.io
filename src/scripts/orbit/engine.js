/* eslint-disable no-undef, @typescript-eslint/ban-ts-comment */
// @ts-nocheck
// The orbit home page: every animation is computed live here, no library, no video.
// Started from the "expand the universe" handoff (branch orbit/4-nav-springy); see ORBIT.md.
import { sirius, siriusRise, compass, constellation, figure } from './sky.js'
;(function () {
	// ======================= the content (written into the page by src/pages/index.astro) =======================
	const DATA = JSON.parse(document.getElementById('orbit-data').textContent)
	// the poster's seven planets, then two more on the same orbits; the three inner ones are close
	// together, so they take the shortest names
	const SLOTS = {
		outer: [
			[195.2, 328.6, 4.41],
			[168.4, 122.9, 4.48],
			[71.3, 429.8, 4.3],
			[355.5, 518.3, 4.15],
			[464.5, 397, 3.6],
			[352, 141.5, 3.6]
		],
		inner: [
			[316.5, 284.0, 3.09],
			[378.5, 237.5, 2.76],
			[436.5, 245.5, 2.76]
		]
	}
	// the first project always gets the first outer planet; anything past nine stays in the list only
	const PROJECTS = DATA.projects.slice(0, 9)
	const shortest = PROJECTS.slice(1)
		.sort((a, b) => a.name.length - b.name.length)
		.slice(0, Math.max(0, Math.min(3, PROJECTS.length - 4)))
	{
		let o = 0,
			i = 0
		PROJECTS.forEach((p) => {
			const s = shortest.includes(p) ? SLOTS.inner[i++] : SLOTS.outer[o++]
			;[p.px, p.py, p.r] = s
		})
	}
	// poster px -> sky units (1 unit = 250 poster px), centred on the star
	const POSTER = { sx: 347.3, sy: 289.5, unit: 250 }
	PROJECTS.forEach((p) => {
		p.x = (p.px - POSTER.sx) / POSTER.unit
		p.y = (p.py - POSTER.sy) / POSTER.unit
	})

	// ======================= setup =======================
	const canvas = document.getElementById('sky')
	const ctx = canvas.getContext('2d')
	const $ = (id) => document.getElementById(id)
	const startBtn = $('start'),
		hit = $('hit'),
		nameEl = $('name'),
		replayBtn = $('replay'),
		sideEl = $('side')
	// live local time in Dhaka
	const clockFmt = new Intl.DateTimeFormat('en-US', {
		timeZone: 'Asia/Dhaka',
		hour: 'numeric',
		minute: '2-digit'
	})
	const clockTime = (ms) => clockFmt.format(new Date(ms)).toLowerCase()
	const tickClock = () => {
		$('sTime').textContent = clockTime(Date.now())
		const s = sirius(),
			rise = s.alt > 0 ? null : siriusRise()
		const line =
			s.alt > 0
				? Math.max(1, Math.round(s.alt)) + '° up now, ' + compass(s.az)
				: 'below the horizon' + (rise ? ', up at ' + clockTime(rise) : '')
		const el = $('sStar')
		if (el.dataset.line !== line) {
			el.dataset.line = line
			const w = el.querySelector('.ri')
			if (w) w.textContent = line
			else el.textContent = line
		}
	}
	tickClock()
	setInterval(tickClock, 10000)
	const sideParts = () => [
		sideEl.querySelector('.s-pick'),
		...sideEl.querySelectorAll('.s-proj'),
		sideEl.querySelector('.s-time'),
		sideEl.querySelector('.s-sub'),
		sideEl.querySelector('.s-star'),
		...sideEl.querySelectorAll('.s-link')
	]
	const nameParts = () => [$('nm'), $('what')] // the name, then what he does one line later
	function showSide(delay) {
		sideEl.classList.remove('dim')
		sideEl.classList.add('on')
		riseIn(sideParts(), delay || 0)
	}
	const glanceEl = $('glance'),
		pageEl = $('page')
	const RM = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
	const D = (ms) => (RM ? 1 : ms)

	function mulberry32(a) {
		return function () {
			a |= 0
			a = (a + 0x6d2b79f5) | 0
			let t = Math.imul(a ^ (a >>> 15), 1 | a)
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296
		}
	}
	const rand = mulberry32(9)
	const rr = (a, b) => a + rand() * (b - a)
	const clamp = (v) => Math.max(0, Math.min(1, v))
	const lerp = (a, b, t) => a + (b - a) * t
	const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3)
	const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

	// a cubic-bezier ease, like an After Effects keyframe curve
	function bezier(x1, y1, x2, y2) {
		const cx = 3 * x1,
			bx = 3 * (x2 - x1) - cx,
			ax = 1 - cx - bx
		const cy = 3 * y1,
			by = 3 * (y2 - y1) - cy,
			ay = 1 - cy - by
		const sx = (t) => ((ax * t + bx) * t + cx) * t
		const sy = (t) => ((ay * t + by) * t + cy) * t
		const dsx = (t) => (3 * ax * t + 2 * bx) * t + cx
		return function (x) {
			if (x <= 0) return 0
			if (x >= 1) return 1
			let t = x
			for (let i = 0; i < 8; i++) {
				const d = dsx(t)
				if (Math.abs(d) < 1e-6) break
				t -= (sx(t) - x) / d
			}
			return sy(Math.max(0, Math.min(1, t)))
		}
	}
	// ONE curve for every part of the telescope move: position, zoom, lens and blur
	const CAMERA_EASE = bezier(0.7, 0, 0.3, 1)
	const CAMERA_MS = 1500
	// peak speed of that curve, so the blur can follow the actual velocity
	const EASE_PEAK = (() => {
		let m = 0
		for (let i = 1; i < 100; i++) {
			const p = i / 100
			m = Math.max(m, (CAMERA_EASE(p + 0.005) - CAMERA_EASE(p - 0.005)) / 0.01)
		}
		return m
	})()

	// ======================= the universe =======================
	// Exactly the "we are in orbit" poster, measured from the image (500 x 720 px):
	// three rings around the star (the poster's innermost one made room for the rays), four tilted orbits, seven planets (the projects), a tiny moon.
	// Thin lines on a blank black sheet. Nothing else: no dust, no moving dots.
	const P2U = (v) => v / POSTER.unit
	const rings = [30.4, 61.0, 98.3].map((r, i) => ({
		x: 0,
		y: 0,
		rx: P2U(r),
		ry: P2U(r),
		rot: 0,
		birth: 1420 + i * 120
	}))
	const ellipses = [
		// centre (poster px), half-axes (px), rotation (deg): fitted to the poster
		{ cx: 330.4, cy: 306.1, a: 123.4, b: 137.8, rot: 90.1 },
		{ cx: 256.4, cy: 308.8, a: 138.3, b: 221.1, rot: 56.5 },
		{ cx: 291.3, cy: 279.4, a: 154.2, b: 262.4, rot: 180.0 },
		{ cx: 248.8, cy: 283.8, a: 180.0, b: 244.9, rot: 123.6 }
	].map((e, i) => ({
		x: P2U(e.cx - POSTER.sx),
		y: P2U(e.cy - POSTER.sy),
		rx: P2U(e.a),
		ry: P2U(e.b),
		rot: e.rot,
		birth: 1800 + i * 160
	}))
	const orbitLines = rings.concat(ellipses)
	// each planet sits on one of those lines: find it, so the planet can drift along its own path
	const onLine = (o, a) => {
		const r = (o.rot * Math.PI) / 180,
			x = o.rx * Math.cos(a),
			y = o.ry * Math.sin(a)
		return [o.x + x * Math.cos(r) - y * Math.sin(r), o.y + x * Math.sin(r) + y * Math.cos(r)]
	}
	PROJECTS.forEach((p, i) => {
		let best = null
		orbitLines.forEach((o) => {
			for (let k = 0; k < 720; k++) {
				const a = (k * Math.PI) / 360,
					q = onLine(o, a),
					d = Math.hypot(q[0] - p.x, q[1] - p.y)
				if (!best || d < best.d) best = { d, o, a }
			}
		})
		const amp = P2U(9) / Math.max(best.o.rx, best.o.ry) // about nine poster px each way: alive, never a chase
		p.drift = { o: best.o, a: best.a, amp, w: (2 * Math.PI) / (38000 + i * 5300) }
		;[p.x, p.y] = onLine(best.o, best.a)
	})
	let driftT = 0,
		driftLast = 0 // only runs while the sky is at rest, so a planet never moves under the camera
	function driftTick(now) {
		const dt = Math.min(64, now - driftLast)
		driftLast = now
		if (RM || mode !== 'sky') return
		driftT += dt
		PROJECTS.forEach((p) => {
			const d = p.drift
			;[p.x, p.y] = onLine(d.o, d.a + d.amp * Math.sin(driftT * d.w))
		})
	}
	const STAR_R = 5.64 // poster px
	const moon = { x: P2U(30.4 * 0.62), y: P2U(30.4 * 0.785), r: 1.8 } // Sirius B: the tiny dot on the first ring
	// the whole composition (orbits + title) is centred on screen, not the star
	const COMP = { cx: P2U(250 - POSTER.sx), cy: P2U(367 - POSTER.sy), w: P2U(470), h: P2U(650) }
	const TITLE = { barY: P2U(612 - POSTER.sy), barW: P2U(141), textY: P2U(626 - POSTER.sy) }
	PROJECTS.forEach((p, i) => {
		p.birth = 2300 + i * 110
		p.hover = 0
	})
	// planet names at rest: the readable grey (.62) with a mouse, a step brighter on touch, where there is no hover (docs/12, 3 and 8)
	const LABEL_REST = window.matchMedia && window.matchMedia('(hover: none)').matches ? 0.78 : 0.62
	// a few very faint stars scattered across the whole sheet (minimal; dark on white)
	// ---- the rays of Sirius: one star, every place shows it at another size ----
	// 2048 directions, thinned out by halves as the star gets smaller, so at any size the lines stay fine
	// and never clot: an asterisk in the poster, a burst at the opening, the fringe of a sun on the about page.
	const RAYS = 2048
	const rays = Array.from({ length: RAYS }, (_, i) => {
		const a = (i / RAYS) * Math.PI * 2 - Math.PI / 2
		const arm = Math.pow(Math.abs(Math.cos(2 * a)), 26), // near a long arm (up, down, left, right)
			mid = Math.pow(Math.abs(Math.sin(2 * a)), 18), // or a short one, between them
			upright = Math.abs(Math.cos(2 * a)) > 0.7 ? 1 : 0
		return {
			cos: Math.cos(a),
			sin: Math.sin(a),
			len: 0.24 + 0.2 * rand() + 0.5 * arm * upright + 0.18 * mid,
			w: 0.0012 + rand() * 0.003,
			ph: rand() * 6.28
		}
	})
	// the lower Sirius stands over Dhaka, the more air its light crosses, and the harder it twinkles
	let twinkle = 0.07
	const setTwinkle = () => {
		const { alt } = sirius()
		twinkle = alt > 0 ? Math.min(0.28, 0.06 / Math.sin((Math.max(alt, 9) * Math.PI) / 180)) : 0.07
	}
	setTwinkle()
	setInterval(setTwinkle, 60000)
	const starHover = { on: false, v: 0 }
	function drawRays(x, y, r0, len, cap, a, now) {
		if (a < 0.01 || len < 0.3) return
		len = cap * (1 - Math.exp(-len / cap)) // huge star, short rays: the longest still leave the text alone
		const gap = (Math.PI * 2 * (r0 + len * 0.3)) / RAYS
		ctx.lineWidth = 0.8
		for (let step = RAYS / 16, first = true; step >= 1; step /= 2, first = false) {
			const k = first ? 1 : clamp((gap * step - 2) / 1.4) // this half fades in once there is room for it
			if (k <= 0) break
			ctx.strokeStyle = 'rgba(255,255,255,' + (a * k).toFixed(3) + ')'
			ctx.beginPath()
			for (let i = first ? 0 : step; i < RAYS; i += first ? step : step * 2) {
				const q = rays[i],
					x0 = x + q.cos * r0,
					y0 = y + q.sin * r0
				if (x0 < -cap || x0 > W + cap || y0 < -cap || y0 > H + cap) continue
				const flick = RM ? 0 : twinkle * Math.sin(now * q.w + q.ph)
				const l = len * q.len * (1 + flick)
				ctx.moveTo(x0, y0)
				ctx.lineTo(x0 + q.cos * l, y0 + q.sin * l)
			}
			ctx.stroke()
		}
	}
	const bgStars = []
	for (let i = 0; i < 44; i++)
		bgStars.push({
			x: rr(-3.8, 3.6),
			y: rr(-2.4, 2.4),
			size: rr(0.6, 1.3),
			alpha: rr(0.1, 0.26),
			birth: 2700 + rand() * 900
		})
	const nightStars = []
	for (let i = 0; i < 150; i++)
		nightStars.push({
			x: rr(-4.2, 4),
			y: rr(-2.6, 2.6),
			size: rr(0.4, 1.25),
			alpha: rr(0.14, 0.7),
			birth: 300 + rand() * 2600,
			w: rr(0.0006, 0.0022),
			ph: rr(0, 6.28)
		})
	let whiteMode = false
	function setWhite(on) {
		whiteMode = on
		document.documentElement.classList.toggle('white', on)
	}
	// The page is white: a white bubble grows out of the star and turns everything under it (canvas, text,
	// buttons) into its negative (.day in orbit.css). ?sky=night leaves it black.
	const night = new URLSearchParams(location.search).get('sky') === 'night'
	let homeX = 0,
		homeY = 0

	// ======================= canvas + layout =======================
	let W = 0,
		H = 0,
		U = 0,
		short = false,
		dpr = 1
	const lc = document.createElement('canvas'),
		lctx = lc.getContext('2d') // the line layer
	const layout = { lx: 0, ly: 0, R: 0 }
	function resize() {
		dpr = Math.min(window.devicePixelRatio || 1, 2)
		W = window.innerWidth
		H = window.innerHeight
		// the composition takes ~60% of the height (or 72% of the width), leaving plenty of empty space
		short = H < 480 && W > H // a phone on its side: the list stays beside the orbits
		const narrow = W < 980 && !short
		U = Math.min(
			((short ? 0.61 : narrow ? (W >= 700 ? 0.5 : H < 720 ? 0.29 : 0.42) : 0.6) * H) / COMP.h,
			(0.72 * W) / COMP.w
		)
		homeX = W / 2 - COMP.cx * U
		homeY = H / 2 - COMP.cy * U
		if (short) homeY = 62 - P2U(17 - POSTER.sy) * U
		if (narrow) homeY = Math.min(homeY, 84 - P2U(17 - POSTER.sy) * U) // the top of the orbits, just under the menu      // where the star sits at rest
		HOME_CAM.sx = homeX / W
		HOME_CAM.sy = homeY / H
		if (mode === 'intro' || mode === 'reveal' || mode === 'sky' || mode === 'work')
			cam.jump(HOME_CAM)
		if (mode === 'work') {
			pan.v = pan.from = pan.to = W
			pan.moving = false
		}
		if (aboutCircle && mode === 'about') {
			layoutAbout()
			cam.jump(aboutCam())
		}
		if (mode === 'writing') {
			layoutFar()
			cam.jump(farCam())
		}
		PROJECTS.forEach((p) => {
			p.size = (p.r * U) / POSTER.unit
		})
		lc.width = canvas.width = Math.round(W * dpr)
		lc.height = canvas.height = Math.round(H * dpr)
		lctx.setTransform(dpr, 0, 0, dpr, 0, 0)
		nameEl.style.top = homeY + TITLE.barY * U + 'px'
		nameEl.style.setProperty('--u', U.toFixed(2))
		// the side block: left of the orbits, its top a little above theirs (mirrors ke1ev's)
		const diagLeft = homeX + P2U(22 - POSTER.sx) * U,
			diagTop = homeY + P2U(45 - POSTER.sy) * U
		const sideLeft = diagLeft - (short ? 40 : 72) - 250
		sideEl.classList.toggle('stacked', narrow || sideLeft < 24)
		$('sArrow').textContent = narrow || sideLeft < 24 ? '↑' : '→' // point at the orbits
		if (narrow || sideLeft < 24) {
			Object.assign(sideEl.style, {
				left: '50%',
				top: homeY + TITLE.barY * U + nameEl.offsetHeight + 24 + 'px'
			})
		} else {
			Object.assign(sideEl.style, {
				left: sideLeft + 'px',
				top: (short ? 58 : diagTop - 14) + 'px'
			})
		}
		placeLabels()
		startBtn.style.top = hit.style.top = homeY + 'px'
		startBtn.style.left = hit.style.left = homeX + 'px'
		canvas.width = Math.round(W * dpr)
		canvas.height = Math.round(H * dpr)
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
		if (W >= 860) {
			layout.R = Math.min(W * 0.2, H * 0.34)
			layout.lx = Math.max(layout.R + 60, W * 0.5 - 220)
			layout.ly = H * 0.5
			const left = layout.lx + layout.R + 64
			Object.assign(glanceEl.style, {
				left: left + 'px',
				top: '50%',
				right: 'auto',
				marginTop: '-190px',
				width: Math.min(400, W - left - 32) + 'px'
			})
		} else {
			layout.R = Math.min(W * 0.32, H * 0.2)
			layout.lx = W / 2
			layout.ly = layout.R + 70
			Object.assign(glanceEl.style, {
				left: '20px',
				right: '20px',
				top: layout.ly + layout.R + 64 + 'px',
				marginTop: '0',
				width: 'auto'
			})
		}
		if (focus) cam.set(lensCam(focus), 1)
	}

	// ---- planet names: below the planet, or above, right or left when that spot would cover another planet,
	// the star, the moon or another name. Chosen at the home view (on resize and once the font is in), so a
	// name never changes sides during a move.
	function labelAt(side, sp, p, lw, zs) {
		const g = (p.size + 14) * zs,
			sx = side.endsWith('<') ? 6 - lw / 2 : side.endsWith('>') ? lw / 2 - 6 : 0 // < and >: slid to one side
		if (side.startsWith('above')) return [sp.x + sx, sp.y - g]
		if (side === 'right') return [sp.x + (p.size + 10) * zs + lw / 2, sp.y + 4]
		if (side === 'left') return [sp.x - (p.size + 10) * zs - lw / 2, sp.y + 4]
		return [sp.x + sx, sp.y + g + 12]
	}
	function placeLabels() {
		ctx.font = '500 12px Montserrat, Inter, system-ui, sans-serif'
		try {
			ctx.letterSpacing = '0.2em'
		} catch {
			/* not available here */
		}
		const k = U / POSTER.unit,
			at = (q) => ({ x: homeX + q.x * U, y: homeY + q.y * U })
		const dots = PROJECTS.map((q) => ({ ...at(q), r: q.size + 5, q })).concat([
			{ x: homeX, y: homeY, r: 27 * k },
			{ ...at(moon), r: moon.r * k + 4 }
		])
		const listEdge = sideEl.classList.contains('stacked')
			? 10
			: homeX + P2U(22 - POSTER.sx) * U - 72 + 16 // names keep off the list beside the orbits
		// how bad a spot is: off screen, then each name it runs into (text on text cannot be read), then each planet or star it covers
		const hits = (b, boxes, p) =>
			(b.x < listEdge || b.x + b.w > W - 10 ? 100 : 0) +
			10 *
				dots.filter(
					(d) =>
						d.q !== p &&
						d.x > b.x - d.r &&
						d.x < b.x + b.w + d.r &&
						d.y > b.y - d.r &&
						d.y < b.y + b.h + d.r
				).length +
			20 *
				boxes.filter(
					(o) => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h
				).length
		// each name takes the first clear spot (or the least bad one), in turn; a few orders are tried and the best layout kept
		const place = (order) => {
			const boxes = [],
				sides = new Map()
			let total = 0
			order.forEach((p) => {
				const lw = ctx.measureText(p.name.toUpperCase()).width,
					c = at(p)
				const opts = [
					'below',
					'above',
					'right',
					'left',
					'below<',
					'below>',
					'above<',
					'above>'
				].map((side) => {
					const [lx, ly] = labelAt(side, c, p, lw, 1)
					const b = { x: lx - lw / 2 - 10, y: ly - 15, w: lw + 20, h: 22 } // the same box that cuts the lines
					return { side, b, bad: hits(b, boxes, p) }
				})
				const pick = opts.reduce((m, o) => (o.bad < m.bad ? o : m))
				sides.set(p, pick.side)
				boxes.push(pick.b)
				total += pick.bad
			})
			return { sides, total }
		}
		const far = (p) => Math.hypot(p.x, p.y)
		const best = [
			PROJECTS,
			PROJECTS.slice().reverse(),
			PROJECTS.slice().sort((a, b) => far(a) - far(b)),
			PROJECTS.slice().sort((a, b) => far(b) - far(a))
		]
			.map(place)
			.reduce((m, o) => (o.total < m.total ? o : m))
		PROJECTS.forEach((p) => {
			p.side = best.sides.get(p)
		})
		try {
			ctx.letterSpacing = '0px'
		} catch {
			/* not available here */
		}
	}

	// tweens
	function Tween(v) {
		this.v = v
		this.from = v
		this.to = v
		this.t0 = 0
		this.dur = 1
		this.ease = easeInOutCubic
		this.moving = false
	}
	Tween.prototype.set = function (to, dur, ease) {
		this.from = this.v
		this.to = to
		this.t0 = performance.now()
		this.dur = D(dur)
		this.ease = ease || easeInOutCubic
		this.moving = true
	}
	Tween.prototype.update = function (now) {
		if (!this.moving) return this.v
		const p = clamp((now - this.t0) / this.dur)
		this.v = lerp(this.from, this.to, this.ease(p))
		if (p >= 1) this.moving = false
		return this.v
	}
	// camera: focus point (sky units), zoom, and where on screen the focus sits
	const cam = {
		fx: new Tween(0),
		fy: new Tween(0),
		zl: new Tween(0),
		sx: new Tween(0.5),
		sy: new Tween(0.5),
		set(c, dur, ease) {
			this.fx.set(c.fx, dur, ease)
			this.fy.set(c.fy, dur, ease)
			this.zl.set(Math.log(c.zoom), dur, ease)
			this.sx.set(c.sx, dur, ease)
			this.sy.set(c.sy, dur, ease)
		},
		// describe the same view a different way, with no visible change
		jump(c) {
			;[
				['fx', c.fx],
				['fy', c.fy],
				['zl', Math.log(c.zoom)],
				['sx', c.sx],
				['sy', c.sy]
			].forEach(([k, v]) => {
				const tw = this[k]
				tw.v = v
				tw.from = v
				tw.to = v
				tw.moving = false
			})
		},
		update(now) {
			this.fx.update(now)
			this.fy.update(now)
			this.zl.update(now)
			this.sx.update(now)
			this.sy.update(now)
		},
		get moving() {
			return this.fx.moving || this.zl.moving
		},
		progress(now) {
			return clamp((now - this.zl.t0) / this.zl.dur)
		}
	}
	const HOME_CAM = { fx: 0, fy: 0, zoom: 1, sx: 0.5, sy: 0.5 } // filled in by resize()
	const navEl = $('nav'),
		stageEl = $('stage')
	const pan = new Tween(0) // how far (px) the sky and the stage have slid left (work)
	const parK = new Tween(1) // mouse parallax, switched off inside the star so its edge stays still
	let aboutCircle = null // the star's edge on the about page
	let dive = null // set while diving into / out of the star
	function lensCam(p) {
		return { fx: p.x, fy: p.y, zoom: 3.1, sx: layout.lx / W, sy: layout.ly / H }
	}
	// the home view, described as "this star, where it sits on screen at zoom 1"
	function anchoredHome(p) {
		return { fx: p.x, fy: p.y, zoom: 1, sx: (homeX + p.x * U) / W, sy: (homeY + p.y * U) / H }
	}

	const lens = new Tween(0) // 0 = no telescope, 1 = telescope fully in
	const split = new Tween(0) // 0 = star whole, 1 = components out at the page's spine
	const pageDim = new Tween(0) // dims the sky behind the page
	const details = new Tween(1) // ticks, crosshair, star rings: only shown at rest

	const flip = new Tween(0),
		dayEl = $('day') // 0 = black, 1 = white
	const cornerBtns = [replayBtn],
		plainLink = $('plain')
	const corner = (on) => [...cornerBtns, plainLink].forEach((b) => b.classList.toggle('on', on))
	let flipShown = -1
	function flipTick(now) {
		flip.update(now)
		if (flip.v === flipShown) return
		flipShown = flip.v
		const x = homeX,
			y = homeY,
			r = flip.v * (Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) + 4)
		dayEl.style.display = flip.v > 0 ? 'block' : 'none'
		dayEl.style.clipPath =
			flip.v >= 1
				? 'none'
				: 'circle(' + r.toFixed(1) + 'px at ' + x.toFixed(1) + 'px ' + y.toFixed(1) + 'px)'
		if (flip.v >= 1 !== whiteMode) setWhite(flip.v >= 1)
	}
	// ---- one address per place: /#writing, /#pacioli. Back and forward move the camera ----
	let wanted = null
	function setHash(h) {
		if (wanted !== null || location.hash.slice(1) === h) return
		history.pushState(null, '', h ? '#' + h : location.pathname + location.search)
	}
	const PLACES = { writing: 'writing', contact: 'work', about: 'about' }
	const placeHash = () =>
		focus ? focus.id : Object.keys(PLACES).find((k) => PLACES[k] === place) || ''
	window.addEventListener('popstate', () => {
		wanted = location.hash.slice(1)
	})
	function routeTick() {
		if (wanted === null || mode === 'intro' || navMoving()) return
		if (wanted === placeHash()) {
			wanted = null
			return
		}
		if (mode === 'page') closePage(true)
		else if (mode === 'lens') closeLens()
		else if (place !== 'projects') go('projects')
		else {
			const p = PROJECTS.find((q) => q.id === wanted)
			if (p) openLens(p)
			else if (PLACES[wanted]) go(PLACES[wanted])
			else wanted = null
		}
	}

	// ---- leaving for a real page (a case study, a post): a white bubble opens from the click, onto that white page ----
	const veil = $('veil')
	function leaveTo(href, x, y) {
		veil.style.setProperty('--x', x + 'px')
		veil.style.setProperty('--y', y + 'px')
		veil.classList.add('on')
		setTimeout(() => {
			location.href = href
		}, D(620))
	}
	document.addEventListener('click', (e) => {
		const a = e.target.closest && e.target.closest('a[data-fly]')
		if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
			return
		e.preventDefault()
		const star = far.stars.find((s) => s.post && s.post.el === a),
			r = a.getBoundingClientRect()
		if (star && mode === 'writing') leaveTo(a.href, star.at.x, star.at.y)
		else
			leaveTo(
				a.href,
				e.detail ? e.clientX : r.left + r.width / 2,
				e.detail ? e.clientY : r.top + r.height / 2
			)
	})
	window.addEventListener('pageshow', (e) => {
		if (e.persisted) veil.classList.remove('on')
	})

	// ======================= state =======================
	let mode = 'intro' // intro | reveal | sky | toLens | lens | splitting | page | merging | toSky
	let t0 = 0,
		focus = null,
		targets = []
	let mx = 0,
		my = 0,
		tx = 0,
		ty = 0

	window.addEventListener('resize', resize)
	window.addEventListener('pointermove', (e) => {
		tx = e.clientX / W - 0.5
		ty = e.clientY / H - 0.5
	})
	resize()

	// the star itself is the way into the about page (which is inside it)
	const starBtn = document.createElement('button')
	starBtn.type = 'button'
	starBtn.className = 'pbtn'
	starBtn.setAttribute('aria-label', 'about, inside the star')
	starBtn.addEventListener('click', () => go('about'))
	;['mouseenter', 'focus'].forEach((e) => starBtn.addEventListener(e, () => (starHover.on = true)))
	;['mouseleave', 'blur'].forEach((e) => starBtn.addEventListener(e, () => (starHover.on = false)))
	$('pbtns').appendChild(starBtn)
	// project buttons (real buttons over the stars, for mouse and keyboard)
	const pbtns = PROJECTS.map((p) => {
		const b = document.createElement('button')
		b.type = 'button'
		b.className = 'pbtn'
		b.setAttribute('aria-label', 'open project: ' + p.name)
		b.addEventListener('click', () => openLens(p))
		b.addEventListener('mouseenter', () => setHover(p, true))
		b.addEventListener('mouseleave', () => setHover(p, false))
		b.addEventListener('focus', () => setHover(p, true))
		b.addEventListener('blur', () => setHover(p, false))
		$('pbtns').appendChild(b)
		return b
	})
	pbtns.push(starBtn) // switched on and off with the planets
	// the same projects as a plain list in the side block: links to the case studies in the page's HTML, which
	// here open the telescope instead. A name lights its planet and the planet lights its name.
	$('sList')
		.querySelectorAll('.s-proj')
		.forEach((b) => {
			const p = PROJECTS.find((q) => q.id === b.dataset.id)
			if (!p) return
			b.addEventListener('click', (e) => {
				if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
				e.preventDefault()
				openLens(p)
			})
			b.addEventListener('mouseenter', () => setHover(p, true))
			b.addEventListener('mouseleave', () => setHover(p, false))
			b.addEventListener('focus', () => setHover(p, true))
			b.addEventListener('blur', () => setHover(p, false))
			p.listBtn = b
		})
	function setHover(p, on) {
		p.hovering = on
		if (on) loadShot(p)
		if (p.listBtn) p.listBtn.classList.toggle('lit', on)
	}

	// ======================= flow =======================
	function start() {
		if (mode !== 'intro') return
		mode = 'reveal'
		t0 = performance.now() - (RM ? 9000 : 0)
		startBtn.classList.add('gone')
		hit.classList.add('gone')
		if (!night) flip.set(1, 1000, easeInOutCubic)
		try {
			sessionStorage.setItem('orbit', '1')
		} catch {
			/* not available here */
		}
		fromDotShown = !quick
		beginReveal()
	}
	// the star system builds itself: from the black opening, and again after a launch (already white)
	let revealAt = 0,
		fromDotShown = false // the star is already on screen: the dot of the black opening
	let quick = false // someone who has seen the opening gets a short one
	function beginReveal() {
		mode = 'reveal'
		revealAt = performance.now()
		t0 = revealAt - (RM ? 9000 : quick ? 1900 : 0)
		const lead = quick ? 1900 : 0
		quick = false
		cam.jump(HOME_CAM)
		parK.v = parK.from = parK.to = 1
		parK.moving = false
		;[nameEl, sideEl, replayBtn].forEach((el) =>
			el.querySelectorAll('.ri').forEach((r) => r.classList.remove('go', 'out'))
		)
		cornerBtns.forEach((b) => b.classList.remove('go', 'out'))
		nameEl.classList.add('snap')
		sideEl.classList.add('snap') // gone at once: no fading bar
		nameEl.classList.remove('on', 'dim')
		sideEl.classList.remove('on', 'dim')
		corner(false)
		void nameEl.offsetWidth
		nameEl.classList.remove('snap')
		sideEl.classList.remove('snap')
		pbtns.forEach((b) => b.classList.remove('on'))
		navPlaceNow('projects')
		setTimeout(
			() => {
				nameEl.classList.add('on')
				riseIn(nameParts(), 0)
				showSide(180)
				navEl.classList.add('on')
				setCur()
			},
			D(3300 - lead)
		)
		setTimeout(
			() => {
				corner(true)
				riseIn(cornerBtns, 0)
				mode = 'sky'
				pbtns.forEach((b) => b.classList.add('on'))
			},
			D(3900 - lead)
		)
	}
	function replay() {
		if (mode !== 'sky') return
		mode = 'intro'
		flip.v = flip.from = flip.to = 0
		flip.moving = false
		nameEl.classList.remove('on')
		corner(false)
		plainLink.classList.add('on')
		sideEl.classList.remove('on')
		navEl.classList.remove('on')
		closeNav()
		pbtns.forEach((b) => b.classList.remove('on'))
		startBtn.classList.remove('gone')
		hit.classList.remove('gone')
		riseIn([startBtn], 150)
		startBtn.focus()
	}

	let typingToken = 0

	// ---- text rise ----
	// Split an element's text into words: <span class="rw"><span class="ri">word</span></span>
	function splitWords(el) {
		if (el.dataset.split === '1') return
		const text = el.textContent
		el.textContent = ''
		text.split(/(\s+)/).forEach((part) => {
			if (!part) return
			if (/^\s+$/.test(part)) {
				el.appendChild(document.createTextNode(part))
				return
			}
			const o = document.createElement('span')
			o.className = 'rw'
			const i = document.createElement('span')
			i.className = 'ri'
			i.textContent = part
			o.appendChild(i)
			el.appendChild(o)
		})
		el.dataset.split = '1'
	}
	// Wrap a button so it rises as one piece
	function wrapUnit(btn) {
		if (btn.parentNode && btn.parentNode.classList && btn.parentNode.classList.contains('rw'))
			return
		const blockish = btn.tagName === 'DIV' || btn.tagName === 'NAV'
		const o = document.createElement(blockish ? 'div' : 'span')
		o.className = 'rw unit' + (blockish ? ' block' : '')
		btn.parentNode.insertBefore(o, btn)
		o.appendChild(btn)
		btn.classList.add('ri')
	}
	// collect the word (or button) pieces of some elements, grouped into visual lines
	function linesOf(els) {
		const items = []
		els.forEach((el) => {
			if (!el) return
			if (
				el.classList.contains('btn') ||
				el.classList.contains('spectrum') ||
				el.hasAttribute('data-unit')
			) {
				wrapUnit(el)
				items.push({ ri: el, box: el.parentNode })
				return
			}
			splitWords(el)
			Array.from(el.querySelectorAll('.ri')).forEach((ri, j) =>
				items.push({ ri, box: ri.parentNode, li: j === 0 && el.tagName === 'LI' ? el : null })
			)
		})
		const lines = []
		let lineTop = null
		items.forEach((it) => {
			const r = it.box.getBoundingClientRect()
			const mid = r.top + r.height / 2
			if (lineTop === null || Math.abs(mid - lineTop) > Math.max(6, r.height * 0.35)) {
				lines.push([])
				lineTop = mid
			}
			lines[lines.length - 1].push(it)
		})
		return lines
	}
	function restart(nodes, cls) {
		nodes.forEach((x) => x.classList.remove(...cls))
		void document.body.offsetWidth
		nodes.forEach((x) => x.classList.add(...cls))
	}
	// RISE, line by line. All words on a visual line rise together; each next line starts just
	// before the previous one has eased in, so lines overlap slightly. Side-by-side items share a line.
	const LINE_GAP = 210 // ms between lines; the 1.15 s ease-out is ~75% in by then
	function riseIn(els, startMs, pace) {
		const gap = pace && pace.gap ? pace.gap : LINE_GAP
		const t0 = startMs || 0
		const lines = linesOf(els),
			all = []
		lines.forEach((line, k) =>
			line.forEach((it) => {
				const d = (t0 + k * gap) / 1000 + 's'
				it.ri.style.animationDelay = d
				all.push(it.ri)
				if (it.li) {
					it.li.style.setProperty('--d', d)
					all.push(it.li)
				}
			})
		)
		all.forEach((x) => x.classList.remove('out'))
		restart(all, ['go'])
		return t0 + lines.length * gap
	}
	// RISE, block by block: everything in one block (a header, one section) rises together,
	// and the blocks follow one another.
	const BLOCK_GAP = 160
	function riseBlocks(blocks, startMs) {
		const all = []
		blocks.forEach((els, b) => {
			const d = ((startMs || 0) + b * BLOCK_GAP) / 1000 + 's'
			linesOf(els).forEach((line) =>
				line.forEach((it) => {
					it.ri.style.animationDelay = d
					all.push(it.ri)
					if (it.li) {
						it.li.style.setProperty('--d', d)
						all.push(it.li)
					}
				})
			)
		})
		all.forEach((x) => x.classList.remove('out'))
		restart(all, ['go'])
	}
	// SINK, line by line and quick: text leaves before the motion starts, so it never overlaps it
	const OUT_GAP = 15
	function riseOut(els) {
		const lines = linesOf(els),
			all = []
		lines.forEach((line, k) =>
			line.forEach((it) => {
				const d = (k * OUT_GAP) / 1000 + 's'
				it.ri.style.animationDelay = d
				all.push(it.ri)
				if (it.li) {
					it.li.style.setProperty('--d', d)
					all.push(it.li)
				}
			})
		)
		all.forEach((x) => x.classList.add('go'))
		restart(all, ['out'])
		return lines.length * OUT_GAP + 300
	}
	const glanceParts = () => [
		$('gName'),
		$('gLine'),
		...$('gList').children,
		$('gMeta'),
		$('seeMore'),
		$('closeLens')
	]

	// ---- what the telescope sees: the project's own screenshot. It comes in out of focus and sharpens, and the
	// mouse looks around in it. The day layer shows everything as its negative, so by day the picture is
	// drawn as a negative first and comes out right.
	const pic = new Tween(0),
		focusPull = new Tween(0)
	function loadShot(p) {
		if (p.img) return
		p.img = new Image()
		p.img.src = p.shot.src
	}
	function shotLayers(p) {
		if (!p.img || !p.img.complete || !p.img.naturalWidth) return null
		if (p.layers && p.layersWhite === whiteMode) return p.layers
		const w = p.img.naturalWidth,
			h = p.img.naturalHeight
		// three copies: sharp, soft and very soft (a small copy stretched back up is a cheap blur)
		p.layers = [1, 1 / 16, 1 / 44].map((s) => {
			const c = document.createElement('canvas')
			c.width = Math.max(2, Math.round(w * s))
			c.height = Math.max(2, Math.round(h * s))
			const g = c.getContext('2d')
			g.imageSmoothingQuality = 'high'
			g.fillStyle = '#fff'
			g.fillRect(0, 0, c.width, c.height)
			g.drawImage(p.img, 0, 0, c.width, c.height)
			if (whiteMode) {
				g.globalCompositeOperation = 'difference'
				g.fillStyle = '#fff'
				g.fillRect(0, 0, c.width, c.height)
			}
			return c
		})
		p.layersWhite = whiteMode
		return p.layers
	}
	const COARSE = window.matchMedia && window.matchMedia('(hover: none)').matches
	function drawShot(x, y, r, now) {
		const layers = shotLayers(focus)
		if (!layers) return
		if (mode === 'lens' && pic.to === 0) {
			pic.set(1, 700, easeInOutCubic)
			focusPull.v = 0
			focusPull.set(1, 1500, easeInOutCubic)
		}
		if (pic.v < 0.004) return
		const iw = layers[0].width,
			ih = layers[0].height,
			k = (2 * r * 1.42) / iw,
			w = iw * k,
			h = ih * k,
			kb = Math.max((2.1 * r) / iw, (2.1 * r) / ih) // the whole width is a short look away
		const lookX = COARSE && !RM ? 0.32 * Math.sin(now / 5200) : mx,
			lookY = COARSE ? 0 : my
		const dx = x - w / 2 - clamp1(lookX * 2.2) * (w / 2 - r * 0.72),
			dy = y - h / 2 - clamp1(lookY * 2.2) * Math.max(0, h / 2 - r * 0.72)
		ctx.save()
		ctx.beginPath()
		ctx.arc(x, y, r, 0, Math.PI * 2)
		ctx.clip()
		ctx.imageSmoothingQuality = 'high'
		const f = focusPull.v,
			mid = clamp((1 - f) * 2)
		ctx.globalAlpha = pic.v
		ctx.fillStyle = '#000' // nothing of the sky shows through the picture
		ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
		ctx.globalAlpha = pic.v * 0.35
		ctx.drawImage(layers[2], x - (iw * kb) / 2, y - (ih * kb) / 2, iw * kb, ih * kb)
		ctx.globalAlpha = pic.v * clamp(f * 3)
		ctx.drawImage(layers[0], dx, dy, w, h)
		if (mid > 0) {
			ctx.globalAlpha = pic.v * mid * clamp(f * 3)
			ctx.drawImage(layers[1], dx, dy, w, h)
		}
		ctx.restore()
	}
	const clamp1 = (v) => Math.max(-1, Math.min(1, v))

	function writeGlance(p) {
		$('gName').textContent = p.name
		$('gLine').textContent = p.line
		const list = $('gList')
		list.innerHTML = ''
		p.glance.forEach((g) => {
			const li = document.createElement('li')
			li.textContent = g
			list.appendChild(li)
		})
		$('gMeta').textContent = p.stack.join(' · ')
		$('gMeta').style.whiteSpace = 'pre-line'
		;['gName', 'gLine', 'gMeta'].forEach((id) => {
			$(id).dataset.split = ''
		})
	}

	const TEXT_AT = 0.62 // the panel text starts at this point of the zoom-in (it settles at 1.0)
	function openLens(p) {
		if (mode !== 'sky') return
		focus = p
		mode = 'toLens'
		details.v = 1
		details.to = 1
		details.moving = false
		setHover(p, false)
		loadShot(p)
		setHash(p.id)
		nameEl.classList.add('dim')
		corner(false)
		sideEl.classList.add('dim')
		setNavPlace(p.name)
		pbtns.forEach((b) => b.classList.remove('on'))
		// Anchor the camera on the star itself. Now zooming scales the sky around the star,
		// and moving just glides the star to the lens. Both run on the same curve, so they stay in sync.
		cam.jump(anchoredHome(p))
		cam.set(lensCam(p), CAMERA_MS, CAMERA_EASE)
		lens.set(1, CAMERA_MS, CAMERA_EASE)
		setTimeout(
			() => {
				writeGlance(p)
				glanceEl.classList.add('on')
				riseIn(glanceParts(), 0)
			},
			D(CAMERA_MS * TEXT_AT)
		)
		setTimeout(
			() => {
				mode = 'lens'
				$('seeMore').focus({ preventScroll: true })
			},
			D(CAMERA_MS * 0.8)
		)
	}
	function closeLens() {
		if (mode !== 'lens') return
		typingToken++
		mode = 'toSky'
		setHash('')
		pic.set(0, 260, easeOutCubic)
		const outMs = riseOut(glanceParts())
		setTimeout(() => glanceEl.classList.remove('on'), D(outMs))
		cam.set(anchoredHome(focus), CAMERA_MS, CAMERA_EASE)
		lens.set(0, CAMERA_MS, CAMERA_EASE)
		setNavPlace('projects')
		setTimeout(
			() => {
				cam.jump(HOME_CAM)
				mode = 'sky'
				nameEl.classList.remove('dim')
				corner(true)
				riseIn([...nameParts(), ...cornerBtns], 0)
				showSide(120)
				navEl.classList.add('on')
				pbtns.forEach((b) => b.classList.add('on'))
				const i = PROJECTS.indexOf(focus)
				if (i >= 0) pbtns[i].focus({ preventScroll: true })
				focus = null
				if (pendingGo) {
					const g = pendingGo
					pendingGo = null
					go(g)
				} // a pick made in the telescope or on a page
			},
			D(CAMERA_MS + 50)
		)
	}

	// the project page: five pieces of the star, five things worth knowing, all from the case study's own frontmatter
	function buildPage(p) {
		const secs = p.sections
			.map((s) => {
				const n = p.stack.length
				const spectrum = s.spectrum
					? '<div class="spectrum" aria-hidden="true">' +
						p.stack
							.map(
								(_, k) =>
									'<span class="ln" style="left:' +
									(12 + (76 * k) / Math.max(1, n - 1)) +
									'%"></span>'
							)
							.join('') +
						'</div>'
					: ''
				const body = s.p ? '<p class="body">' + esc(s.p) + '</p>' : ''
				const list = s.list
					? '<ul class="p-list">' + s.list.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>'
					: ''
				const shot = s.shot
					? '<div class="p-shot" data-unit><img class="keep" src="' +
						esc(p.shot.src) +
						'" alt="' +
						esc(p.shot.alt) +
						'" width="' +
						p.shot.width +
						'" height="' +
						p.shot.height +
						'"></div>'
					: ''
				return (
					'<li class="sec"><span class="node" aria-hidden="true"><i></i></span><div><h2>' +
					esc(s.h) +
					'</h2>' +
					body +
					list +
					spectrum +
					shot +
					'</div></li>'
				)
			})
			.join('')
		const links = p.links
			.map(
				(l) =>
					'<a class="btn line" href="' +
					esc(l.url) +
					'" target="_blank" rel="noopener noreferrer">' +
					esc(l.label) +
					'</a>'
			)
			.join('')
		pageEl.innerHTML =
			'<div class="page-inner">' +
			'<div class="page-top"><button class="btn line" type="button" data-act="back">back to the star</button>' +
			'<button class="btn line" type="button" data-act="sky">back to the sky</button></div>' +
			'<h1 class="p-title" id="pTitle">' +
			esc(p.name) +
			'</h1>' +
			'<p class="p-lede">' +
			esc(p.line) +
			'</p>' +
			'<ol class="sections"><li class="spine" aria-hidden="true"></li>' +
			secs +
			'</ol>' +
			'<div class="p-foot"><a class="btn solid" data-fly href="' +
			esc(p.href) +
			'">read the case study</a>' +
			links +
			'</div>' +
			'</div>'
		pageEl
			.querySelectorAll('[data-act]')
			.forEach((b) => b.addEventListener('click', () => closePage(b.dataset.act === 'sky')))
	}

	function layoutSpine() {
		const list = pageEl.querySelector('.sections'),
			spine = pageEl.querySelector('.spine')
		if (!list || !spine) return
		const base = list.getBoundingClientRect().top
		const cs = [...list.querySelectorAll('.node')].map((n) => {
			const r = n.getBoundingClientRect()
			return r.top + r.height / 2 - base
		})
		if (cs.length < 2) return
		const top = cs[0],
			len = cs[cs.length - 1] - cs[0],
			GAP = 18 // ring radius 12 + 6 px of air
		spine.style.top = top + 'px'
		spine.style.height = len + 'px'
		const stops = []
		cs.forEach((c) => {
			const y = c - top
			stops.push(
				'#000 ' + Math.max(0, y - GAP) + 'px',
				'transparent ' + Math.max(0, y - GAP) + 'px',
				'transparent ' + (y + GAP) + 'px',
				'#000 ' + (y + GAP) + 'px'
			)
		})
		const m = 'linear-gradient(to bottom, ' + stops.join(', ') + ')'
		spine.style.webkitMaskImage = m
		spine.style.maskImage = m
	}
	window.addEventListener('resize', () => {
		if (mode === 'page') layoutSpine()
	})
	function seeMore() {
		if (mode !== 'lens') return
		typingToken++
		buildPage(focus)
		// lay the page out invisibly, then find where each section's star will sit
		pageEl.scrollTop = 0
		pageEl.classList.add('measure')
		targets = Array.from(pageEl.querySelectorAll('.node')).map((n) => {
			const r = n.getBoundingClientRect()
			const cy = r.top + r.height / 2
			return { x: r.left + r.width / 2, y: cy < H + 40 ? cy : H + 60 }
		})
		layoutSpine()
		pageEl.classList.remove('measure')
		mode = 'splitting'
		// Everything starts at once: the panel leaves, the components launch one after another
		// (each launch kicks the telescope smaller), and the page fades in while they are still flying.
		// 1) the panel's lines sink away quickly, and the telescope's details go with them
		const outMs = riseOut(glanceParts())
		setTimeout(() => glanceEl.classList.remove('on'), D(outMs))
		details.set(0, 180, easeOutCubic)
		pic.set(0, 180, easeOutCubic)
		// 2) while the pieces fly, nothing else is on screen: only the star, one ring and the streaks
		startFx('split')
		pageDim.set(1, 1100, easeInOutCubic)
		pageEl.classList.add('arriving')
		// 3) the page's text rises while the pieces are making their long, soft landing
		// the last piece is within ~4 px and barely moving at 78% of its flight: that is "in place"
		const n = focus.sections.length
		const inPlace = fx.start[n - 1] + fx.dur * 0.78
		pageEl.classList.remove('drawn')
		setTimeout(() => {
			pageEl.classList.add('on', 'drawn')
			// blocks: the header, then each section (number, heading, text, spectrum), then the footer
			const q = (root, sel) => [...root.querySelectorAll(sel)]
			const blocks = [q(pageEl, '.page-top .btn, .p-title, .p-lede')]
			q(pageEl, '.sec').forEach((sec) =>
				blocks.push(q(sec, 'h2, p.body, .p-list li, .spectrum, .p-shot'))
			)
			blocks.push(q(pageEl, '.p-foot .btn'))
			riseBlocks(blocks, 0)
		}, D(inPlace))
		const end = fxEnd()
		setTimeout(() => {
			// NO hand-over: the page's own markers stay hidden and the canvas keeps drawing the very
			// same dots, following the page as it scrolls (two renderers never draw the same dot)
			mode = 'page'
			fx = null
			const first = pageEl.querySelector('[data-act="back"]')
			if (first) first.focus({ preventScroll: true })
		}, D(end))
	}
	function closePage(toSky) {
		if (mode !== 'page') return
		// measure from where the reader scrolled to, so the stars fly back from the right places
		targets = Array.from(pageEl.querySelectorAll('.node')).map((n) => {
			const r = n.getBoundingClientRect()
			const cy = r.top + r.height / 2
			return { x: r.left + r.width / 2, y: cy < -40 ? -60 : cy > H + 40 ? H + 60 : cy }
		})
		mode = 'merging'
		// Everything starts at once: the page fades and blurs away while the stars are already
		// flying home. Each one that lands hits the star and pushes the telescope open a little more.
		pageEl.classList.add('arriving')
		pageEl.classList.remove('on')
		startFx('merge')
		details.set(0, 1, easeOutCubic)
		pageDim.set(0, 1200, easeInOutCubic)
		const end = fxEnd()
		if (!toSky) {
			// the hits are over and the telescope is easing down: reveal its details during that settle
			const settleAt = fx.c + Z0 * SIGMA
			setTimeout(() => details.set(1, D(end - settleAt), easeInOutCubic), D(settleAt))
			setTimeout(
				() => {
					glanceEl.classList.add('on')
					riseIn(glanceParts(), 0)
				},
				D(settleAt + 120)
			)
		}
		setTimeout(
			() => {
				pageEl.classList.remove('arriving')
				mode = 'lens'
				fx = null
				if (toSky) {
					closeLens()
					return
				}
				$('seeMore').focus({ preventScroll: true })
			},
			D(end + 20)
		)
	}

	// ---- split / merge choreography ----
	// The hits follow a tight bell curve: sparse at the start, densest in the middle, sparse at the end.
	// The telescope opens on the SAME bell (its opening speed IS the bell), so every hit lands
	// exactly as the ring passes another equal step of its way open. One motion, not five.
	const SPLIT_EASE = bezier(0.2, 0.7, 0.2, 1) // launches hard, lands softly on the page
	const MERGE_EASE = bezier(0.55, 0, 0.9, 0.45) // accelerates all the way in, so it lands with impact
	const SIGMA = 120 // width of the bell in ms: smaller = tighter peak
	const Z0 = 2.3 // how far out on the bell the motion starts and ends
	// the long settle: the bell does most of the opening, then a slow ease-out carries the last part
	const BELL_SHARE = 0.8 // how much of the opening the hits do
	const TAIL_MS = 1150 // length of the settle (it starts a little before the peak)
	const TAIL_EASE = bezier(0.3, 0, 0.1, 1) // starts at zero speed, so it blends in, then eases down long
	function erf(x) {
		const sg = Math.sign(x)
		x = Math.abs(x)
		const t = 1 / (1 + 0.3275911 * x)
		const y =
			1 -
			((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
				t *
				Math.exp(-x * x)
		return sg * y
	}
	const Phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2))
	const bellP = (z) => clamp((Phi(z) - Phi(-Z0)) / (Phi(Z0) - Phi(-Z0))) // 0..1 progress along the bell
	function bellInv(p) {
		let lo = -Z0,
			hi = Z0
		for (let k = 0; k < 40; k++) {
			const m = (lo + hi) / 2
			if (bellP(m) < p) lo = m
			else hi = m
		}
		return (lo + hi) / 2
	}
	let fx = null
	const impacts = [] // brightness flicks on the star
	function startFx(kind) {
		const n = focus.sections.length
		const dur = kind === 'split' ? 1050 : 760
		// each hit (merge) or launch (split) sits at an equal step of the bell
		const zs = Array.from({ length: n }, (_, i) => bellInv((i + 0.5) / n))
		const c = kind === 'merge' ? dur + Z0 * SIGMA : Z0 * SIGMA // the bell's peak, ms after start
		const hit = zs.map((z) => c + z * SIGMA)
		const start = kind === 'merge' ? hit.map((h) => h - dur) : hit.slice()
		const strong = zs.map((z) => 0.55 + 0.45 * Math.exp((-z * z) / 2)) // strongest in the middle
		fx = {
			kind,
			t0: performance.now(),
			dur,
			c,
			hit,
			start,
			strong,
			fired: new Array(n).fill(false),
			tailStart: c - SIGMA
		}
		if (RM) {
			fx.c = 0
			fx.dur = 1
			fx.hit = fx.hit.map(() => 0)
			fx.start = fx.start.map(() => 0)
		}
	}
	function fxEnd() {
		const bellEnd = fx.kind === 'merge' ? fx.tailStart + TAIL_MS : fx.c + Z0 * SIGMA
		return Math.max(bellEnd, ...fx.start.map((t) => t + fx.dur))
	}
	// how open the telescope is right now: 0 = nothing, 1 = fully open
	function openAmount(now) {
		if (!fx) return mode === 'page' ? 0 : 1
		if (RM) return fx.kind === 'merge' ? 1 : 0
		const p = bellP((now - fx.t0 - fx.c) / SIGMA)
		if (fx.kind !== 'merge') return 1 - p
		const tail = TAIL_EASE(clamp((now - fx.t0 - fx.tailStart) / TAIL_MS))
		return BELL_SHARE * p + (1 - BELL_SHARE) * tail
	}
	function fxProgress(i, now) {
		if (!fx) return mode === 'page' || mode === 'splitting' ? 1 : 0
		const raw = clamp((now - fx.t0 - fx.start[i]) / fx.dur)
		// 0 = at the star, 1 = at the page
		return fx.kind === 'split' ? SPLIT_EASE(raw) : 1 - MERGE_EASE(raw)
	}
	function fxEvents(now) {
		if (!fx) return
		for (let i = 0; i < fx.hit.length; i++) {
			if (fx.fired[i] || now < fx.t0 + fx.hit[i]) continue
			fx.fired[i] = true
			impacts.push({ t: now, strong: fx.kind === 'merge' ? fx.strong[i] : fx.strong[i] * 0.5 })
		}
	}

	// the gate opens to any key, click, tap or scroll, and by itself after a few seconds; it is shown once per visit
	const anyStart = (e) => {
		if (mode === 'intro' && !(e && e.target.closest && e.target.closest('a'))) start()
	}
	window.addEventListener('wheel', anyStart, { passive: true })
	window.addEventListener('pointerup', anyStart)
	window.addEventListener('keydown', (e) => {
		if (!['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) anyStart(e)
	})
	startBtn.addEventListener('click', start)
	riseIn([startBtn], 400) // the very first text on screen
	hit.addEventListener('click', start)
	replayBtn.addEventListener('click', replay)
	$('seeMore').addEventListener('click', seeMore)
	$('closeLens').addEventListener('click', closeLens)
	window.addEventListener('keydown', (e) => {
		if (e.key !== 'Escape') return
		if (navIsOpen) {
			nf.sup = true
			closeNav()
			return
		}
		if (mode === 'page') closePage(false)
		else if (mode === 'lens') closeLens()
		else if (mode === 'work' || mode === 'about' || mode === 'writing') go('projects')
	})

	// ======================= the menu, work and about =======================
	const workEl = $('work'),
		aboutEl = $('about')
	stageEl.prepend(nameEl, sideEl) // the name and the side block slide with the sky
	const WORK_EASE = bezier(0.85, 0, 0.15, 1),
		WORK_MS = 1600 // heavy ease-in-out
	const WORK_PEAK = (() => {
		let m = 0
		for (let i = 1; i < 100; i++) {
			const q = i / 100
			m = Math.max(m, (WORK_EASE(q + 0.005) - WORK_EASE(q - 0.005)) / 0.01)
		}
		return m
	})()
	const ABOUT_MS = 2000
	let place = 'projects'

	const workParts = () => []
	const aboutRight = () => [
		...$('abRight').querySelectorAll(
			'.ab-avatar, .ab-name, .ab-role, .ab-pill, .ab-lead, .ab-bio, .ab-k, .ab-edu, .ab-link'
		)
	]
	const aboutLeft = () => [...$('abLeft').querySelectorAll('.ab-k, .ab-icons, .ab-build, .ab-dots')]
	// split the hidden pages' text now, so nothing shows before it rises
	;[...workParts(), ...aboutRight(), ...aboutLeft()].forEach((el) => {
		if (!el.hasAttribute('data-unit')) splitWords(el)
		else wrapUnit(el)
	})

	// ---- the menu: a floating island, after ke1ev.dev's (timings and sources in docs/14) ----
	// Every moving part (size, radius, press, each word, the marker's two edges, its pop, the place word)
	// is a "motion". By default each one moves on ONE no-bounce curve (NAV_EASE over NAV_MS) and all of a
	// move's parts start together. With --nav-spring: 1 on .nav they use ke1ev's springs and stagger instead.
	const navToggle = $('navToggle'),
		navHome = $('navHome'),
		navCrumb = $('navCrumb'),
		navRow = $('navRow'),
		navSlot = $('navSlot'),
		navCaret = $('navCaret')
	const navLinksWrap = navEl.querySelector('.nav-links'),
		navLinks = [...navEl.querySelectorAll('.nav-it')]
	const NAV_KEYS = navLinks.map((b) => b.dataset.go),
		NAV_WORDS = navLinks.map((b) => b.textContent.trim())
	const NAV_SPRING = parseFloat(getComputedStyle(navEl).getPropertyValue('--nav-spring')) > 0
	const NAV_MS = 650,
		NAV_EASE = bezier(0.2, 0.9, 0.1, 1),
		NAV_PRESS_MS = 100
	// ke1ev's spring presets (stiffness, damping ratio; mass 1)
	const NAV_KE1EV = {
		wide: [380, 0.58],
		tall: [380, 0.72],
		tuck: [520, 0.8],
		press: [900, 0.9],
		release: [500, 0.6],
		word: [320, 0.62],
		lean: [240, 0.7],
		gone: [1200, 1],
		vanish: [4000, 1],
		pop: [420, 0.45],
		lead: [520, 0.75],
		trail: [220, 0.85],
		fly: [360, 0.72],
		roll: [420, 0.9]
	}
	// the spring gain: --nav-spring-gain on .nav, or ?spring=N in the page's address (read once; invalid values are ignored).
	// Each spring's overshoot (its first peak past the target) is multiplied by the gain, capped at 60%, and the damping
	// ratio that gives that overshoot is solved for. Stiffness is unchanged, so the timing stays ke1ev's. Springs with no
	// overshoot (damping 1) stay as they are. 1 = ke1ev's exact numbers.
	const NAV_GAIN = (() => {
		let g = parseFloat(getComputedStyle(navEl).getPropertyValue('--nav-spring-gain'))
		try {
			const q = new URLSearchParams(location.search).get('spring')
			if (q !== null && q.trim() !== '' && Number.isFinite(Number(q))) g = Number(q)
		} catch {
			/* not available here */
		}
		return Number.isFinite(g) ? Math.min(Math.max(g, 0), 5) : 1
	})()
	const NAV_OS_MAX = 0.6
	const navGain = ([k, z]) => {
		if (NAV_GAIN === 1 || z >= 1) return [k, z]
		const os = Math.min(Math.exp((-Math.PI * z) / Math.sqrt(1 - z * z)) * NAV_GAIN, NAV_OS_MAX)
		if (os < 1e-6) return [k, 1]
		const L = -Math.log(os)
		return [k, L / Math.sqrt(Math.PI * Math.PI + L * L)]
	}
	const NAV_SPRINGS = Object.fromEntries(
		Object.entries(NAV_KE1EV).map(([name, s]) => [name, navGain(s)])
	)
	const navActive = new Set()
	function motion(v) {
		const m = {
			v,
			to: v,
			vel: 0,
			from: v,
			t0: 0,
			dur: NAV_MS,
			k: 0,
			z: 1,
			spring: false,
			set(to, feel) {
				if (RM) {
					m.jump(to)
					return
				}
				if (to === m.to && navActive.has(m)) return // already heading there: keep the curve unbroken
				m.to = to
				if (NAV_SPRING) {
					;[m.k, m.z] = NAV_SPRINGS[feel]
					m.spring = true
				} else {
					m.spring = false
					m.from = m.v
					m.t0 = performance.now()
					m.dur = feel === 'press' || feel === 'release' ? NAV_PRESS_MS : NAV_MS
				}
				if (m.v !== to || m.vel) navActive.add(m)
			},
			jump(to) {
				m.v = m.to = m.from = to
				m.vel = 0
				navActive.delete(m)
				navDirty = true
			}
		}
		return m
	}
	const nm = {
		w: motion(0),
		h: motion(36),
		r: motion(18),
		s: motion(1),
		slot: motion(0),
		lx: motion(0),
		ly: motion(0),
		words: NAV_KEYS.map(() => motion(0)),
		left: motion(0),
		right: motion(0),
		pop: motion(0),
		enter: motion(1)
	}
	const geo = { closedW: 0, openW: 0, closedH: 36, openH: 72, rowW: 0 }
	let navDirty = true,
		navLast = 0
	function navTick(now) {
		const dt = Math.min(Math.max(now - navLast, 0), 64) / 1000
		navLast = now
		navWatchMoves()
		if (navActive.size) {
			const t = performance.now()
			for (const m of navActive) {
				let done
				if (m.spring) {
					// the same integrator as ke1ev: semi-implicit Euler in 1/240 s steps
					const c = 2 * m.z * Math.sqrt(m.k),
						n = Math.max(1, Math.ceil(dt * 240)),
						h = dt / n
					for (let i = 0; i < n; i++) {
						m.vel += (-m.k * (m.v - m.to) - c * m.vel) * h
						m.v += m.vel * h
					}
					done = Math.abs(m.v - m.to) < 0.001 && Math.abs(m.vel) < 0.01
					if (done) {
						m.v = m.to
						m.vel = 0
					}
				} else {
					const q = clamp((t - m.t0) / m.dur)
					m.v = m.from + (m.to - m.from) * NAV_EASE(q)
					done = q >= 1
				}
				if (done) navActive.delete(m)
			}
			navDirty = true
		}
		if (navDirty) {
			navDirty = false
			navPaint()
		}
	}
	function navPaint() {
		const s = navEl.style
		s.setProperty('--iw', Math.round(nm.w.v) + 'px')
		s.setProperty('--ih', nm.h.v.toFixed(2) + 'px')
		s.setProperty('--ir', nm.r.v.toFixed(2) + 'px')
		s.setProperty('--is', nm.s.v.toFixed(4))
		s.setProperty('--lx', nm.lx.v.toFixed(2) + 'px')
		s.setProperty('--ly', nm.ly.v.toFixed(2) + 'px')
		nm.words.forEach((m, i) => s.setProperty('--p' + i, m.v.toFixed(4)))
		navSlot.style.width = nm.slot.v.toFixed(2) + 'px'
		const span = geo.openW - geo.closedW
		navCaret.style.transform =
			span > 0
				? 'rotate(' + (clamp((nm.w.v - geo.closedW) / span) * 180).toFixed(2) + 'deg)'
				: navIsOpen
					? 'rotate(180deg)'
					: ''
		// the marker (ke1ev's geometry): it grows in with its pop and is kept inside the island's rounded edge.
		// ke1ev lets its height overshoot by up to 12%; that limit is part of the overshoot, so it scales with the gain
		const e = Math.max(0, nm.pop.v),
			n = e > 1 ? e : clamp((e - 0.2) / 0.8),
			k = Math.max(n, 0.9)
		const l = Math.max(0, nm.right.v - nm.left.v) * Math.min(k, 1),
			u = navMk.height * Math.min(k, 1 + 0.12 * (NAV_SPRING ? NAV_GAIN : 1))
		const mid = (lo, a, b) => (a > b ? (a + b) / 2 : Math.min(Math.max(lo, a), b))
		const d = nm.w.v / 2 - 10 - l / 2,
			cx = mid((nm.left.v + nm.right.v) / 2, geo.rowW / 2 - d, geo.rowW / 2 + d)
		const cy = mid(navMk.top + navMk.height / 2, u / 2, nm.h.v - geo.closedH - 10 - u / 2)
		const r = navRow.style
		r.setProperty('--mx', (cx - l / 2).toFixed(2) + 'px')
		r.setProperty('--mw', l.toFixed(2) + 'px')
		r.setProperty('--my', (cy - u / 2).toFixed(2) + 'px')
		r.setProperty('--mh', u.toFixed(2) + 'px')
		r.setProperty('--mi', clamp(n / 0.8).toFixed(4))
		// the place word: the new one rises into the slot (or flies up from the link that was picked), the old one sinks
		const q = nm.enter.v,
			a = 1 - q,
			now = navSlot.querySelector('.nav-word:not(.nav-was)')
		if (now) {
			now.style.transform =
				'translate(' + (navEnter.dx * a).toFixed(2) + 'px, ' + (navEnter.dy * a).toFixed(2) + 'px)'
			now.style.opacity = navEnter.fade ? clamp((q - 0.6) / 0.4).toFixed(3) : ''
		}
		navSlot.querySelectorAll('.nav-was').forEach((w) => {
			if (q >= 1 && !navActive.has(nm.enter)) {
				w.remove()
				return
			}
			w.style.transform = 'translateY(' + (10 * q).toFixed(2) + 'px)'
			w.style.opacity = clamp(1 - 1.6 * q).toFixed(3)
		})
	}
	// sizes: closed = the crumb plus 22px each side; open = the wider of the crumb and the row of places
	function navMeasure() {
		const rest = navCrumb.offsetWidth - navSlot.offsetWidth
		geo.closedW = Math.ceil(rest + nm.slot.to + 44)
		geo.rowW = navRow.offsetWidth
		geo.openW = Math.max(geo.closedW, geo.rowW)
		geo.closedH = 36
		geo.openH = 36 + navRow.offsetHeight
	}
	function navRefit() {
		navMeasure()
		if (navIsOpen) {
			nm.w.set(geo.openW, 'wide')
			nm.h.set(geo.openH, 'tall')
		} else {
			nm.w.set(geo.closedW, 'tuck')
			nm.h.set(geo.closedH, 'tuck')
			nm.r.set(geo.closedH / 2, 'tuck')
		}
		navDirty = true
	}
	function navWordWidth() {
		const w = navSlot.querySelector('.nav-word:not(.nav-was)')
		return w ? w.offsetWidth : 0
	}
	function navLabel() {
		navToggle.setAttribute(
			'aria-label',
			'where you are: ' + navHere + '. ' + (navIsOpen ? 'hide' : 'show') + ' pages'
		)
	}

	// ---- where you are ----
	let navHere = 'projects',
		navEnter = { dx: 0, dy: 10, fade: true },
		navPicked = null
	function navPlaceNow(word) {
		navSlot.querySelectorAll('.nav-was').forEach((w) => w.remove())
		const w = navSlot.querySelector('.nav-word')
		w.textContent = word
		w.style.transform = ''
		w.style.opacity = ''
		navHere = word
		navLabel()
		nm.enter.jump(1)
		nm.slot.jump(navWordWidth())
		navMeasure()
		if (!navIsOpen) {
			nm.w.jump(geo.closedW)
			nm.h.jump(geo.closedH)
			nm.r.jump(geo.closedH / 2)
		}
		navDirty = true
	}
	function setNavPlace(word) {
		if (word === navHere) return
		navSlot.querySelectorAll('.nav-was').forEach((w) => w.remove())
		const old = navSlot.querySelector('.nav-word')
		old.classList.add('nav-was')
		old.setAttribute('aria-hidden', 'true')
		const neu = document.createElement('span')
		neu.className = 'nav-word'
		neu.textContent = word
		navSlot.appendChild(neu)
		navHere = word
		navLabel()
		navEnter = { dx: 0, dy: 10, fade: true }
		const pick = navPicked
		navPicked = null
		if (pick && pick.word === word && performance.now() - pick.at < 1000) {
			// fly up from the link that was picked
			const r = neu.getBoundingClientRect()
			navEnter = { dx: pick.x - r.left, dy: pick.y - r.top, fade: false }
		}
		nm.enter.jump(0)
		nm.enter.set(1, navEnter.fade ? 'roll' : 'fly')
		nm.slot.set(neu.offsetWidth, 'tuck')
		navRefit()
	}

	// ---- the marker ----
	let navMk = { top: 0, height: 0 },
		navHover = null,
		navFocus = null
	function navCurIdx() {
		const i = NAV_KEYS.indexOf(place)
		return i < 0 ? null : i
	}
	function navMarkerAt() {
		return navHover ?? navFocus ?? navCurIdx()
	}
	function navAim(i, instant) {
		const b = navLinks[i]
		if (!b) return
		navMk = { top: b.offsetTop, height: b.offsetHeight }
		const a = b.offsetLeft,
			z = a + b.offsetWidth
		if (instant || nm.pop.v < 0.05) {
			nm.left.jump(a)
			nm.right.jump(z)
			return
		}
		const toRight = a > nm.left.to // the leading edge moves first, the trailing one follows (one curve when not springy)
		nm.left.set(a, toRight ? 'trail' : 'lead')
		nm.right.set(z, toRight ? 'lead' : 'trail')
	}
	function navAimNow(instant) {
		const i = navMarkerAt()
		if (i === null) {
			nm.pop.set(0, 'vanish')
			return
		}
		navAim(i, instant)
		if (navIsOpen && nm.pop.to === 0 && !navTimers.length) {
			if (instant) nm.pop.jump(1)
			else nm.pop.set(1, 'pop')
		}
	}
	function setCur() {
		navLinks.forEach((b, i) => {
			b.classList.toggle('cur', i === navCurIdx())
			if (i === navCurIdx()) b.setAttribute('aria-current', 'page')
			else b.removeAttribute('aria-current')
		})
		navAimNow()
	}

	// ---- open and close ----
	// open while hovered (fine pointers), keyboard-focused or clicked open; never while the camera is moving
	let navIsOpen = false,
		navTimers = [],
		navCloseDelay = 0
	const nf = { hov: false, foc: false, clk: false, sup: false, armed: true, hint: false }
	const navLater = (ms, fn) => {
		if (!NAV_SPRING || RM || ms <= 0) {
			fn()
			return
		} // the no-bounce version starts everything together
		const t = setTimeout(() => {
			navTimers = navTimers.filter((x) => x !== t)
			fn()
		}, ms)
		navTimers.push(t)
	}
	function navMoving() {
		return !(
			mode === 'writing' ||
			mode === 'sky' ||
			mode === 'lens' ||
			mode === 'page' ||
			mode === 'work' ||
			mode === 'about'
		)
	}
	function navSync() {
		const want =
			navEl.classList.contains('on') &&
			!navMoving() &&
			!nf.sup &&
			(nf.hov || nf.foc || nf.clk || nf.hint)
		if (want === navIsOpen) return
		navIsOpen = want
		navEl.classList.toggle('open', want)
		navToggle.setAttribute('aria-expanded', String(want))
		navLinksWrap.inert = !want
		navLabel()
		navTimers.forEach(clearTimeout)
		navTimers = []
		navMeasure()
		if (want) {
			navLean(0, 0)
			nm.w.set(geo.openW, 'wide')
			navLater(30, () => {
				nm.h.set(geo.openH, 'tall')
				nm.r.set(22, 'tall')
			})
			const mid = (NAV_KEYS.length - 1) / 2
			nm.words.forEach((m, i) => navLater(90 + 40 * Math.abs(i - mid), () => m.set(1, 'word')))
			navAimNow()
			navLater(170, () => {
				if (navMarkerAt() !== null) nm.pop.set(1, 'pop')
			})
		} else {
			nm.pop.set(0, 'vanish')
			nm.words.forEach((m) => m.set(0, 'gone'))
			const g = navCloseDelay
			navCloseDelay = 0
			navLater(g, () => {
				nm.h.set(geo.closedH, 'tuck')
				nm.r.set(geo.closedH / 2, 'tuck')
				nm.w.set(geo.closedW, 'tuck')
			})
		}
	}
	let navWasMoving = true
	function navWatchMoves() {
		const mv = navMoving()
		if (mv && !navWasMoving) {
			nf.hov = false
			nf.armed = false
			clearTimeout(navHoverTimer)
			navHintEnd()
			navSepNow()
		}
		if (mv !== navWasMoving) {
			navWasMoving = mv
			navSync()
			if (!mv) navArrive()
		}
	}
	function closeNav() {
		nf.hov = nf.foc = nf.clk = false
		navHintEnd()
		navSync()
	}

	// ---- ke1ev's arrival hint: after each arrival the island opens by itself, to show where you can go ----
	// On the sky (ke1ev's home): 3 s after the first arrival, 1.4 s after later ones (0 with reduced motion).
	// Elsewhere: after 1.2 s; on the telescope, the project page and work only for a mouse (as ke1ev's pages
	// other than projects and about). It stays open until Esc, the toggle, a pick or the next move; away from
	// the sky a scroll also closes it. Before the first one, the separator grows from a dot into the slash.
	let navHintTimer = 0,
		navSepTimer = 0,
		navSeen = false,
		navSepWaiting = false
	function navHintEnd() {
		clearTimeout(navHintTimer)
		document.removeEventListener('scroll', navHintScroll, true)
		if (nf.hint) {
			nf.hint = false
			navSync()
		}
	}
	function navHintScroll() {
		navHintEnd()
	}
	// a move that starts before the separator's intro starts it at once, so the dot is never left behind
	function navSepNow() {
		if (navSepWaiting && navSepTimer) {
			clearTimeout(navSepTimer)
			navSepTimer = 0
			navSepIntro()
		}
	}
	function navArrive() {
		if (!navEl.classList.contains('on')) return
		const home = mode === 'sky'
		if (!home && mode !== 'about' && !navFine.matches) return
		const t = home ? (navSeen ? (RM ? 0 : 1400) : 3000) : 1200
		if (navSepWaiting && !navSepTimer)
			navSepTimer = setTimeout(
				() => {
					navSepTimer = 0
					navSepIntro()
				},
				Math.max(0, t - 1000)
			)
		clearTimeout(navHintTimer)
		navHintTimer = setTimeout(() => {
			navSeen = true
			nf.hint = true
			navSync()
			if (!home)
				document.addEventListener('scroll', navHintScroll, { capture: true, passive: true })
		}, t)
	}
	const navSep = $('navSep')
	function navSepIntro() {
		if (!navSepWaiting) return
		navSepWaiting = false
		navSep.classList.remove('dot')
		navSep.classList.add('morph')
	}
	// the separator is a dot from page load until its intro (once per page load; with reduced motion it is just the slash)
	if (!RM) {
		navSepWaiting = true
		navSep.classList.add('dot')
	}

	// the lean: the closed island leans toward a mouse, up to 8px, fading out 160px from its edge
	function navLean(x, y) {
		nm.lx.set(x, 'lean')
		nm.ly.set(y, 'lean')
	}
	const navEdgeDist = (x, y, b) =>
		Math.hypot(Math.max(Math.abs(x) - b.width / 2, 0), Math.max(Math.abs(y) - b.height / 2, 0))

	// hover: within 20px of the island opens it; leaving closes it 120 ms later
	let navHoverTimer = 0
	const navFine = window.matchMedia ? window.matchMedia('(pointer: fine)') : { matches: true }
	window.addEventListener(
		'pointermove',
		(e) => {
			if (e.pointerType !== 'mouse' || !navEl.classList.contains('on')) return
			const b = navEl.getBoundingClientRect()
			const u = e.clientX - (b.left + b.width / 2),
				c = e.clientY - (b.top + b.height / 2)
			const near = navEdgeDist(u + nm.lx.v, c + nm.ly.v, b) <= 20 // measured from where the island sits without its lean
			if (!near) {
				nf.armed = true
				if (nf.sup && !nf.clk && !nf.foc) nf.sup = false
			}
			if (near && nf.armed && navFine.matches && !navMoving()) {
				if (!nf.hov) {
					nf.hov = true
					clearTimeout(navHoverTimer)
					navSync()
				}
			} else if (nf.hov) {
				nf.hov = false
				clearTimeout(navHoverTimer)
				navHoverTimer = setTimeout(navSync, 120)
			}
			if (!navFine.matches || navIsOpen) return
			const f = 8 * Math.max(0, 1 - navEdgeDist(u, c, b) / 160),
				p = Math.hypot(u, c) || 1
			navLean((u / p) * f, (c / p) * f)
		},
		{ passive: true }
	)
	document.documentElement.addEventListener('pointerleave', () => {
		navLean(0, 0)
		if (nf.hov) {
			nf.hov = false
			navHoverTimer = setTimeout(navSync, 120)
		}
	})

	navEl.addEventListener('focusin', (e) => {
		if (e.target.matches(':focus-visible')) {
			nf.foc = true
			navSync()
		}
	})
	navEl.addEventListener('focusout', (e) => {
		if (!navEl.contains(e.relatedTarget)) {
			nf.foc = false
			nf.sup = false
			navSync()
		}
	})
	document.addEventListener('pointerdown', (e) => {
		if (nf.clk && !navEl.contains(e.target)) {
			nf.clk = false
			navSync()
		}
	})
	navEl.addEventListener('keydown', (e) => {
		if (e.key === 'Escape' && navIsOpen) {
			e.stopPropagation()
			nf.clk = false
			nf.sup = true
			navHintEnd()
			navSync()
			navToggle.focus()
		}
	})

	// press: the island gives a little (ke1ev's .96) and lets go; never more than 100 ms to respond
	const navPress = () => nm.s.set(0.96, 'press'),
		navRelease = () => nm.s.set(1, 'release')
	;[navHome, navToggle].forEach((b) => {
		b.addEventListener('pointerdown', navPress)
		;['pointerup', 'pointercancel', 'pointerleave'].forEach((t) =>
			b.addEventListener(t, navRelease)
		)
	})
	navToggle.addEventListener('click', () => {
		const was = navIsOpen
		nf.clk = !was
		if (was) {
			nf.hov = false
			nf.foc = false
			navHintEnd()
		}
		nf.sup = was
		navSync()
	})
	navToggle.addEventListener('keydown', (e) => {
		if (e.key === 'ArrowDown' && navIsOpen) {
			e.preventDefault()
			navLinks[navCurIdx() ?? 0].focus()
		}
	})
	navHome.addEventListener('click', () => go('projects'))
	navEl.querySelector('.nav-list').addEventListener('keydown', (e) => {
		const i = navLinks.indexOf(document.activeElement),
			n = navLinks.length
		const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: n - 1 }[e.key]
		if (i < 0 || j === undefined) return
		e.preventDefault()
		navLinks[(j + n) % n].focus()
	})
	navEl.querySelector('.nav-list').addEventListener('pointerleave', () => {
		navHover = null
		navAimNow()
	})
	navLinks.forEach((b, i) => {
		b.addEventListener('pointerenter', (e) => {
			if (e.pointerType === 'mouse') {
				navHover = i
				navAimNow()
			}
		})
		b.addEventListener('focus', (e) => {
			navFocus = i
			navAimNow(e.target.matches(':focus-visible') && nm.pop.v < 0.05)
		})
		b.addEventListener('blur', () => {
			navFocus = null
			navAimNow()
		})
		b.addEventListener('pointerdown', () => {
			navAim(i)
			nm.pop.set(0.86, 'press')
		})
		;['pointerup', 'pointercancel'].forEach((t) =>
			b.addEventListener(t, () => nm.pop.set(1, 'release'))
		)
		b.addEventListener('click', (e) => {
			const r = b.querySelector('.nav-w').getBoundingClientRect()
			navPicked = { word: NAV_WORDS[i], x: r.left, y: r.top, at: performance.now() }
			navCloseDelay = 50
			nf.clk = false
			navHintEnd()
			if (e.detail === 0) {
				nf.foc = false
				nf.sup = true
				navToggle.focus({ preventScroll: true })
			} else if (navEl.contains(document.activeElement)) document.activeElement.blur()
			go(NAV_KEYS[i])
			navSync()
		})
	})
	window.addEventListener('resize', navRefit)
	if (document.fonts && document.fonts.ready)
		document.fonts.ready.then(() => {
			navPlaceNow(navHere)
			resize()
		})
	navLinksWrap.inert = true
	navPlaceNow('projects')

	var pendingGo = null
	function go(target) {
		// from the telescope or a project page: back to the sky first, then on to the pick
		if (mode === 'lens' || mode === 'page') {
			pendingGo = target === 'projects' ? null : target
			if (mode === 'page') closePage(true)
			else closeLens()
			return
		}
		if (
			target === place ||
			!(mode === 'sky' || mode === 'work' || mode === 'about' || mode === 'writing')
		)
			return
		if (place === 'work') {
			fromWork(() => enter(target))
			return
		}
		if (place === 'about') {
			fromAbout(() => enter(target))
			return
		}
		if (place === 'writing') {
			fromWriting(() => enter(target))
			return
		}
		enter(target)
	}
	function enter(target) {
		if (target === 'work') toWork()
		else if (target === 'about') toAbout()
		else if (target === 'writing') toWriting()
	}
	function leaveSky() {
		if (pbtns.includes(document.activeElement)) document.activeElement.blur()
		pbtns.forEach((b) => b.classList.remove('on'))
		PROJECTS.forEach((p) => setHover(p, false))
		corner(false)
	}
	function enterSky() {
		pbtns.forEach((b) => b.classList.add('on'))
		corner(true)
	}

	// ---- work: the whole page slides sideways on one heavy curve; the text writes in as it settles ----
	function toWork() {
		mode = 'toWork'
		leaveSky()
		place = 'work'
		setHash('contact')
		setCur()
		setNavPlace('work with me')
		pan.set(W, WORK_MS, WORK_EASE)
		fcEnter()
		setTimeout(() => {
			mode = 'work'
		}, D(WORK_MS))
	}
	function fromWork(cb) {
		mode = 'fromWork'
		place = 'projects'
		setHash('')
		setCur()
		setNavPlace('projects')
		const out = fcLeave()
		setTimeout(() => pan.set(0, WORK_MS, WORK_EASE), D(out * 0.5))
		setTimeout(
			() => {
				mode = 'sky'
				enterSky()
				if (cb) cb()
			},
			D(out * 0.5 + WORK_MS + 20)
		)
	}

	// ======================= work with me: the flight check =======================
	// A line-art rocket in 3D, drawn like the poster: thin lines, a few rings, no shading.
	// Five questions = five checks. Each check flies the camera to a part of the rocket
	// (zoom + spin + tilt on the one shared curve), sweeps a scan ring over it and calls it "go".
	// The last button launches: countdown, ignition, lift-off, white, and the star system is born again.
	const LUBDHAK_MAIL = DATA.email
	const rkCanvas = $('rk'),
		rk = rkCanvas.getContext('2d')
	let rkW = 1,
		rkH = 1,
		rkDpr = 1,
		rkDirty = false
	function rkResize() {
		rkDpr = Math.min(2, window.devicePixelRatio || 1)
		rkW = window.innerWidth
		rkH = window.innerHeight
		rkCanvas.width = Math.round(rkW * rkDpr)
		rkCanvas.height = Math.round(rkH * rkDpr)
	}
	rkResize()
	window.addEventListener('resize', rkResize)
	const rkNarrow = () => rkW < 900
	const rkBase = () =>
		(rkNarrow() ? Math.min(0.4 * rkH, 0.8 * rkW) : Math.min(0.68 * rkH, 0.42 * rkW)) / 4.9 // px per rocket unit
	const easeInCubic = (t) => t * t * t

	// ---- the model: a body of revolution (r, y, isEdge) + fins + porthole ----
	const PROF = [
		[0.34, -0.55, 1],
		[0.315, -0.44],
		[0.275, -0.32],
		[0.23, -0.2],
		[0.19, -0.1],
		[0.16, -0.03, 1],
		[0.2, 0],
		[0.38, 0, 1],
		[0.5, 0.28, 1]
	]
	for (let y = 0.5; y < 3.0; y += 0.25)
		PROF.push([0.5, +y.toFixed(2), Math.abs(y - 1.5) < 0.01 ? 1 : 0])
	PROF.push([0.5, 1.62, 1])
	PROF.sort((a, b) => a[1] - b[1] || 0)
	PROF.push([0.5, 3.0, 1])
	;(function () {
		// tangent ogive nose
		const R = 0.5,
			Lh = 1.45,
			rho = (R * R + Lh * Lh) / (2 * R)
		for (let i = 1; i <= 14; i++) {
			const s = i / 14
			PROF.push([Math.max(0, Math.sqrt(rho * rho - Lh * s * (Lh * s)) - (rho - R)), 3.0 + Lh * s])
		}
	})()
	// keep the profile in order along its length (bell -> base -> body -> tip)
	const PROF_BODY0 = PROF.findIndex((p) => p[1] === 0.28)
	const THROAT = 5
	const FIN = [
		[0.5, 1.15],
		[1.12, 0.12],
		[1.12, -0.38],
		[0.4, 0.04],
		[0.5, 0.28]
	]
	const FIN_ANG = [Math.PI / 6, (Math.PI * 5) / 6, (Math.PI * 3) / 2]
	const SEAMS = [Math.PI / 4, (Math.PI * 3) / 4, (Math.PI * 5) / 4, (Math.PI * 7) / 4]
	const PORT = { ang: 0, y: 3.28 }
	const RN = 64,
		SINS = [],
		COSS = []
	for (let k = 0; k < RN; k++) {
		SINS.push(Math.sin((k / RN) * Math.PI * 2))
		COSS.push(Math.cos((k / RN) * Math.PI * 2))
	}
	const RLUT = (() => {
		// outer radius of the whole body (bell included) every 0.01 in y
		const t = []
		for (let i = 0; i <= 500; i++) {
			const y = -0.55 + i * 0.01
			let r = 0
			for (let j = 0; j < PROF.length - 1; j++) {
				const [r0, y0] = PROF[j],
					[r1, y1] = PROF[j + 1]
				if (y1 !== y0 && y >= Math.min(y0, y1) && y <= Math.max(y0, y1))
					r = Math.max(r, lerp(r0, r1, (y - y0) / (y1 - y0)))
			}
			t.push(r)
		}
		return t
	})()
	const radAt = (y) => (y < -0.55 || y > 4.45 ? 0 : RLUT[Math.round((y + 0.55) * 100)])
	function inFin(q, y) {
		// point (radial q, height y) inside the fin outline?
		let inside = false
		for (let i = 0, j = FIN.length - 1; i < FIN.length; j = i++) {
			const [qi, yi] = FIN[i],
				[qj, yj] = FIN[j]
			if (yi > y !== yj > y && q < ((qj - qi) * (y - yi)) / (yj - yi) + qi) inside = !inside
		}
		return inside
	}
	function rAt(y) {
		// body radius at height y (outer skin, ignoring the bell)
		let r = 0
		for (let i = PROF_BODY0 - 2; i < PROF.length - 1; i++) {
			const [r0, y0] = PROF[i],
				[r1, y1] = PROF[i + 1]
			if (y >= Math.min(y0, y1) && y <= Math.max(y0, y1) && y1 !== y0)
				r = Math.max(r, lerp(r0, r1, (y - y0) / (y1 - y0)))
		}
		return r || 0.5
	}

	// ---- the parts the checks visit ----
	const PARTS = [
		{
			name: 'payload',
			y0: 3.0,
			y1: 4.38,
			cam: { fy: 3.6, yaw: 0.9, pitch: 0.55, roll: -0.3, zoom: 2.3 }
		},
		{
			name: 'fuel',
			y0: 0.35,
			y1: 3.0,
			cam: { fy: 1.75, yaw: -0.05, pitch: -0.1, roll: 0.5, zoom: 1.3 }
		},
		{
			name: 'fins',
			y0: -0.36,
			y1: 1.12,
			rad: 1.18,
			cam: { fy: 0.3, yaw: 0.8, pitch: 0.45, roll: -0.2, zoom: 1.9 }
		},
		{
			name: 'engine',
			y0: -0.55,
			y1: 0.02,
			cam: { fy: -0.25, yaw: -0.2, pitch: -1.0, roll: 0.3, zoom: 2.5 }
		},
		{
			name: 'crew',
			y0: 3.1,
			y1: 3.46,
			cam: { fy: 3.28, fz: 0.49, yaw: 0, pitch: 0.04, roll: 0, zoom: 3.4 }
		}
	]
	const RK_MS = 1700
	const rkc = {
		fx: new Tween(0),
		fy: new Tween(1.9),
		fz: new Tween(0),
		yaw: new Tween(0.5),
		pitch: new Tween(0.2),
		roll: new Tween(0),
		zl: new Tween(0),
		ax: new Tween(0.72),
		ay: new Tween(0.5)
	}
	const maskK = new Tween(1) // fades the rocket away under the form
	function anchorFor(launch) {
		return rkNarrow()
			? { ax: 0.5, ay: launch ? 0.56 : 0.27 }
			: { ax: launch ? 0.5 : 0.71, ay: launch ? 0.56 : 0.5 }
	}
	function poseFor(i, from) {
		const c = PARTS[i].cam,
			y = from == null ? rkc.yaw.v : from
		const TAU = Math.PI * 2
		const yaw = c.yaw + TAU * Math.round((y - c.yaw) / TAU) // the same angle, reached the short way round
		return Object.assign(
			{ fx: 0, fy: c.fy, fz: c.fz || 0, yaw, pitch: c.pitch, roll: c.roll, zoom: c.zoom },
			anchorFor(false)
		)
	}
	function rkSet(c, dur, ease) {
		;['fx', 'fy', 'fz', 'yaw', 'pitch', 'roll', 'ax', 'ay'].forEach((k) =>
			rkc[k].set(c[k], dur, ease || CAMERA_EASE)
		)
		rkc.zl.set(Math.log(c.zoom), dur, ease || CAMERA_EASE)
	}
	function rkJump(c) {
		;['fx', 'fy', 'fz', 'yaw', 'pitch', 'roll', 'ax', 'ay'].forEach((k) => {
			const t = rkc[k]
			t.v = t.from = t.to = c[k]
			t.moving = false
		})
		const t = rkc.zl
		t.v = t.from = t.to = Math.log(c.zoom)
		t.moving = false
	}

	// ---- projection: rotate about the focus (yaw, pitch, roll), then perspective; the camera dollies in as it zooms ----
	function makeView(c, base) {
		const cy = Math.cos(c.yaw),
			sy = Math.sin(c.yaw),
			cp = Math.cos(c.pitch),
			sp = Math.sin(c.pitch),
			cr = Math.cos(c.roll),
			sr = Math.sin(c.roll)
		const dist = 9 / Math.pow(c.zoom, 0.5),
			scale = base * c.zoom
		const rot = (x, y, z) => {
			const X = x * cy + z * sy,
				Z = -x * sy + z * cy
			const Y2 = y * cp - Z * sp,
				Z2 = y * sp + Z * cp
			return [X * cr - Y2 * sr, X * sr + Y2 * cr, Z2]
		}
		return {
			dist,
			n: rot,
			v: (x, y, z) => rot(x - c.fx, y - c.fy, z - c.fz),
			p: (v) => {
				const d = dist - v[2]
				if (d < 0.25) return null
				const k = dist / d
				return [c.ax + v[0] * scale * k, c.ay - v[1] * scale * k]
			},
			face: (n, v) => n[0] * -v[0] + n[1] * -v[1] + n[2] * (dist - v[2]), // > 0: this surface faces the camera
			inv: (v) => {
				// view space -> model space
				const X = v[0] * cr + v[1] * sr,
					Y2 = -v[0] * sr + v[1] * cr
				const y = Y2 * cp + v[2] * sp,
					Z = -Y2 * sp + v[2] * cp
				return [X * cy - Z * sy + c.fx, y + c.fy, X * sy + Z * cy + c.fz]
			}
		}
	}
	const LN = (a) => 'rgba(232,232,228,' + Math.max(0, Math.min(1, a)).toFixed(3) + ')'
	function path(pts, close) {
		rk.beginPath()
		let pen = false
		for (const p of pts) {
			if (!p) {
				pen = false
				continue
			}
			if (!pen) {
				rk.moveTo(p[0], p[1])
				pen = true
			} else rk.lineTo(p[0], p[1])
		}
		if (close) rk.closePath()
	}

	// ---- launch state ----
	let launching = null,
		smoke = [],
		lastSmoke = 0
	const SPEED = Array.from({ length: 18 }, (_, i) => {
		const r = mulberry32(31 + i)
		return { x: r() * 2 - 1, y: r(), l: 0.5 + r() * 0.8 }
	})
	function launchState(now) {
		if (!launching) return null
		const t = now - launching.t0
		const liftP = clamp((t - 4300) / 2600)
		const lift = 30 * easeInCubic(liftP)
		const vel = (30 * 3 * liftP * liftP) / 2.6 // units per second
		const ign = clamp((t - 3600) / 260)
		if (t > 3600 && t < 6100 && now - lastSmoke > 110) {
			smoke.push(now)
			lastSmoke = now
		}
		return {
			t,
			lift,
			vel,
			ign,
			liftP,
			camLift: 0.5 * lift,
			pitchAdd: -0.3 * easeInCubic(liftP),
			zoomMul: 1 - 0.12 * liftP,
			shake: t > 3600 && t < 6600 ? (0.5 + 1.4 * clamp((t - 3600) / 600)) * (1 - 0.6 * liftP) : 0,
			fade: 1 - clamp((t - 6200) / 800)
		}
	}

	// ---- the scan ring that checks a part ----
	let scan = null
	function startScan(i) {
		const now = performance.now()
		scan = { i, t0: now }
	}

	// ---- draw one frame of the rocket ----
	function rkFrame(now) {
		Object.keys(rkc).forEach((k) => rkc[k].update(now))
		maskK.update(now)
		rk.setTransform(rkDpr, 0, 0, rkDpr, 0, 0)
		rk.clearRect(0, 0, rkW, rkH)
		rkDirty = true
		const L = launchState(now)
		const fade = L ? L.fade : 1
		const base = rkBase()
		const c = {
			fx: rkc.fx.v,
			fy: rkc.fy.v + (L ? L.camLift : 0),
			fz: rkc.fz.v,
			yaw: rkc.yaw.v + (RM ? 0 : 0.1 * Math.sin(now / 2600)),
			pitch: rkc.pitch.v + (L ? L.pitchAdd : 0),
			roll: rkc.roll.v,
			zoom: Math.exp(rkc.zl.v) * (L ? L.zoomMul : 1),
			ax: rkc.ax.v * rkW,
			ay: rkc.ay.v * rkH
		}
		const V = makeView(c, base)
		const lift = L ? L.lift : 0

		// ---- what hides what: a ray from the camera to each point of a line, tested against the body and the fins ----
		const camM = V.inv([0, 0, V.dist])
		const finHit = (P, skip) => {
			const dx = P[0] - camM[0],
				dy = P[1] - camM[1],
				dz = P[2] - camM[2]
			for (let j = 0; j < FIN_ANG.length; j++) {
				if (j === skip) continue
				const a = FIN_ANG[j],
					nx = Math.cos(a),
					nz = -Math.sin(a),
					den = nx * dx + nz * dz
				if (Math.abs(den) < 1e-9) continue
				const t = -(nx * camM[0] + nz * camM[2]) / den
				if (t <= 0 || (1 - t) * Math.hypot(dx, dy, dz) < 0.012) continue // not the point's own spot
				const hx = camM[0] + t * dx,
					hz = camM[2] + t * dz,
					q = hx * Math.sin(a) + hz * Math.cos(a),
					hy = camM[1] + t * dy - lift
				if (q > radAt(hy) + 0.012 && inFin(q, hy)) return true // only the part of the fin outside the body can hide anything
			}
			return false
		}
		const bodyHit = (P) => {
			const ax = camM[0],
				az = camM[2],
				bx = P[0] - ax,
				bz = P[2] - az,
				by = P[1] - camM[1]
			const len = Math.hypot(bx, by, bz) || 1,
				tEnd = 1 - 0.06 / len // stop just short of the point itself
			const A = bx * bx + bz * bz,
				B = 2 * (ax * bx + az * bz),
				C = ax * ax + az * az - 0.36 // the cylinder r = 0.6 around the axis
			const disc = B * B - 4 * A * C
			if (A < 1e-12 || disc <= 0) return false
			const sq = Math.sqrt(disc),
				t0 = Math.max(0, (-B - sq) / (2 * A)),
				t1 = Math.min(tEnd, (-B + sq) / (2 * A))
			if (t1 <= t0) return false
			for (let i = 0; i <= 28; i++) {
				const t = t0 + ((t1 - t0) * i) / 28,
					x = ax + bx * t,
					z = az + bz * t,
					y = camM[1] + by * t - lift
				if (x * x + z * z < radAt(y) * radAt(y)) return true
			}
			return false
		}
		// blur from the speed of the shared curve, like the sky
		let blur = 0
		if (rkc.yaw.moving && !RM) {
			const p = clamp((now - rkc.yaw.t0) / rkc.yaw.dur)
			blur =
				((CAMERA_EASE(Math.min(1, p + 0.005)) - CAMERA_EASE(Math.max(0, p - 0.005))) /
					0.01 /
					EASE_PEAK) *
				1.6
		}
		if (L && L.vel > 4) blur = Math.max(blur, Math.min(1.4, (L.vel - 4) * 0.06))
		const bf = 'blur(' + (blur > 0.05 ? blur : 0).toFixed(2) + 'px)' // never switched off: no layer churn
		if (rkCanvas.style.filter !== bf) rkCanvas.style.filter = bf

		// ground: two pad rings, the outer one dashed, like the orbits; fades in close-ups and from below
		const gy = -0.62
		const gA = clamp(1.7 - 0.45 * c.zoom) * clamp(1 + (c.pitch + 0.3) * 3) * fade
		if (gA > 0.01) {
			rk.lineWidth = 0.8
			;[
				[1.45, 0.42, null],
				[2.3, 0.3, [3, 6]]
			].forEach(([R, a, dash]) => {
				const pts = []
				for (let k = 0; k <= RN; k++) {
					const P = [R * SINS[k % RN], gy, R * COSS[k % RN]]
					pts.push(finHit(P, -1) ? null : V.p(V.v(P[0], P[1], P[2])))
				}
				rk.setLineDash(dash || [])
				rk.strokeStyle = LN(a * gA)
				path(pts)
				rk.stroke()
			})
			rk.setLineDash([])
			rk.strokeStyle = LN(0.35 * gA) // twelve ticks on the inner ring
			for (let k = 0; k < 12; k++) {
				const s = Math.sin((k / 12) * Math.PI * 2),
					co = Math.cos((k / 12) * Math.PI * 2)
				path([V.p(V.v(1.45 * s, gy, 1.45 * co)), V.p(V.v(1.62 * s, gy, 1.62 * co))])
				rk.stroke()
			}
		}

		// shake (screen space) for everything that is the rocket
		rk.save()
		if (L && L.shake)
			rk.translate((Math.random() - 0.5) * L.shake * 2, (Math.random() - 0.5) * L.shake * 2)

		// smoke rings on the pad, exhaust trail, flame
		if (L) {
			smoke = smoke.filter((s0) => now - s0 < 1700)
			smoke.forEach((s0) => {
				const a = (now - s0) / 1700,
					R = 0.45 + 2.9 * easeOutCubic(a)
				const pts = []
				for (let k = 0; k <= RN; k++)
					pts.push(V.p(V.v(R * SINS[k % RN], gy + 0.05 + 0.25 * a, R * COSS[k % RN])))
				rk.lineWidth = 0.8
				rk.strokeStyle = LN(0.55 * (1 - a) * L.ign * fade)
				path(pts)
				rk.stroke()
			})
			if (L.lift > 0.02) {
				// the dashed exhaust trail: the site's moving dashes
				const a = V.p(V.v(0, -0.6 + lift, 0)),
					b = V.p(V.v(0, gy, 0))
				if (a && b) {
					rk.setLineDash([5, 7])
					rk.lineDashOffset = -now * 0.12
					rk.strokeStyle = LN(0.5 * fade)
					rk.lineWidth = 0.9
					path([a, b])
					rk.stroke()
					rk.setLineDash([])
				}
			}
			if (L.ign > 0) {
				// flame: three nested teardrop outlines that flicker
				const e0 = V.v(0, -0.55 + lift, 0),
					e1 = V.v(0, -1.55 + lift, 0)
				const p0 = V.p(e0),
					p1 = V.p(e1)
				if (p0 && p1) {
					let dx = p1[0] - p0[0],
						dy = p1[1] - p0[1]
					const unit = Math.hypot(dx, dy) || 1
					dx /= unit
					dy /= unit
					const nx = -dy,
						ny = dx
					;[1, 0.66, 0.36].forEach((s, j) => {
						const len =
							unit *
							(0.7 + 0.5 * L.ign + Math.min(1.6, L.vel * 0.08)) *
							s *
							(0.88 + Math.random() * 0.24)
						const w = 0.3 * base * c.zoom * s
						rk.beginPath()
						rk.moveTo(p0[0] + nx * w, p0[1] + ny * w)
						rk.quadraticCurveTo(
							p0[0] + nx * w * 1.15 + dx * len * 0.45,
							p0[1] + ny * w * 1.15 + dy * len * 0.45,
							p0[0] + dx * len,
							p0[1] + dy * len
						)
						rk.quadraticCurveTo(
							p0[0] - nx * w * 1.15 + dx * len * 0.45,
							p0[1] - ny * w * 1.15 + dy * len * 0.45,
							p0[0] - nx * w,
							p0[1] - ny * w
						)
						rk.strokeStyle = LN((0.9 - j * 0.2) * L.ign * fade)
						rk.lineWidth = 1
						rk.stroke()
					})
				}
			}
		}

		// rings of the body, in view space and on screen
		const NR = PROF.length,
			RV = [],
			RS = []
		for (let j = 0; j < NR; j++) {
			const [r, y] = PROF[j],
				vs = [],
				ss = []
			for (let k = 0; k < RN; k++) {
				const v = V.v(r * SINS[k], y + lift, r * COSS[k])
				vs.push(v)
				ss.push(V.p(v))
			}
			RV.push(vs)
			RS.push(ss)
		}
		// which way each band faces, per angle
		const BF = []
		for (let b = 0; b < NR - 1; b++) {
			const [r0, y0] = PROF[b],
				[r1, y1] = PROF[b + 1]
			const tr = r1 - r0,
				ty = y1 - y0,
				tl = Math.hypot(tr, ty) || 1,
				nr = ty / tl,
				na = -tr / tl
			const fs = []
			for (let k = 0; k < RN; k++) {
				const n = V.n(nr * SINS[k], na, nr * COSS[k]),
					p0 = RV[b][k],
					p1 = RV[b + 1][k]
				fs.push(V.face(n, [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2]))
			}
			BF.push(fs)
		}
		// silhouette: where a band turns from facing us to facing away
		const sil = []
		for (let b = 0; b < NR - 1; b++) {
			const fs = BF[b],
				cross = [],
				r0 = PROF[b][0],
				r1 = PROF[b + 1][0],
				y0 = PROF[b][1],
				y1 = PROF[b + 1][1]
			for (let k = 0; k < RN; k++) {
				const f0 = fs[k],
					f1 = fs[(k + 1) % RN]
				if (f0 > 0 !== f1 > 0) {
					const t = f0 / (f0 - f1),
						a0 = RS[b][k],
						a1 = RS[b][(k + 1) % RN],
						b0 = RS[b + 1][k],
						b1 = RS[b + 1][(k + 1) % RN]
					const th = ((k + t) / RN) * Math.PI * 2,
						rm = (r0 + r1) / 2
					if (a0 && a1 && b0 && b1)
						cross.push([
							[lerp(a0[0], a1[0], t), lerp(a0[1], a1[1], t)],
							[lerp(b0[0], b1[0], t), lerp(b0[1], b1[1], t)],
							[rm * Math.sin(th), (y0 + y1) / 2 + lift, rm * Math.cos(th)]
						])
				}
			}
			sil.push(cross)
		}
		const axisV = (y) => V.v(0, y + lift, 0)
		const up = V.n(0, 1, 0),
			exitC = V.v(0, -0.55 + lift, 0)
		const camSide = -exitC[0] * up[0] + -exitC[1] * up[1] + (V.dist - exitC[2]) * up[2]
		const belowK = clamp(-camSide / (0.12 * V.dist)) // 0 above the nozzle -> 1 well below: we see into the bell

		const drawFin = (ang, j) => {
			const s = Math.sin(ang),
				co = Math.cos(ang),
				pts = []
			for (let e = 0; e < FIN.length; e++) {
				const [q0, y0] = FIN[e],
					[q1, y1] = FIN[(e + 1) % FIN.length]
				const n = Math.max(4, Math.ceil(Math.hypot(q1 - q0, y1 - y0) * 36))
				for (let i = 0; i <= n; i++) {
					if (i === n && e < FIN.length - 1) continue
					const q = lerp(q0, q1, i / n),
						y = lerp(y0, y1, i / n),
						P = [q * s, y + lift, q * co]
					pts.push(bodyHit(P) || finHit(P, j) ? null : V.p(V.v(P[0], P[1], P[2])))
				}
			}
			rk.strokeStyle = LN(0.92 * fade)
			rk.lineWidth = 1
			path(pts)
			rk.stroke()
		}

		// fill the body so what is behind it stays hidden: every ring's disc + every band between silhouettes
		rk.fillStyle = '#000'
		rk.beginPath()
		RS.forEach((ss) => {
			if (ss.some((p) => !p)) return
			rk.moveTo(ss[0][0], ss[0][1])
			for (let k = 1; k < RN; k++) rk.lineTo(ss[k][0], ss[k][1])
			rk.closePath()
		})
		rk.fill()
		sil.forEach((cross) => {
			if (cross.length !== 2) return
			rk.beginPath()
			rk.moveTo(cross[0][0][0], cross[0][0][1])
			rk.lineTo(cross[0][1][0], cross[0][1][1])
			rk.lineTo(cross[1][1][0], cross[1][1][1])
			rk.lineTo(cross[1][0][0], cross[1][0][1])
			rk.closePath()
			rk.fill()
		})

		// outline
		rk.strokeStyle = LN(0.95 * fade)
		rk.lineWidth = 1.1
		rk.beginPath()
		sil.forEach((cross) =>
			cross.forEach(([a, b, m]) => {
				if (finHit(m, -1)) return
				rk.moveTo(a[0], a[1])
				rk.lineTo(b[0], b[1])
			})
		)
		for (let i = 0; i < sil.length - 1; i++)
			if (sil[i].length === 2 && sil[i + 1].length === 2 && PROF[i + 1][1] >= 0.28)
				sil[i].forEach(([, b, m]) => {
					const n = sil[i + 1]
						.map(([a]) => a)
						.reduce((p, q) =>
							Math.hypot(q[0] - b[0], q[1] - b[1]) < Math.hypot(p[0] - b[0], p[1] - b[1]) ? q : p
						)
					if (Math.hypot(n[0] - b[0], n[1] - b[1]) < 0.12 * base * c.zoom && !finHit(m, -1)) {
						rk.moveTo(b[0], b[1])
						rk.lineTo(n[0], n[1])
					}
				})
		rk.stroke()
		// edge rings: the visible part only
		rk.lineWidth = 0.9
		rk.strokeStyle = LN(0.85 * fade)
		PROF.forEach((pr, j) => {
			if (!pr[2]) return
			const pts = [],
				hid = []
			for (let k = 0; k <= RN; k++) {
				const kk = k % RN
				const vis = (j > 0 && BF[j - 1][kk] > 0) || (j < NR - 1 && BF[j][kk] > 0)
				const behindFin = finHit([pr[0] * SINS[kk], pr[1] + lift, pr[0] * COSS[kk]], -1)
				pts.push(vis && !behindFin ? RS[j][kk] : null)
				hid.push(vis || behindFin ? null : RS[j][kk])
			}
			path(pts)
			rk.stroke()
			if (j === 0 && belowK > 0) {
				rk.strokeStyle = LN(0.85 * belowK * fade)
				path(hid)
				rk.stroke()
				rk.strokeStyle = LN(0.85 * fade)
			}
		})
		// looking into the engine bell: the throat and a few lines down its inside, fading in
		if (belowK > 0) {
			rk.strokeStyle = LN(0.6 * belowK * fade)
			path(RS[THROAT].concat([RS[THROAT][0]]))
			rk.stroke()
			rk.strokeStyle = LN(0.3 * belowK * fade)
			for (let k = 0; k < RN; k += 8) {
				path([RS[0][k], RS[THROAT][k]])
				rk.stroke()
			}
		}
		// four faint seams down the body: they show the spin
		rk.lineWidth = 0.8
		rk.strokeStyle = LN(0.38 * fade)
		SEAMS.forEach((ang) => {
			const s = Math.sin(ang),
				co = Math.cos(ang),
				n = V.n(s, 0, co),
				pts = []
			for (let y = 0.3; y <= 3.001; y += 0.09) {
				const P = [0.5 * s, y + lift, 0.5 * co],
					v = V.v(P[0], P[1], P[2])
				pts.push(V.face(n, v) > 0 && !finHit(P, -1) ? V.p(v) : null)
			}
			path(pts)
			rk.stroke()
		})
		// the porthole, with one tiny dot inside: the crew (you)
		{
			const s = Math.sin(PORT.ang),
				co = Math.cos(PORT.ang),
				r = rAt(PORT.y) + 0.004
			const cv = V.v(r * s, PORT.y + lift, r * co),
				n = V.n(s, 0, co)
			;[0.15, 0.105].forEach((rr, j) => {
				const pts = []
				for (let k = 0; k <= 40; k++) {
					const a = (k / 40) * Math.PI * 2,
						ex = Math.cos(a) * rr,
						ey = Math.sin(a) * rr
					const px = r * s + ex * co,
						pz = r * co - ex * s,
						pl = Math.hypot(px, pz) || 1
					const v = V.v(px, PORT.y + ey + lift, pz)
					pts.push(V.face(V.n(px / pl, 0, pz / pl), v) > 0 ? V.p(v) : null)
				}
				rk.strokeStyle = LN((j ? 0.7 : 0.95) * fade)
				rk.lineWidth = j ? 0.8 : 1
				path(pts)
				rk.stroke()
			})
			const fk = clamp(V.face(n, cv) / (0.25 * V.dist)) // the crew dot fades at the edge
			const cp = V.p(cv)
			if (cp && fk > 0) {
				rk.fillStyle = LN(0.95 * fk * fade)
				rk.beginPath()
				rk.arc(cp[0], cp[1], Math.max(1.2, 0.022 * base * c.zoom), 0, Math.PI * 2)
				rk.fill()
			}
		}
		const tip = V.p(V.v(0, 4.45 + lift, 0))
		if (tip) {
			rk.fillStyle = LN(0.9 * fade)
			rk.beginPath()
			rk.arc(tip[0], tip[1], 1.4, 0, Math.PI * 2)
			rk.fill()
		}
		FIN_ANG.forEach((ang, j) => drawFin(ang, j))
		rk.restore()

		// the scan: one ring sweeps along the part, then it is called "go"
		if (scan) {
			const P = PARTS[scan.i],
				p = (now - scan.t0) / D(820)
			if (p >= 1) scan = null
			else {
				const y = lerp(P.y0, P.y1, easeInOutCubic(clamp(p))),
					R = (P.rad || rAt(y)) * 1.08 + 0.05,
					a = Math.sin(Math.PI * clamp(p))
				const ax0 = axisV(y),
					front = [],
					back = []
				for (let k = 0; k <= RN; k++) {
					const v = V.v(R * SINS[k % RN], y + lift, R * COSS[k % RN]),
						sp = V.p(v),
						f = v[2] >= ax0[2]
					front.push(f ? sp : null)
					back.push(f ? null : sp)
				}
				rk.lineWidth = 1.1
				rk.strokeStyle = LN(0.95 * a)
				path(front)
				rk.stroke()
				rk.setLineDash([2, 4])
				rk.lineWidth = 0.8
				rk.strokeStyle = LN(0.4 * a)
				path(back)
				rk.stroke()
				rk.setLineDash([])
			}
		}
		// speed lines once it is really going
		if (L && L.vel > 3 && fade > 0) {
			const k = clamp((L.vel - 3) / 10) * fade
			rk.lineWidth = 0.8
			SPEED.forEach((s0) => {
				const x = c.ax + s0.x * base * 3.2,
					len = s0.l * Math.min(220, L.vel * base * 0.06)
				const y = ((s0.y * (rkH + 300) + now * L.vel * 0.06) % (rkH + 300)) - 150
				rk.strokeStyle = LN(0.28 * k)
				path([
					[x, y],
					[x, y + len]
				])
				rk.stroke()
			})
		}

		// the form side stays clear: the rocket fades out under the text
		if (maskK.v > 0.001) {
			rk.globalCompositeOperation = 'destination-out'
			const g = rkNarrow()
				? rk.createLinearGradient(0, rkH * 0.55, 0, rkH * 0.46)
				: rk.createLinearGradient(rkW * 0.45, 0, rkW * 0.56, 0)
			g.addColorStop(0, 'rgba(0,0,0,' + maskK.v + ')')
			g.addColorStop(1, 'rgba(0,0,0,0)')
			rk.fillStyle = g
			if (rkNarrow()) rk.fillRect(0, rkH * 0.46, rkW, rkH * 0.54)
			else rk.fillRect(0, 0, rkW * 0.56, rkH)
			if (rkNarrow()) {
				// and under the menu and the kicker at the top
				const g2 = rk.createLinearGradient(0, 0, 0, 120)
				g2.addColorStop(0, 'rgba(0,0,0,' + maskK.v + ')')
				g2.addColorStop(0.7, 'rgba(0,0,0,' + 0.85 * maskK.v + ')')
				g2.addColorStop(1, 'rgba(0,0,0,0)')
				rk.fillStyle = g2
				rk.fillRect(0, 0, rkW, 120)
			}
			rk.globalCompositeOperation = 'source-over'
		}
	}
	function rkIdle() {
		if (rkDirty) {
			rk.setTransform(1, 0, 0, 1, 0, 0)
			rk.clearRect(0, 0, rkCanvas.width, rkCanvas.height)
			rkDirty = false
			if (rkCanvas.style.filter) rkCanvas.style.filter = ''
		}
	}

	// ======================= the questions =======================
	const fcList = $('fcList'),
		fcStage = $('fcStage'),
		fcKick = $('fcKick'),
		fcCount = $('fcCount')
	const FC_STEPS = ['what for', 'the details', 'when', 'your note', 'you']
	const FC_NAME = '',
		FC_MAIL = ''
	const fc = {
		cur: 0,
		reached: 0,
		ans: [null, null, null, null, null],
		label: [null, null, null, null, null],
		name: FC_NAME,
		email: FC_MAIL,
		busy: false,
		entered: false
	}
	const GLYPH = {
		hire: '<svg viewBox="0 0 120 70" fill="none" stroke="currentColor" stroke-width="1"><circle cx="60" cy="35" r="10"/><ellipse cx="60" cy="35" rx="44" ry="13" transform="rotate(-14 60 35)"/><circle cx="101" cy="25" r="3" fill="currentColor" stroke="none"/><circle cx="60" cy="35" r="2" fill="currentColor" stroke="none"/></svg>',
		site: '<svg viewBox="0 0 120 70" fill="none" stroke="currentColor" stroke-width="1"><rect x="27" y="8" width="66" height="52" rx="5"/><line x1="27" y1="18" x2="93" y2="18"/><circle cx="33" cy="13" r="1.3" fill="currentColor" stroke="none"/><circle cx="38" cy="13" r="1.3" fill="currentColor" stroke="none"/><circle cx="60" cy="40" r="6"/><ellipse cx="60" cy="40" rx="20" ry="7" transform="rotate(-14 60 40)"/></svg>'
	}
	function rowsHTML() {
		fcList.innerHTML = FC_STEPS.map(
			(t, i) =>
				'<li><button type="button" class="fc-row" data-unit data-i="' +
				i +
				'"><i class="fc-mk"></i><span class="fc-n">' +
				(i + 1) +
				'</span><span class="fc-t">' +
				t +
				'</span></button></li>'
		).join('')
		fcList
			.querySelectorAll('.fc-row')
			.forEach((b) => b.addEventListener('click', () => backTo(+b.dataset.i)))
		updateRows()
	}
	function updateRows() {
		fcList.querySelectorAll('.fc-row').forEach((b, i) => {
			const done = fc.ans[i] != null
			b.classList.toggle('cur', i === fc.cur && !launching)
			b.classList.toggle('done', done)
			b.disabled = !(done || i <= fc.reached) || i === fc.cur
		})
	}
	const esc = (s) =>
		String(s).replace(
			/[&<>"]/g,
			(ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]
		)
	function pills(opts, sel) {
		return (
			'<div class="fc-pills">' +
			opts
				.map(
					(o) =>
						'<button type="button" class="btn line fc-opt' +
						(sel === o ? ' sel' : '') +
						'" data-v="' +
						esc(o) +
						'">' +
						esc(o) +
						'</button>'
				)
				.join('') +
			'</div>'
		)
	}
	function renderStep(i) {
		const a = fc.ans,
			step = '<p class="fc-step">check ' + (i + 1) + ' of 5</p>'
		let h = step
		if (i === 0) {
			h +=
				'<p class="fc-q">what you wanna do?</p><div class="fc-cards">' +
				[
					['hire', 'i wanna hire you'],
					['site', 'i want a website']
				]
					.map(
						([k, t]) =>
							'<button type="button" class="fc-card fc-opt' +
							(a[0] === t ? ' sel' : '') +
							'" data-unit data-v="' +
							t +
							'">' +
							GLYPH[k] +
							'<span>' +
							t +
							'</span></button>'
					)
					.join('') +
				'</div>' +
				pills(['fix or move my site', 'something else'], a[0])
		} else if (i === 1) {
			if (a[0] === 'i wanna hire you')
				h +=
					'<p class="fc-q">what kind of work?</p>' +
					pills(['full-time', 'contract', 'freelance', 'not sure yet'], a[1])
			else if (a[0] === 'i want a website')
				h +=
					'<p class="fc-q">what kind of site?</p>' +
					pills(['small business', 'store', 'web application', 'not sure yet'], a[1])
			else if (a[0] === 'fix or move my site')
				h +=
					'<p class="fc-q">what happened?</p>' +
					pills(['it got hacked', 'it is broken', 'new host or email', 'not sure yet'], a[1])
			else
				h +=
					'<p class="fc-q">tell me in a line</p><div class="fc-field" data-unit><input class="fc-in" id="fcLine" type="text" autocomplete="off" placeholder="i have an idea about…" value="' +
					esc(a[1] || '') +
					'"></div><button type="button" class="btn line" id="fcNext">next</button>'
		} else if (i === 2) {
			h +=
				'<p class="fc-q">when do you need it?</p>' +
				pills(['asap', 'this month', 'in a few months', 'no rush'], a[2])
		} else if (i === 3) {
			h +=
				'<p class="fc-q">anything i should know?</p><div class="fc-field" data-unit><textarea class="fc-in" id="fcNote" rows="3" placeholder="your site, links, what you need…" aria-label="your note">' +
				esc(a[3] || '') +
				'</textarea></div><button type="button" class="btn line" id="fcNext">' +
				(a[3] ? 'next' : 'skip') +
				'</button>'
		} else {
			h +=
				'<p class="fc-q">who’s flying?</p>' +
				'<div class="fc-field" data-unit><label class="fc-lab" for="fcName">name</label><input class="fc-in" id="fcName" type="text" autocomplete="name" value="' +
				esc(fc.name) +
				'"></div>' +
				'<div class="fc-field" data-unit><label class="fc-lab" for="fcMail">email</label><input class="fc-in" id="fcMail" type="email" autocomplete="email" placeholder="so i can write back" value="' +
				esc(fc.email) +
				'"></div>' +
				'<button type="button" class="btn solid fc-go" id="fcLaunch">send</button><p class="fc-hint" id="fcHint"></p>'
		}
		fcStage.innerHTML = h
		fcStage
			.querySelectorAll('.fc-opt')
			.forEach((b) => b.addEventListener('click', () => choose(i, b.dataset.v, b)))
		const next = $('fcNext')
		if (next) {
			const field = $('fcLine') || $('fcNote')
			if (field.id === 'fcNote')
				field.addEventListener('input', () => {
					next.textContent = field.value.trim() ? 'next' : 'skip'
				})
			const go = () => {
				if (field.id === 'fcLine' && !field.value.trim()) {
					field.focus()
					return
				}
				choose(i, field.value.trim() || (i === 3 ? '' : null), null)
			}
			next.addEventListener('click', go)
			if (field.tagName === 'INPUT')
				field.addEventListener('keydown', (e) => {
					if (e.key === 'Enter') go()
				})
		}
		const lb = $('fcLaunch')
		if (lb) {
			const tryLaunch = () => {
				const n = $('fcName').value.trim(),
					m = $('fcMail').value.trim()
				const hint = (txt, el) => {
					const h = $('fcHint')
					if (h.dataset.msg !== txt) {
						h.dataset.msg = txt
						h.textContent = txt
						delete h.dataset.split
						riseIn([h], 0)
					}
					el.focus()
				}
				if (!n) {
					hint('every flight needs a pilot: your name?', $('fcName'))
					return
				}
				if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)) {
					hint('the rocket needs a return address.', $('fcMail'))
					return
				}
				fc.name = n
				fc.email = m
				choose(4, n + ' <' + m + '>', lb)
			}
			lb.addEventListener('click', tryLaunch)
			;['fcName', 'fcMail'].forEach((id) =>
				$(id).addEventListener('keydown', (e) => {
					if (e.key === 'Enter') tryLaunch()
				})
			)
		}
	}
	const stageParts = () => [
		...fcStage.querySelectorAll(
			'.fc-step, .fc-q, .fc-card, .fc-pills .btn, .fc-field, #fcNext, #fcLaunch, .fc-hint'
		)
	]
	const rowParts = () => [fcKick, ...fcList.querySelectorAll('.fc-row')]

	function choose(i, v, el) {
		if (fc.busy || mode !== 'work') return
		fc.busy = true
		if (i === 1 && fc.ans[1] !== v) fc.ans[1] = v
		if (i === 0 && fc.ans[0] !== v) fc.ans[1] = null // a different "what for" changes the next question
		fc.ans[i] = v
		fcStage.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'))
		if (el) el.classList.add('sel')
		setTimeout(() => {
			startScan(i)
			updateRows()
			const out = riseOut(stageParts())
			if (i === 4) {
				launch(out)
				return
			}
			const ni = fc.ans.findIndex((x, j) => j > i && x == null)
			moveToStep(ni < 0 ? 4 : ni, out)
		}, D(240))
	}
	function moveToStep(ni, out) {
		fc.cur = ni
		fc.reached = Math.max(fc.reached, ni)
		setTimeout(
			() => {
				rkSet(poseFor(ni), RK_MS)
			},
			D(Math.max(out, 420))
		)
		setTimeout(
			() => {
				renderStep(ni)
				updateRows()
				riseIn(stageParts(), 0)
				fc.busy = false
			},
			D(Math.max(out, 420) + RK_MS * 0.55)
		)
	}
	function backTo(i) {
		if (fc.busy || mode !== 'work' || i === fc.cur) return
		fc.busy = true
		updateRows()
		const out = riseOut(stageParts())
		moveToStep(i, out)
	}

	// ---- arriving and leaving ----
	rowsHTML()
	renderStep(0)
	splitWords(fcKick)
	workEl.inert = true
	function fcEnter() {
		workEl.inert = false
		if (!fc.entered) {
			rowsHTML()
			fc.entered = true
		}
		renderStep(fc.cur)
		updateRows()
		// the rocket spins in from far away while the page slides, straight into the part being checked
		const p = poseFor(fc.cur)
		rkJump(
			Object.assign({}, p, { fy: 1.9, fz: 0, yaw: p.yaw - 1.0, pitch: 0.75, roll: 0.6, zoom: 0.32 })
		)
		rkSet(p, WORK_MS + 700)
		riseIn(rowParts(), 900)
		riseIn(stageParts(), 1500)
		setTimeout(
			() => {
				fc.busy = false
			},
			D(WORK_MS + 300)
		)
	}
	function fcLeave() {
		workEl.inert = true
		fc.busy = true
		return riseOut([...rowParts(), ...stageParts()])
	}

	// ---- launch ----
	function launch(out) {
		mode = 'launch'
		navEl.classList.remove('on')
		closeNav()
		if (RM) {
			finishLaunch()
			return
		}
		const now = performance.now()
		setTimeout(() => {
			riseOut(rowParts())
			maskK.set(0, 1200, easeInOutCubic)
			const p = Object.assign(
				{ fx: 0, fy: 1.9, fz: 0, yaw: rkc.yaw.v + 0.6, pitch: -0.16, roll: 0, zoom: 0.9 },
				anchorFor(true)
			)
			rkSet(p, 1800)
		}, out)
		launching = { t0: now + out }
		smoke = []
		const num = $('fcNum')
		fcCount.classList.add('on')
		const say = (txt, at, sinkAt) => {
			setTimeout(() => {
				num.textContent = txt
				delete num.dataset.split
				riseIn([num], 0)
			}, out + at)
			setTimeout(() => riseOut([num]), out + sinkAt)
		}
		say('3', 1700, 2280)
		say('2', 2400, 2980)
		say('1', 3100, 3620)
		say('lift-off', 3700, 4900)
	}
	function mailtoHref() {
		const a = fc.ans,
			lines = [
				'what for: ' + (a[0] || '-'),
				'details: ' + (a[1] || '-'),
				'when: ' + (a[2] || '-'),
				'note: ' + (a[3] || '-'),
				'',
				'— ' + fc.name + ' (' + fc.email + ')'
			]
		return (
			'mailto:' +
			LUBDHAK_MAIL +
			'?subject=' +
			encodeURIComponent('flight check · ' + (a[0] || 'hello')) +
			'&body=' +
			encodeURIComponent(lines.join('\n'))
		)
	}
	function finishLaunch() {
		const href = mailtoHref()
		launching = null
		smoke = []
		scan = null
		rkIdle()
		fcCount.classList.remove('on')
		// back to the start of everything: the page is put back, the form reset for the next pilot
		pan.v = pan.from = pan.to = 0
		pan.moving = false
		stageEl.style.transform = ''
		stageEl.style.filter = ''
		workEl.inert = true
		Object.assign(fc, {
			cur: 0,
			reached: 0,
			ans: [null, null, null, null, null],
			name: FC_NAME,
			email: FC_MAIL,
			busy: false,
			entered: false
		})
		maskK.v = maskK.from = maskK.to = 1
		maskK.moving = false
		place = 'projects'
		setCur()
		setHash('')
		fromDotShown = false
		beginReveal()
		// a mail app may not open, so the address stays on screen too
		setTimeout(() => {
			const s = $('sent')
			s.classList.add('on')
			riseIn([...s.children], 0)
			setTimeout(() => {
				riseOut([...s.children])
				setTimeout(() => s.classList.remove('on'), 500)
			}, 25000)
		}, D(4800))
		setTimeout(() => {
			const l = document.createElement('a')
			l.href = href
			document.body.appendChild(l)
			l.click()
			l.remove()
		}, D(4200))
	}

	// ---- about: dive into Sirius until its edge is a gentle curve across the screen ----
	function layoutAbout() {
		const narrow = W < 900
		aboutEl.classList.toggle('narrow', narrow)
		let a, b, R
		if (narrow) {
			R = 2.4 * Math.max(W, H)
			a = R - 140
			b = H / 2
		} // the star simply fills the screen
		else {
			// a big circle whose edge runs from (37% of the width, top) to (55%, bottom): a curved diagonal
			R = 1.6 * Math.max(W, H)
			const x1 = 0.37 * W,
				y1 = -0.02 * H,
				x2 = 0.55 * W,
				y2 = 1.02 * H
			const mx2 = (x1 + x2) / 2,
				my2 = (y1 + y2) / 2,
				dx = x2 - x1,
				dy = y2 - y1,
				L = Math.hypot(dx, dy)
			const h = Math.sqrt(R * R - (L / 2) * (L / 2))
			a = mx2 + (h * dy) / L
			b = my2 - (h * dx) / L
		}
		aboutCircle = { a, b, R }
		const shR = $('abShapeR'),
			shL = $('abShapeL')
		if (narrow) {
			;[shR, shL].forEach((el) => {
				el.style.cssText = ''
			})
			$('abRight').style.cssText = ''
			$('abLeft').style.cssText = ''
			return
		}
		const curveX = (y) => a - Math.sqrt(Math.max(0, R * R - (y - b) * (y - b)))
		const PAD = 64,
			ptR = 0.22 * H,
			ptL = 0.36 * H,
			mid = curveX(H * 0.45)
		const pr = Math.max(24, W - mid - 640),
			pl = Math.max(24, mid - 600)
		// text inside the star flows to the right of the curve; text on the white side to its left
		const ptsR = [],
			ptsL = []
		for (let ly = 0; ly <= H; ly += 20) {
			ptsR.push((curveX(ptR + ly) + PAD).toFixed(1) + 'px ' + ly + 'px')
			ptsL.push((curveX(ptL + ly) - PAD - 34 - pl).toFixed(1) + 'px ' + ly + 'px')
		}
		shR.style.cssText =
			'float:left;width:' +
			(W - pr) +
			'px;height:' +
			H +
			'px;shape-outside:polygon(0 0,' +
			ptsR.join(',') +
			',0 ' +
			H +
			'px)'
		shL.style.cssText =
			'float:right;width:' +
			(W - pl) +
			'px;height:' +
			H +
			'px;shape-outside:polygon(' +
			ptsL.join(',') +
			',' +
			(W - pl) +
			'px ' +
			H +
			'px,' +
			(W - pl) +
			'px 0)'
		$('abRight').style.cssText = 'padding:' + ptR + 'px ' + pr + 'px 0 0'
		$('abLeft').style.cssText = 'padding:' + ptL + 'px 0 0 ' + pl + 'px'
	}
	function aboutCam() {
		const { a, b, R } = aboutCircle
		// the star is drawn at STAR_R * (U/unit) * zoom^0.55: pick the zoom that makes it exactly R
		const zoom = Math.pow(R / ((STAR_R * U) / POSTER.unit), 1 / 0.55)
		return { fx: 0, fy: 0, zoom, sx: a / W, sy: b / H }
	}
	// A straight dive: the star is scaled about ONE fixed point on screen (the centre of similarity between
	// the small star at home and the huge star on the about page). The zoom runs on the shared curve;
	// the star's screen position is derived from its size every frame, so it can only grow, never slide.
	function makeDive() {
		const { a, b, R } = aboutCircle,
			r0 = (STAR_R * U) / POSTER.unit
		return {
			px: (R * homeX - r0 * a) / (R - r0),
			py: (R * homeY - r0 * b) / (R - r0),
			c0x: homeX,
			c0y: homeY,
			zl0: 0
		}
	}
	function applyDive() {
		if (!dive) return
		const k = Math.exp(0.55 * (cam.zl.v - dive.zl0)) // how many times bigger the star is than at home
		cam.sx.v = (dive.px + (dive.c0x - dive.px) * k) / W
		cam.sy.v = (dive.py + (dive.c0y - dive.py) * k) / H
	}
	function toAbout() {
		mode = 'toAbout'
		leaveSky()
		place = 'about'
		setHash('about')
		setCur()
		setNavPlace('about')
		nameEl.classList.add('dim')
		sideEl.classList.add('dim')
		layoutAbout()
		cam.jump(HOME_CAM)
		dive = makeDive()
		cam.zl.set(Math.log(aboutCam().zoom), ABOUT_MS, CAMERA_EASE) // only the zoom moves; position follows from it
		parK.set(0, ABOUT_MS * 0.3, easeOutCubic)
		setTimeout(
			() => {
				aboutEl.classList.add('on')
				riseIn(aboutRight(), 0)
				riseIn(aboutLeft(), 260)
			},
			D(ABOUT_MS * 0.72)
		)
		setTimeout(() => {
			mode = 'about'
			dive = null
			cam.jump(aboutCam())
		}, D(ABOUT_MS))
	}
	function fromAbout(cb) {
		mode = 'fromAbout'
		place = 'projects'
		setHash('')
		setCur()
		setNavPlace('projects')
		aboutEl.classList.add('leaving')
		const out = riseOut([...aboutRight(), ...aboutLeft()]) + 380 // the about sink is longer and softer (see .about.leaving)
		setTimeout(() => {
			aboutEl.classList.remove('on', 'leaving')
		}, D(out))
		setTimeout(
			() => {
				dive = makeDive()
				cam.zl.set(0, ABOUT_MS, CAMERA_EASE) // the same dive, backwards
				parK.set(1, ABOUT_MS, easeInOutCubic)
			},
			D(out * 0.55)
		)
		setTimeout(
			() => {
				dive = null
				cam.jump(HOME_CAM)
				mode = 'sky'
				nameEl.classList.remove('dim')
				riseIn(nameParts(), 0)
				showSide(120)
				enterSky()
				if (cb) cb()
			},
			D(Math.max(out, out * 0.55 + ABOUT_MS) + 30)
		)
	}

	// ---- writing: the camera pulls back until this whole system is one star, Sirius, in its constellation.
	// The other stars of Canis Major, at their real places, are the posts (newest on the brightest).
	const FAR_ZOOM = 0.03,
		FAR_MS = 2200
	const farK = new Tween(0) // 0 = home, 1 = pulled back; same curve as the zoom
	var far = {
		deg: 1,
		sx: 0.5,
		sy: 0.5,
		stars: constellation.map((s, i) => ({
			...s,
			hover: 0,
			at: { x: 0, y: 0 },
			post: DATA.posts[i] ? { ...DATA.posts[i] } : null
		}))
	}
	const wrEl = $('writing')
	const wrParts = () => [...wrEl.querySelectorAll('.w-head, .w-link, .w-all')]
	wrEl.querySelectorAll('.w-link').forEach((a, i) => {
		const s = far.stars[i]
		if (!s || !s.post) return
		s.post.el = a
		const light = (on) => {
			s.lit = on
			a.classList.toggle('lit', on)
		}
		s.light = light
		a.addEventListener('mouseenter', () => light(true))
		a.addEventListener('mouseleave', () => light(false))
		a.addEventListener('focus', () => light(true))
		a.addEventListener('blur', () => light(false))
	})
	// the stars can be pointed at too (the list holds the real links, so these stay out of the tab order)
	const nearestStar = (e) => {
		let b = null
		far.stars.forEach((s) => {
			const d = Math.hypot(e.clientX - s.at.x, e.clientY - s.at.y)
			if (s.post && d < 26 && (!b || d < b.d)) b = { s, d }
		})
		return b && b.s
	}
	let farHover = null
	canvas.addEventListener('pointermove', (e) => {
		const s = mode === 'writing' ? nearestStar(e) : null
		if (s === farHover) return
		if (farHover) farHover.light(false)
		farHover = s
		if (s) s.light(true)
		canvas.style.cursor = s ? 'pointer' : ''
	})
	canvas.addEventListener('click', (e) => {
		const s = mode === 'writing' ? nearestStar(e) : null
		if (s) leaveTo(s.post.el.href, s.at.x, s.at.y)
	})
	;[...wrParts()].forEach(splitWords)
	function layoutFar() {
		const narrow = W < 900,
			xs = constellation.map((s) => s.dx).concat(0),
			ys = constellation.map((s) => s.dy).concat(0)
		const x0 = Math.min(...xs),
			x1 = Math.max(...xs),
			y0 = Math.min(...ys),
			y1 = Math.max(...ys)
		const box = narrow
			? { x: 0.12 * W, y: 92, w: 0.76 * W, h: 0.34 * H }
			: { x: 0.5 * W, y: 0.16 * H, w: 0.4 * W, h: 0.7 * H }
		const px = Math.min(box.w / (x1 - x0), box.h / (y1 - y0)) // screen px per degree of sky
		far.deg = px / (U * FAR_ZOOM)
		far.sx = (box.x + box.w / 2 - ((x0 + x1) / 2) * px) / W
		far.sy = (box.y + box.h / 2 - ((y0 + y1) / 2) * px) / H
		wrEl.classList.toggle('narrow', narrow)
	}
	const farCam = () => ({ fx: 0, fy: 0, zoom: FAR_ZOOM, sx: far.sx, sy: far.sy })
	function toWriting() {
		mode = 'toWriting'
		leaveSky()
		place = 'writing'
		setCur()
		setNavPlace('writing')
		setHash('writing')
		nameEl.classList.add('dim')
		sideEl.classList.add('dim')
		layoutFar()
		cam.jump(HOME_CAM)
		cam.set(farCam(), FAR_MS, CAMERA_EASE)
		farK.set(1, FAR_MS, CAMERA_EASE)
		setTimeout(
			() => {
				wrEl.inert = false
				wrEl.classList.add('on')
				riseBlocks(
					wrParts()
						.map((el) => [el])
						.reduce((g, el, i) => {
							;(g[Math.floor(i / 2)] ||= []).push(...el)
							return g
						}, []),
					0
				)
			},
			D(FAR_MS * 0.7)
		)
		setTimeout(() => {
			mode = 'writing'
		}, D(FAR_MS))
	}
	function fromWriting(cb) {
		mode = 'fromWriting'
		place = 'projects'
		setCur()
		setNavPlace('projects')
		setHash('')
		if (farHover) {
			farHover.light(false)
			farHover = null
			canvas.style.cursor = ''
		}
		wrEl.inert = true
		const out = riseOut(wrParts())
		setTimeout(() => wrEl.classList.remove('on'), D(out))
		setTimeout(
			() => {
				cam.set(HOME_CAM, FAR_MS, CAMERA_EASE)
				farK.set(0, FAR_MS, CAMERA_EASE)
			},
			D(out * 0.5)
		)
		setTimeout(
			() => {
				cam.jump(HOME_CAM)
				mode = 'sky'
				nameEl.classList.remove('dim')
				riseIn(nameParts(), 0)
				showSide(120)
				enterSky()
				if (cb) cb()
			},
			D(Math.max(out, out * 0.5 + FAR_MS) + 30)
		)
	}
	function drawFar(S, now) {
		const a = clamp((farK.v - 0.35) / 0.65)
		if (a <= 0) return
		const c = S(0, 0, 0.5),
			at = { sirius: c }
		far.stars.forEach((s) => {
			s.at = at[s.name] = S(s.dx * far.deg, s.dy * far.deg, 0.5)
			s.hover += ((s.lit ? 1 : 0) - s.hover) * 0.14
		})
		ctx.lineWidth = 0.8
		ctx.strokeStyle = 'rgba(232,232,228,' + (0.34 * a).toFixed(3) + ')'
		figure.forEach(([p, q]) => {
			// the lines stop short of the stars
			const A = at[p],
				B = at[q],
				d = Math.hypot(B.x - A.x, B.y - A.y) || 1,
				g = 13,
				ux = (B.x - A.x) / d,
				uy = (B.y - A.y) / d
			if (d < 2 * g) return
			ctx.beginPath()
			ctx.moveTo(A.x + ux * g, A.y + uy * g)
			ctx.lineTo(B.x - ux * g, B.y - uy * g)
			ctx.stroke()
		})
		far.stars.forEach((s, i) => {
			const r = (1.4 + (4.7 - s.mag) * 1.05) * (s.post ? 1 : 0.7),
				tw = RM || whiteMode ? 1 : 0.88 + 0.12 * Math.sin(now / 700 + i * 2.1)
			glow(s.at.x, s.at.y, r, 0.7 * a * tw, 5)
			dot(s.at.x, s.at.y, r, (s.post ? 1 : 0.4) * a * tw)
			if (s.hover > 0.01) ring(s.at.x, s.at.y, r + 6 + 3 * s.hover, 0.7 * s.hover * a, 0.8)
		})
		// Sirius itself: the four thin rays of a star too bright for the lens, and its other name
		const len = 26 * a
		ctx.strokeStyle = 'rgba(232,232,228,' + (0.6 * a).toFixed(3) + ')'
		;[
			[1, 0],
			[-1, 0],
			[0, 1],
			[0, -1]
		].forEach(([x, y]) => {
			ctx.beginPath()
			ctx.moveTo(c.x + x * 11, c.y + y * 11)
			ctx.lineTo(c.x + x * (11 + len), c.y + y * (11 + len))
			ctx.stroke()
		})
		ctx.font = '500 12px Montserrat, system-ui, sans-serif'
		ctx.textAlign = 'left'
		try {
			ctx.letterSpacing = '0.2em'
		} catch {
			/* not available here */
		}
		ctx.fillStyle = 'rgba(232,232,228,' + (0.8 * a).toFixed(3) + ')'
		ctx.fillText('LUBDHAK', c.x + 20, c.y - 16)
		try {
			ctx.letterSpacing = '0px'
		} catch {
			/* not available here */
		}
		// the title of the star under the pointer, when the list is not beside it
		const h = far.stars.find((s) => s.hover > 0.02 && s === farHover)
		if (h) {
			ctx.font = '500 14px Montserrat, system-ui, sans-serif'
			ctx.textAlign = 'center'
			const w = ctx.measureText(h.post.title).width,
				x = Math.max(w / 2 + 16, Math.min(W - w / 2 - 16, h.at.x)),
				y = h.at.y + 34
			ctx.fillStyle = 'rgba(0,0,0,' + 0.85 * h.hover + ')'
			ctx.fillRect(x - w / 2 - 8, y - 16, w + 16, 24)
			ctx.fillStyle = 'rgba(240,240,236,' + h.hover.toFixed(3) + ')'
			ctx.fillText(h.post.title, x, y)
		}
	}

	// ======================= drawing =======================
	function glow(x, y, size, a, spread) {
		a *= 1 - Math.min(1, flip.v * 14) // no glows on white: inverted, a glow becomes a dark smudge
		if (a <= 0) return
		const r = size * (spread || 4.5)
		const g = ctx.createRadialGradient(x, y, 0, x, y, r)
		g.addColorStop(0, 'rgba(255,255,255,' + 0.32 * a + ')')
		g.addColorStop(1, 'rgba(255,255,255,0)')
		ctx.fillStyle = g
		ctx.beginPath()
		ctx.arc(x, y, r, 0, Math.PI * 2)
		ctx.fill()
	}
	function dot(x, y, size, a) {
		ctx.fillStyle = 'rgba(255,255,255,' + a + ')'
		ctx.beginPath()
		ctx.arc(x, y, Math.max(0, size), 0, Math.PI * 2)
		ctx.fill()
	}
	function ring(x, y, r, a, w) {
		ctx.strokeStyle = 'rgba(255,255,255,' + a + ')'
		ctx.lineWidth = w || 1
		ctx.beginPath()
		ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2)
		ctx.stroke()
	}
	function growingCircle(x, y, r, prog, a, w, dashed, mid) {
		if (prog <= 0) return
		ctx.strokeStyle = 'rgba(255,255,255,' + a + ')'
		ctx.lineWidth = w || 1
		ctx.setLineDash(dashed ? [1.4, 5] : [])
		ctx.beginPath()
		ctx.arc(x, y, r, mid - prog * Math.PI, mid + prog * Math.PI)
		ctx.stroke()
		ctx.setLineDash([])
	}

	function frame(now) {
		navTick(now)
		flipTick(now)
		driftTick(now)
		routeTick()
		// on the flight check the sky has slid fully away: freeze it (its last frame stays put) and draw only the rocket
		if (pan.v >= W - 0.5 && !pan.moving && (mode === 'work' || mode === 'launch')) {
			if (launching && now - launching.t0 > 7000) finishLaunch()
			if (mode === 'work' || mode === 'launch') {
				if (canvas.style.filter) canvas.style.filter = ''
				if (stageEl.style.filter) stageEl.style.filter = ''
				rkFrame(now)
				requestAnimationFrame(frame)
				return
			}
		}
		mx += (tx - mx) * 0.04
		my += (ty - my) * 0.04
		ctx.fillStyle = '#000'
		ctx.fillRect(0, 0, W, H)
		const cx = homeX,
			cy = homeY

		if (mode === 'intro') {
			const p = (Math.sin(now / 900) + 1) / 2
			glow(cx, cy, 3.2, 0.6 + p * 0.4)
			dot(cx, cy, 2.6 + p * 0.5, 0.95)
			ring(cx, cy, 13 + p * 4, 0.14 + p * 0.12, 1)
			requestAnimationFrame(frame)
			return
		}

		if (launching && now - launching.t0 > 7000) finishLaunch() // before t: the sky must start from nothing this frame
		const t = now - t0
		cam.update(now)
		applyDive()
		lens.update(now)
		split.update(now)
		pageDim.update(now)
		details.update(now)
		pic.update(now)
		focusPull.update(now)
		farK.update(now)
		pan.update(now)
		parK.update(now)
		stageEl.style.transform = pan.v ? 'translateX(' + (-pan.v).toFixed(2) + 'px)' : ''
		if (pan.v > 0.5 || launching) rkFrame(now)
		else rkIdle()
		const det = details.v
		const zoom = Math.exp(cam.zl.v)
		const zs = Math.pow(zoom, 0.55)

		// a little motion blur while the camera travels
		let blurPx = 0
		if (cam.moving && !RM) {
			// blur follows the real speed of the shared curve: none at rest, most at peak speed
			const p = cam.progress(now)
			blurPx =
				((CAMERA_EASE(Math.min(1, p + 0.005)) - CAMERA_EASE(Math.max(0, p - 0.005))) /
					0.01 /
					EASE_PEAK) *
				2.4
		}
		if (pan.moving && !RM) {
			const p = clamp((now - pan.t0) / pan.dur)
			blurPx = Math.max(
				blurPx,
				((WORK_EASE(Math.min(1, p + 0.005)) - WORK_EASE(Math.max(0, p - 0.005))) /
					0.01 /
					WORK_PEAK) *
					2.2
			)
		}
		if (blurPx > 0.05) canvas.style.filter = 'blur(' + blurPx.toFixed(2) + 'px)'
		else if (canvas.style.filter) canvas.style.filter = ''
		const stageBlur = pan.moving && blurPx > 0.05 ? 'blur(' + blurPx.toFixed(2) + 'px)' : ''
		if (stageEl.style.filter !== stageBlur) stageEl.style.filter = stageBlur

		// a gentle growth as the black bubble opens: the universe expands into place
		const ex = 0.86 + 0.14 * easeOutCubic(clamp((t - 1100) / 2200))
		const par = (1 - lens.v) * parK.v // parallax fades out inside the telescope and the star
		const S = (x, y, depth) => ({
			x: cam.sx.v * W + (x * ex - cam.fx.v) * U * zoom - mx * 14 * (depth || 1) * par - pan.v,
			y: cam.sy.v * H + (y * ex - cam.fy.v) * U * zoom - my * 14 * (depth || 1) * par
		})
		const dim = 1 - pageDim.v * 0.75

		// ---- text and the telescope rim: lines stay clear of them ----
		const holes = [],
			near = clamp(1 - farK.v / 0.55) // near: the system itself, fading as it shrinks to a point
		ctx.font = '500 12px Montserrat, Inter, system-ui, sans-serif'
		try {
			ctx.letterSpacing = '0.2em'
		} catch {
			/* not available here */
		}
		const projPos = PROJECTS.map((p) => {
			const sp = S(p.x, p.y)
			p.hover += ((p.hovering ? 1 : 0) - p.hover) * 0.12
			const label = p.name.toUpperCase()
			const lw = ctx.measureText(label).width
			const at = labelAt(p.side, sp, p, lw, zs),
				lx = Math.max(lw / 2 + 14 - pan.v, Math.min(W - lw / 2 - 14 - pan.v, at[0])),
				ly = at[1]
			// every name is shown at rest (readable grey), and full on hover; on a phone the list lights up instead
			const la =
				(W < 700 || short ? 0 : Math.max(LABEL_REST, p.hover)) *
				easeOutCubic(clamp((t - p.birth) / 700)) *
				(1 - lens.v) *
				near
			if (la > 0.02) holes.push({ x: lx - lw / 2 - 10, y: ly - 15, w: lw + 20, h: 22, own: p })
			return { sp, label, lx, ly, la }
		})
		if (sideEl.classList.contains('on') && !sideEl.classList.contains('dim') && lens.v < 0.01) {
			const sr = sideEl.getBoundingClientRect()
			holes.push({ x: sr.left - 16, y: sr.top - 12, w: sr.width + 32, h: sr.height + 24 })
		}
		if (nameEl.classList.contains('on') && !nameEl.classList.contains('dim') && lens.v < 0.01) {
			const nr = nameEl.getBoundingClientRect()
			holes.push({ x: nr.left - 16, y: nr.top - 12, w: nr.width + 32, h: nr.height + 24 })
		}
		if (glanceEl.classList.contains('on')) {
			const g = glanceEl.getBoundingClientRect()
			holes.push({ x: g.left - 24, y: g.top - 20, w: g.width + 48, h: g.height + 40 })
		}
		let rim = null
		if (lens.v > 0.001 && focus) {
			const diag = Math.sqrt(W * W + H * H)
			const isSettled =
				mode === 'lens' || mode === 'splitting' || mode === 'page' || mode === 'merging'
			const holeR = Math.exp(lerp(Math.log(diag), Math.log(layout.R), lens.v))
			rim = {
				x: cam.sx.v * W,
				y: cam.sy.v * H,
				r: holeR * (0.33 + 0.67 * (isSettled ? openAmount(now) : 1))
			}
		}
		const behindText = (p, planet) =>
			holes.some(
				(h) =>
					h.w &&
					!(planet && h.own) &&
					p.x > h.x - 8 &&
					p.x < h.x + h.w + 8 &&
					p.y > h.y - 8 &&
					p.y < h.y + h.h + 8
			)
		const ce = S(0, 0)

		// ---- faint background stars ----
		const day = flip.v,
			zb = zoom >= 1 ? zoom : Math.pow(zoom, 0.12) // pulled back, the far stars barely move
		const B = (b, d) => {
			const f = farK.v
			return f > 0
				? {
						x: cam.sx.v * W + b.x * U * zb - mx * 14 * d * par,
						y: cam.sy.v * H + b.y * U * zb - my * 14 * d * par
					}
				: S(b.x, b.y, d)
		}
		const drawStars = (list, k) => {
			if (k > 0.01)
				list.forEach((b) => {
					const a = easeOutCubic(clamp((t - b.birth) / 1200))
					if (a <= 0) return
					const p = B(b, 0.4)
					if (p.x < -4 || p.x > W + 4 || p.y < -4 || p.y > H + 4 || behindText(p)) return
					const tw = b.w && !RM ? 0.7 + 0.3 * Math.sin(now * b.w + b.ph) : 1
					dot(p.x, p.y, b.size, b.alpha * a * dim * k * tw)
				})
		}
		drawStars(bgStars, day)
		drawStars(nightStars, 1 - day)

		// ---- the lines: four rings and four orbits, thin, drawing themselves in ----
		lctx.clearRect(0, 0, W, H)
		lctx.lineWidth = 0.8
		lctx.strokeStyle = 'rgba(232,232,228,' + 0.8 * dim * lerp(1, 0.12, lens.v) * near + ')' // faint inside the telescope
		orbitLines.forEach((o) => {
			const prog = easeInOutCubic(clamp((t - o.birth) / 1500))
			if (prog <= 0) return
			const c = S(o.x, o.y)
			const mid = -Math.PI / 2
			lctx.beginPath()
			lctx.ellipse(
				c.x,
				c.y,
				o.rx * U * ex * zoom,
				o.ry * U * ex * zoom,
				(o.rot * Math.PI) / 180,
				mid - prog * Math.PI,
				mid + prog * Math.PI
			)
			lctx.stroke()
		})
		lctx.save()
		lctx.globalCompositeOperation = 'destination-out'
		lctx.fillStyle = '#000'
		holes.forEach((h) => {
			lctx.beginPath()
			if (h.w) lctx.rect(h.x, h.y, h.w, h.h)
			else lctx.arc(h.x, h.y, h.r, 0, Math.PI * 2)
			lctx.fill()
		})
		if (rim) {
			lctx.strokeStyle = '#000'
			lctx.lineWidth = 34
			lctx.beginPath()
			lctx.arc(rim.x, rim.y, rim.r + 9, 0, Math.PI * 2)
			lctx.stroke()
		}
		lctx.restore()
		ctx.drawImage(lc, 0, 0, W, H)

		// ---- the star, its tiny moon (Sirius B), and the planets (the projects) ----
		const k = (U / POSTER.unit) * zs
		const se = easeOutCubic(clamp((t - 1200) / 700))
		drawFar(S, now)
		const starR = lerp(2.6, STAR_R * k, se) + 5.5 * farK.v // pulled back, it is still the brightest star there is
		const sa = fromDotShown ? 1 : clamp((now - revealAt) / 400)
		// the opening: the rays shoot out of the dot, the white follows them, and they settle into the poster's star
		const shoot = easeOutCubic(clamp((now - revealAt) / 900)),
			burst = shoot * (1 - CAMERA_EASE(clamp((t - 750) / 2000))),
			big = Math.min(W, H) * 0.42
		starHover.v += ((starHover.on ? 1 : 0) - starHover.v) * 0.1
		drawRays(
			ce.x,
			ce.y,
			lerp(starR + Math.min(2.6 * k, 8), big * 0.26, burst),
			lerp(26 * k * (1 + 0.45 * starHover.v) + 16 * farK.v, big, burst) * shoot,
			62 + 6000 * burst,
			0.85 * dim * lerp(1, 0.12, lens.v),
			now
		)
		if (mode !== 'toAbout' && mode !== 'about' && mode !== 'fromAbout')
			glow(ce.x, ce.y, starR, sa * dim * (1 - lens.v), 5)
		dot(ce.x, ce.y, starR, sa * dim)
		starBtn.style.transform = 'translate(' + ce.x.toFixed(1) + 'px,' + ce.y.toFixed(1) + 'px)'
		const me = easeOutCubic(clamp((t - 1700) / 700))
		if (me > 0) {
			const mp = S(moon.x, moon.y)
			dot(mp.x, mp.y, moon.r * k, me * dim * near)
		}
		PROJECTS.forEach((p, i) => {
			const { sp, label, lx, ly, la } = projPos[i]
			pbtns[i].style.transform = 'translate(' + sp.x.toFixed(1) + 'px,' + sp.y.toFixed(1) + 'px)'
			const e = easeOutCubic(clamp((t - p.birth) / 700))
			if (e <= 0 || p === focus || behindText(sp, true)) return // a planet is never hidden by a name
			dot(sp.x, sp.y, p.size * zs * (0.3 + 0.7 * e), e * dim * near)
			// on hover: a thin ring; the project's name is always there
			if (p.hover > 0.01)
				ring(sp.x, sp.y, (p.size + 6 + 3 * p.hover) * zs, 0.6 * p.hover * dim, 0.8)
			if (la > 0.01) {
				ctx.textAlign = 'center'
				ctx.fillStyle = 'rgba(232,232,228,' + (la * dim).toFixed(3) + ')'
				ctx.fillText(label, lx, ly)
			}
		})
		try {
			ctx.letterSpacing = '0px'
		} catch {
			/* not available here */
		}

		// ===== the telescope's opening and the hits =====
		fxEvents(now)
		const openAmt = openAmount(now)
		let flash = 0
		for (let i = impacts.length - 1; i >= 0; i--) {
			const age = now - impacts[i].t
			if (age > 500) {
				impacts.splice(i, 1)
				continue
			}
			flash += impacts[i].strong * Math.exp(-age / 110)
		}
		const settled = mode === 'lens' || mode === 'splitting' || mode === 'page' || mode === 'merging'

		// ===== the telescope =====
		if (lens.v > 0.001 && focus) {
			const L = lens.v,
				R = layout.R
			const diag = Math.sqrt(W * W + H * H)
			// flying in/out: the lens closes in log space on the camera curve.
			// once there: it follows the bell.
			const open = settled ? openAmt : 1
			// the lens size ALWAYS follows the camera curve (log space), all the way to the end.
			// (switching to a fixed size when the panel appears made it jump the last few px.)
			const holeR = Math.exp(lerp(Math.log(diag), Math.log(R), L))
			// during a split or merge, the ring starts at a third of its size and opens on the bell
			const r = holeR * (0.33 + 0.67 * open)
			// the eyepiece rides with the star (the camera's anchor), so it closes around it in sync
			const lx = cam.sx.v * W,
				ly = cam.sy.v * H
			// darken everything outside the lens
			ctx.save()
			ctx.beginPath()
			ctx.rect(0, 0, W, H)
			ctx.arc(lx, ly, holeR, 0, Math.PI * 2, true)
			ctx.fillStyle = 'rgba(0,0,0,' + L + ')'
			ctx.fill() // the background fades out fully as the telescope comes in
			ctx.restore()
			// the sky inside the lens stays hidden while it builds, and appears with the details
			if (settled && det < 0.999) {
				ctx.fillStyle = 'rgba(0,0,0,' + L * (1 - det) + ')'
				ctx.beginPath()
				ctx.arc(lx, ly, holeR + 1, 0, Math.PI * 2)
				ctx.fill()
			}
			if (settled || mode === 'toSky') drawShot(lx, ly, r - 1, now)
			// eyepiece: rings, ticks and a crosshair (the ticks fill in as the telescope opens)
			const fi = clamp(open / 0.35)
			const ra = L * fi * fi * (3 - 2 * fi) * (1 - pageDim.v * 0.7) // fades in over the first third
			ring(lx, ly, r, 0.55 * ra, 1)
			if (det > 0.01) {
				const rd = ra * det
				ring(lx, ly, r + 7, 0.18 * rd, 1)
				ctx.strokeStyle = 'rgba(255,255,255,' + 0.35 * rd + ')'
				ctx.lineWidth = 1
				for (let k = 0; k < 72; k++) {
					const a = (k / 72) * Math.PI * 2 - Math.PI / 2 + now / 60000
					const len = k % 6 === 0 ? 7 : 3
					ctx.beginPath()
					ctx.moveTo(lx + Math.cos(a) * (r + 10), ly + Math.sin(a) * (r + 10))
					ctx.lineTo(lx + Math.cos(a) * (r + 10 + len), ly + Math.sin(a) * (r + 10 + len))
					ctx.stroke()
				}
				;[0, 1, 2, 3].forEach((k) => {
					const a = (k * Math.PI) / 2 + Math.PI / 4 // diagonals: never on top of the axis
					ctx.beginPath()
					ctx.moveTo(lx + Math.cos(a) * r * 0.8, ly + Math.sin(a) * r * 0.8)
					ctx.lineTo(lx + Math.cos(a) * r * 0.94, ly + Math.sin(a) * r * 0.94)
					ctx.stroke()
				})
			}
		}

		// ===== the focused star, and its components =====
		if (focus) {
			const L = lens.v
			const s = S(focus.x, focus.y)
			// the star grows on the same bell as the telescope
			const open = settled ? openAmt : 1
			const base = focus.size * zs * (1 + L * 0.9)
			const core = base * Math.pow(Math.max(0, open), 0.75) // size follows the bell, never the hits
			glow(s.x, s.y, core, Math.min(1.25, 0.55 + 0.45 * open + 0.35 * flash) * (1 - pic.v), 5) // hits: a small brightness flick
			const bare = 1 - pic.v // the planet gives way to the picture of it
			dot(s.x, s.y, core, bare)
			if (det > 0.01) ring(s.x, s.y, core * 2.2, 0.32 * L * open * det * bare, 1)
			const n = focus.sections.length
			const orbitR = core * 2.2 + 14
			let flying = false // is any piece still travelling?
			if (fx)
				for (let i = 0; i < n; i++) {
					if (fxProgress(i, now) > 0.01) {
						flying = true
						break
					}
				}

			// resting state: the small dots circling the star. They are a "detail", so they only
			// show when the telescope is at rest, and fade in with the ticks.
			if (det > 0.01) {
				for (let i = 0; i < n; i++) {
					const ang = (i / n) * Math.PI * 2 + now / 9000
					const ox = s.x + Math.cos(ang) * orbitR,
						oy = s.y + Math.sin(ang) * orbitR
					dot(ox, oy, 1.6, 0.85 * L * det * bare * (flying ? 0 : 1))
				}
			}

			// in flight: each piece travels in a straight line between the star's CENTRE and its
			// marker on the page. Nothing else is drawn: no orbit dots, no rings, no lines.
			// on the page: keep every marker where its section is, as the reader scrolls
			if (mode === 'page') {
				targets = Array.from(pageEl.querySelectorAll('.node')).map((nd) => {
					const r = nd.getBoundingClientRect()
					return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
				})
			}
			if (fx || mode === 'page') {
				const posAt = (i, tm) => {
					const tgt = targets[i] || { x: s.x, y: s.y }
					const pi = fxProgress(i, tm)
					return { x: lerp(s.x, tgt.x, pi), y: lerp(s.y, tgt.y, pi), pi }
				}
				for (let i = 0; i < n; i++) {
					const p = posAt(i, now)
					if (p.pi < 0.01) continue // still inside the star (or already absorbed by it)
					const prev = posAt(i, now - 16.7)
					const vx = p.x - prev.x,
						vy = p.y - prev.y
					const speed = Math.sqrt(vx * vx + vy * vy)
					const size = lerp(1.6, 4.5, p.pi)
					// ONE shape that morphs continuously: faster = longer, thinner, dimmer; at rest it is
					// exactly a round dot. No switch between "streak" and "dot", so no skipped-frame look.
					const fade = 1 / (1 + speed * 0.06)
					const alpha = L * (0.75 + 0.25 * p.pi) * fade
					const w = clamp(speed / 4) // 0 = at rest, 1 = clearly moving
					const toStar = Math.sqrt((p.x - s.x) * (p.x - s.x) + (p.y - s.y) * (p.y - s.y))
					const len = Math.min(160, speed * 1.15, toStar / 2) // stretch beyond the round dot
					const thick = Math.max(0.7, size / (1 + speed * 0.035))
					const ang = Math.atan2(vy, vx)
					// its soft glow comes up as it slows down
					glow(p.x, p.y, size, L * (0.4 + 0.2 * p.pi) * (1 - w), 4) // matches the page marker's halo
					if (len > 0.3) {
						const g = ctx.createLinearGradient(
							p.x,
							p.y,
							p.x - Math.cos(ang) * len * 2,
							p.y - Math.sin(ang) * len * 2
						)
						g.addColorStop(0, 'rgba(255,255,255,' + alpha + ')')
						g.addColorStop(1, 'rgba(255,255,255,' + alpha * (1 - w) + ')') // the tail fills in as it slows
						ctx.fillStyle = g
						ctx.beginPath()
						ctx.ellipse(
							p.x - Math.cos(ang) * len,
							p.y - Math.sin(ang) * len,
							len + thick,
							thick,
							ang,
							0,
							Math.PI * 2
						)
						ctx.fill()
					} else {
						dot(p.x, p.y, size, alpha)
					}
					// the marker's ring grows in smoothly over the last part of the landing (and out at take-off),
					// ending exactly like the page's own marker, so the hand-over is invisible
					const rp = clamp((p.pi - 0.94) / 0.06),
						ra = rp * rp * (3 - 2 * rp)
					if (ra > 0.001) ring(p.x, p.y, lerp(7, 11.5, ra), 0.35 * ra, 1)
				}
			}
		}

		requestAnimationFrame(frame)
	}
	requestAnimationFrame(frame)
	// someone coming back in the same visit, or following a link to one place, does not see the gate again
	let seen = false
	try {
		seen = !!sessionStorage.getItem('orbit')
	} catch {
		/* not available here */
	}
	const deep = location.hash.slice(1)
	if (deep) wanted = deep
	if (seen || deep) {
		quick = true
		start()
	} else setTimeout(anyStart, 6000)
})()
