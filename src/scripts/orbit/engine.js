/* eslint-disable no-undef, @typescript-eslint/ban-ts-comment */
// @ts-nocheck
// The orbit home page: every animation is computed live here, no library, no video.
// Started from the "expand the universe" handoff (branch orbit/4-nav-springy).
import { sirius, constellation, figure } from './sky.js'
import { bezier, clamp } from '../ease.js'
import { createIsland } from '../island.js'
;(function () {
	// ======================= the content (written into the page by src/pages/index.astro) =======================
	const DATA = JSON.parse(document.getElementById('orbit-data').textContent)
	// five of the poster's planets (x, y, size), spread round the star; the first project gets the largest
	const PROJECTS = DATA.projects
	;[
		[168.4, 122.9, 4.48],
		[464.5, 397, 4.3],
		[352, 141.5, 3.6],
		[195.2, 328.6, 4.41],
		[355.5, 518.3, 4.15]
	].forEach(([x, y, r], i) => Object.assign(PROJECTS[i] || {}, { px: x, py: y, r }))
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
	}
	tickClock()
	setInterval(tickClock, 10000)
	const sideParts = () => [
		sideEl.querySelector('.s-pick'),
		...sideEl.querySelectorAll('.s-all a'),
		sideEl.querySelector('.s-time'),
		$('gh').parentNode,
		$('ghLine'),
		...sideEl.querySelectorAll('.s-icon')
	]
	// a year on GitHub: point at a day to read it
	{
		const svg = $('gh'),
			line = $('ghLine'),
			at = $('ghAt'),
			total = line.textContent,
			{ from, counts } = DATA.activity,
			dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }),
			pitch = svg.viewBox.baseVal.height / 7
		svg.parentNode.addEventListener('pointermove', (e) => {
			const b = svg.getBoundingClientRect(),
				col = Math.floor(((e.clientX - b.left) / b.width) * (svg.viewBox.baseVal.width / pitch)),
				row = Math.floor(((e.clientY - b.top) / b.height) * 7),
				i = col * 7 + row
			if (e.pointerType !== 'mouse' || row < 0 || row > 6 || col < 0 || !(i < counts.length)) return
			at.setAttribute('cx', (col + 0.5) * pitch)
			at.setAttribute('cy', (row + 0.5) * pitch)
			at.style.opacity = 1
			line.textContent =
				(counts[i] || 'no') +
				(counts[i] === 1 ? ' contribution, ' : ' contributions, ') +
				dayFmt.format(Date.parse(from) + i * 86400000)
		})
		svg.parentNode.addEventListener('pointerleave', () => {
			at.style.opacity = 0
			line.textContent = total
		})
	}
	const nameParts = () => [$('nm'), $('what'), $('does')] // the name, then the role and the work, a line later each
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
	const lerp = (a, b, t) => a + (b - a) * t
	const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3)
	const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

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
	// three rings around the star (the poster's innermost one made room for the rays), four tilted orbits, five of its planets (the projects), a tiny moon.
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
	const TITLE = { barY: P2U(612 - POSTER.sy) }
	PROJECTS.forEach((p, i) => {
		p.birth = 2300 + i * 110
		p.hover = 0
	})
	// planet names at rest: the readable grey (.62) with a mouse, a step brighter on touch, where there is no hover
	const LABEL_REST = window.matchMedia && window.matchMedia('(hover: none)').matches ? 0.78 : 0.62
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
		const air = 2 + 2.5 * clamp((r0 - 60) / 300) // the edge of a huge star is not hatched
		ctx.lineWidth = 0.8
		for (let step = RAYS / 16, first = true; step >= 1; step /= 2, first = false) {
			const k = first ? 1 : clamp((gap * step - air) / 1.4) // this half fades in once there is room for it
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
	// a few very faint stars scattered across the whole sheet (minimal; dark on white)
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
	// buttons) into its negative (.day in orbit.css).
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
		short = H < 480 && W > H && W >= 480 // a phone on its side: the list stays beside the orbits
		// the list sits beside the orbits on a wide window, and under them on a tall one
		const beside = short || (W >= 700 && W > H),
			sideW = short ? 240 : 280,
			sideGap = short ? 40 : 72
		sideEl.classList.toggle('stacked', !beside)
		$('sArrow').textContent = beside ? '→' : '↑' // point at the orbits
		U = Math.min(
			((short ? 0.61 : beside ? 0.6 : W >= 700 ? 0.5 : H < 720 ? 0.48 : 0.56) * H) / COMP.h,
			(beside ? Math.min(0.72 * W, W - sideW - sideGap - 48) : (W < 700 ? 0.88 : 0.72) * W) / COMP.w
		)
		const orbitsLeft = P2U(22 - POSTER.sx),
			orbitsTop = P2U(17 - POSTER.sy)
		for (let pass = 0; pass < 3; pass++) {
			homeX = W / 2 - COMP.cx * U
			homeY = H / 2 - COMP.cy * U
			if (short) homeY = 62 - orbitsTop * U
			if (!beside) homeY = Math.min(homeY, 84 - orbitsTop * U) // the top of the orbits, just under the menu
			// not enough room on the left for the list: the orbits and the name move over
			const shift = beside ? Math.max(0, 24 + sideW + sideGap - (homeX + orbitsLeft * U)) : 0
			homeX += shift
			const barY = homeY + TITLE.barY * U
			nameEl.style.left = W / 2 + shift + 'px'
			nameEl.style.top = barY + 'px'
			nameEl.style.setProperty('--u', U.toFixed(2))
			if (beside) {
				Object.assign(sideEl.style, {
					left: homeX + orbitsLeft * U - sideGap - sideW + 'px',
					top: (short ? 68 : homeY + P2U(45 - POSTER.sy) * U - 14) + 'px'
				})
				break
			}
			const top = barY + nameEl.offsetHeight + 24
			Object.assign(sideEl.style, { left: '50%', top: top + 'px' })
			// nothing scrolls here, so the orbits give way until the whole list fits
			const over = top + sideEl.offsetHeight + 10 - H
			if (over <= 0) break
			U = Math.max(U * 0.6, U - over / (TITLE.barY - orbitsTop))
		}
		HOME_CAM.sx = homeX / W
		HOME_CAM.sy = homeY / H
		if (mode === 'intro' || mode === 'reveal' || mode === 'sky' || mode === 'work')
			cam.jump(HOME_CAM)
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
		placeLabels()
		startBtn.style.top = hit.style.top = homeY + 'px'
		startBtn.style.left = hit.style.left = homeX + 'px'
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
		// the text beside the telescope, or under it on a tall window; it scrolls where it cannot fit
		const glanceAt = (left, top, width) =>
			Object.assign(glanceEl.style, {
				left: left + 'px',
				top: top + 'px',
				width: width + 'px',
				maxHeight: H - top - 16 + 'px'
			})
		if (W >= 860 || short) {
			layout.R = Math.min(W * 0.2, H * (short ? 0.32 : 0.34))
			layout.lx = short ? layout.R + 44 : Math.max(layout.R + 60, W * 0.5 - 220)
			layout.ly = H * 0.5 + (short ? 22 : 0)
			const left = layout.lx + layout.R + (short ? 44 : 64)
			glanceAt(left, Math.max(76, H / 2 - 190), Math.min(400, W - left - (short ? 20 : 32)))
		} else {
			layout.R = Math.min(W * 0.32, H * (H < 720 ? 0.16 : 0.2))
			layout.lx = W / 2
			layout.ly = layout.R + 86
			const edge = Math.min(40, Math.max(20, W * 0.04)) // --pad-x in orbit.css
			glanceAt(edge, layout.ly + layout.R + (H < 720 ? 40 : 60), W - 2 * edge)
		}
		if (focus) cam.set(lensCam(focus), 1)
	}

	// ---- planet names: below the planet, or above, right or left when that spot would cover another planet,
	// the star, the moon or another name. Chosen at the home view (on resize and once the font is in), so a
	// name never changes sides during a move.
	function labelFont() {
		const small = W < 700 || short
		ctx.font = (small ? '500 12px' : '500 13px') + ' Montserrat, Inter, system-ui, sans-serif'
		try {
			ctx.letterSpacing = '0.02em'
		} catch {
			/* not available here */
		}
	}
	function tagFont() {
		ctx.font = '500 13px Montserrat, Inter, system-ui, sans-serif'
		try {
			ctx.letterSpacing = '0px'
		} catch {
			/* not available here */
		}
	}
	function labelAt(side, sp, p, lw, zs) {
		const g = (p.size + 14) * zs,
			sx = side.endsWith('<') ? 6 - lw / 2 : side.endsWith('>') ? lw / 2 - 6 : 0 // < and >: slid to one side
		if (side.startsWith('above')) return [sp.x + sx, sp.y - g]
		if (side === 'right') return [sp.x + (p.size + 10) * zs + lw / 2, sp.y + 4]
		if (side === 'left') return [sp.x - (p.size + 10) * zs - lw / 2, sp.y + 4]
		return [sp.x + sx, sp.y + g + 12]
	}
	function placeLabels() {
		labelFont()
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
				const lw = ctx.measureText(p.name).width,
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
	const still = (tween, v) => {
		tween.v = tween.from = tween.to = v
		tween.moving = false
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
	const navEl = $('nav')
	const parK = new Tween(1) // mouse parallax, switched off inside the star so its edge stays still
	let aboutCircle = null // the star's edge on the about page
	let dive = null // set while diving into / out of the star
	let direct = false // between two places that are not home, the orbits and planets stay out of sight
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
	const cornerBtns = [replayBtn]
	const corner = (on) => cornerBtns.forEach((b) => b.classList.toggle('on', on))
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
	// ---- one address per place: /#writing, /#pacioli, /#pacioli+more. Back and forward move the camera ----
	let wanted = null
	const addressOf = (h) => (h ? '#' + h : location.pathname + location.search)
	function setHash(h) {
		if (wanted !== null || location.hash.slice(1).split('/')[0] === h) return
		history.pushState(null, '', addressOf(h))
	}
	let more = false // on the project's page, one step past its close-up
	const PLACES = { __proto__: null, writing: 'writing', contact: 'work', about: 'about' }
	const placeHash = () =>
		focus
			? focus.id + (more ? '+more' : '')
			: Object.keys(PLACES).find((k) => PLACES[k] === place) || ''
	// the place the address asks for. /#writing/<post> is writing with that post's star lit.
	// For an address that is no place, stay here and put the right one back.
	function readHash() {
		const asked = location.hash.slice(1),
			[id, rest] = asked.toLowerCase().split(/[+/]/)
		let h = asked ? placeHash() : ''
		if (PROJECTS.some((p) => p.id === id)) h = id + (rest === 'more' ? '+more' : '')
		else if (PLACES[id]) h = id
		if (id === 'writing' && rest) {
			const s = far.stars.find((q) => q.post && q.post.el.pathname.split('/')[2] === rest)
			if (s) {
				focusPost(s, true)
				return h
			}
		}
		if (h !== asked) history.replaceState(null, '', addressOf(h))
		return h
	}
	window.addEventListener('popstate', () => {
		wanted = readHash()
		queued = flyNext = null
		escLater = false
		turnBack()
	})
	function routeTick() {
		if (wanted === null || navMoving()) return
		const [id, deeper] = wanted.split('+'),
			p = PROJECTS.find((q) => q.id === id)
		if (wanted === placeHash()) {
			wanted = null
			return
		}
		if (p && p === focus && mode === 'page') closePage(false)
		else if (p && p === focus && deeper) seeMore()
		else if (!p) go(PLACES[wanted] || 'projects')
		else if (mode === 'sky') openLens(p)
		else cutTo('projects', p, !!deeper)
	}

	// ---- leaving for a real page (a case study, a post): this place gathers into the black circle, and the
	// page opens out of it (src/scripts/passage.js does the other half) ----
	let stay,
		leaving = false, // only the circle is left, and the page is loading
		flyNext = null // a link followed in the middle of a move is next
	function leaveTo(href, star) {
		if (RM) {
			location.href = href
			return
		}
		if (navMoving()) {
			flyNext = [href, star]
			queued = null
			escLater = false
			return
		}
		gather(() => {
			if (divert(placeHash(), true)) return
			mode = 'away'
			leaving = true
			passOn()
			location.href = href
			// nothing came: give the place back
			stay = setTimeout(() => {
				window.stop()
				reopen()
			}, 20000)
		}, star)
	}
	function reopen() {
		if (!leaving) return
		queued = flyNext = null
		escLater = false
		open(place, focus, more, place === 'writing' && farFocus)
	}
	// the load was stopped (Safari and Firefox may not say so; then the wait above ends it). A step back stops it
	// too, and is answered by turnBack.
	window.navigation?.addEventListener('navigateerror', () => leaving && setTimeout(reopen, 120))
	// another place was asked for while the page was loading
	function turnBack() {
		if (!leaving) return
		leaving = false
		window.stop()
		divert(placeHash(), true)
	}
	// Whatever was asked for while the circle was closing opens from it, instead of `mine` or the page: the last
	// thing pressed wins, then the browser's own Back or Forward.
	function divert(mine, forPage) {
		if (!escLater && queued === null && (wanted === null || (!forPage && wanted === mine)))
			return false
		const went = wanted
		let h = wanted ?? mine
		if (escLater) {
			h = h.endsWith('+more') ? h.slice(0, -5) : ''
			byKey = true
		} else if (queued !== null) h = Object.keys(PLACES).find((k) => PLACES[k] === queued) || ''
		queued = flyNext = wanted = null
		escLater = false
		const [id, deeper] = h.split('+'),
			p = PROJECTS.find((q) => q.id === id),
			to = PLACES[id] || 'projects'
		if (forPage && went === null) setHash(h)
		else if (h !== went) history.replaceState(null, '', addressOf(h)) // never seen: no step of its own
		place = to
		setCur()
		island.setPlace(p ? p.name : island.words[to])
		open(to, p, !!deeper, location.hash.startsWith('#writing/') && farFocus)
		return true
	}
	document.addEventListener('click', (e) => {
		const a = e.target.closest && e.target.closest('a[data-fly]')
		if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
			return
		e.preventDefault()
		// what Back should find again: the star that was lit, or how far down the page was
		const inWriting = place === 'writing' && !focus
		if (inWriting && farFocus)
			history.replaceState(null, '', '#writing/' + farFocus.post.el.pathname.split('/')[2])
		else if (more) history.replaceState({ y: pageEl.scrollTop }, '')
		leaveTo(
			a.href,
			inWriting &&
				far.stars.find((s) => s.post && (s.post.el === a || (a.id === 'wNow' && s === farFocus)))
		)
	})
	window.addEventListener('pageshow', (e) => {
		if (e.persisted) reopen()
	})

	// ======================= state =======================
	let mode = 'intro' // intro | reveal | sky | toLens | lens | splitting | page | merging | toSky,
	// move | gather | away | open (between places), and at each place: work, about, writing; launch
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
	let byStar = false // the star's button is gone once inside: the keyboard goes on from the first link there
	starBtn.addEventListener('click', () => {
		byStar = true
		go('about')
	})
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
		b.addEventListener('focus', () => b.matches(':focus-visible') && setHover(p, true)) // by keyboard
		b.addEventListener('blur', () => setHover(p, false))
		$('pbtns').appendChild(b)
		return b
	})
	pbtns.push(starBtn) // switched on and off with the planets
	function setHover(p, on) {
		p.hovering = on
		if (on) loadShot(p)
	}

	// ======================= flow =======================
	// the black opening plays once per visit
	function noteSeen() {
		try {
			sessionStorage.setItem('orbit', '1')
		} catch {
			/* not available here */
		}
	}
	function start() {
		if (mode !== 'intro') return
		mode = 'reveal'
		t0 = performance.now() - (RM ? 9000 : 0)
		startBtn.classList.add('gone')
		startBtn.inert = true
		hit.classList.add('gone')
		flip.set(1, 1000, easeInOutCubic)
		noteSeen()
		fromDotShown = true
		beginReveal()
	}
	// the star system builds itself: from the black opening, and again after a launch (already white)
	let revealAt = 0,
		fromDotShown = false // the star is already on screen: the dot of the black opening
	// coming from another page of the site, or straight to one place: the page is white from its first paint (index.astro)
	const lit = document.documentElement.classList.contains('lit')
	function beginReveal() {
		mode = 'reveal'
		revealAt = performance.now()
		t0 = revealAt - (RM ? 9000 : 0)
		setScene('projects')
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
		island.placeNow('projects')
		setTimeout(() => {
			nameEl.classList.add('on')
			riseIn(nameParts(), 0)
			showSide(180)
			navEl.classList.add('on')
			setCur()
		}, D(3300))
		setTimeout(() => {
			corner(true)
			riseIn(cornerBtns, 0)
			mode = 'sky'
			pbtns.forEach((b) => b.classList.add('on'))
		}, D(3900))
	}
	function replay() {
		if (mode !== 'sky') return
		mode = 'intro'
		document.documentElement.classList.remove('lit')
		still(flip, 0)
		nameEl.classList.remove('on')
		corner(false)
		sideEl.classList.remove('on')
		navEl.classList.remove('on')
		island.close()
		pbtns.forEach((b) => b.classList.remove('on'))
		startBtn.classList.remove('gone')
		startBtn.inert = false
		hit.classList.remove('gone')
		riseIn([startBtn], 150)
		startBtn.focus()
	}

	// ---- text rise ----
	// Split an element's text into words: <span class="rw"><span class="ri">word</span></span>
	function splitWords(el) {
		if (el.dataset.split === '1') return
		const text = el.textContent
		el.textContent = ''
		// at ordinary spaces: words tied with a no-break space stay one piece
		text.split(/([ \t\n]+)/).forEach((part) => {
			if (!part) return
			if (/^[ \t\n]+$/.test(part)) {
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
	function riseIn(els, startMs) {
		const t0 = startMs || 0
		const lines = linesOf(els),
			all = []
		lines.forEach((line, k) =>
			line.forEach((it) => {
				const d = (t0 + k * LINE_GAP) / 1000 + 's'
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
		return t0 + lines.length * LINE_GAP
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
	// SINK, line by line and quick, as the camera sets off. A line that has not risen yet stays unseen.
	const OUT_GAP = 15
	function riseOut(els) {
		const lines = linesOf(els),
			all = []
		lines
			.flat()
			.map((it) => [it.ri, getComputedStyle(it.ri).opacity])
			.forEach(([ri, o]) => ri.style.setProperty('--seen', o))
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
	const glanceBlocks = () => [
		[$('gName'), $('gLine')],
		[...$('gList').children],
		[$('gMeta')],
		[$('seeMore'), $('closeLens')]
	]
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
			at = focus.lens || { x: 0.5, y: 0.5, width: 2.84 }, // the part worth seeing sits in the middle
			w = at.width * r,
			h = (ih * w) / iw,
			kb = Math.max((2.1 * r) / iw, (2.1 * r) / ih)
		const lookX = COARSE && !RM ? 0.32 * Math.sin(now / 5200) : mx,
			lookY = COARSE ? 0 : my
		// looking around moves the picture a little, and never far enough to show its edge
		const slide = (size, rest, look) => {
			if (size < 2 * r) return size / 2
			const here = Math.min(size - r, Math.max(r, rest * size)),
				room = look > 0 ? size - r - here : here - r
			return here + look * Math.min(room, r * 0.7)
		}
		const dx = x - slide(w, at.x, clamp1(lookX * 2.2)),
			dy = y - slide(h, at.y, clamp1(lookY * 2.2))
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
		ctx.globalAlpha = pic.v // a picture wider than the lens is tall rests on its own soft colours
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

	// one unit per name, the dot kept with the name before it, so no line starts with a dot
	const stackLine = (s) => s.map((t) => t.replace(/ /g, '\u00a0')).join('\u00a0· ')
	function writeGlance(p) {
		glanceEl.scrollTop = 0
		$('gName').textContent = p.name
		$('gLine').textContent = p.line
		const list = $('gList')
		list.innerHTML = ''
		p.glance.forEach((g) => {
			const li = document.createElement('li')
			li.textContent = g
			list.appendChild(li)
		})
		$('gMeta').textContent = stackLine(p.stack)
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
		dimHome()
		corner(false)
		island.setPlace(p.name)
		pbtns.forEach((b) => b.classList.remove('on'))
		// Anchor the camera on the star itself. Now zooming scales the sky around the star,
		// and moving just glides the star to the lens. Both run on the same curve, so they stay in sync.
		cam.jump(anchoredHome(p))
		cam.set(lensCam(p), CAMERA_MS, CAMERA_EASE)
		lens.set(1, CAMERA_MS, CAMERA_EASE)
		setTimeout(
			() => {
				writeGlance(p)
				glanceEl.inert = false
				glanceEl.classList.add('on')
				riseBlocks(glanceBlocks(), 0)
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
		mode = 'toSky'
		setHash('')
		pic.set(0, 260, easeOutCubic)
		const outMs = riseOut(glanceParts())
		glanceEl.inert = true
		setTimeout(() => glanceEl.classList.remove('on'), D(outMs))
		cam.set(anchoredHome(focus), CAMERA_MS, CAMERA_EASE)
		lens.set(0, CAMERA_MS, CAMERA_EASE)
		setTimeout(homeText, D(CAMERA_MS * 0.88))
		island.setPlace('projects')
		setTimeout(
			() => {
				cam.jump(HOME_CAM)
				const i = PROJECTS.indexOf(focus)
				focus = null
				homeAgain()
				if (i >= 0) pbtns[i].focus({ preventScroll: true })
			},
			D(CAMERA_MS + 50)
		)
	}

	// the project page: one piece of the star for each section, all from the case study's own frontmatter
	function buildPage(p) {
		const secs = p.sections
			.map((s) => {
				const n = p.stack.length
				const spectrum =
					s.spectrum && n > 1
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
					' ↗' +
					'</a>'
			)
			.join('')
		pageEl.innerHTML =
			'<div class="page-inner">' +
			'<div class="page-top"><button class="btn line" type="button" data-act="back">back to the planet</button>' +
			'<button class="btn line" type="button" data-act="sky">back to the sky</button></div>' +
			'<h1 class="p-title" id="pTitle">' +
			esc(p.name) +
			'</h1>' +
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
		more = true
		setHash(placeHash())
		buildPage(focus)
		ringOn = []
		// lay the page out invisibly, then find where each section's star will sit
		pageEl.classList.add('measure')
		pageEl.scrollTop = (wanted !== null && history.state?.y) || 0 // forward again: where you were
		targets = Array.from(pageEl.querySelectorAll('.node')).map((n) => {
			const r = n.getBoundingClientRect()
			const cy = r.top + r.height / 2
			return { x: r.left + r.width / 2, y: cy < -40 ? -60 : cy < H + 40 ? cy : H + 60 }
		})
		layoutSpine()
		pageEl.classList.remove('measure')
		mode = 'splitting'
		// Everything starts at once: the panel leaves, the components launch one after another
		// (each launch kicks the telescope smaller), and the page fades in while they are still flying.
		// 1) the panel's lines sink away quickly, and the telescope's details go with them
		const outMs = riseOut(glanceParts())
		glanceEl.inert = true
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
			risePage()
		}, D(inPlace))
		const end = fxEnd()
		setTimeout(() => {
			// NO hand-over: the page's own markers stay hidden and the canvas keeps drawing the very
			// same dots, following the page as it scrolls (two renderers never draw the same dot)
			mode = 'page'
			fx = null
			liveTick()
			const first = pageEl.querySelector('[data-act="back"]')
			if (first) first.focus({ preventScroll: true })
		}, D(end))
	}
	// blocks: the header, then each section (number, heading, text, spectrum), then the footer
	function risePage() {
		const q = (root, sel) => [...root.querySelectorAll(sel)]
		riseBlocks(
			[
				q(pageEl, '.page-top .btn, .p-title'),
				...q(pageEl, '.sec').map((sec) => q(sec, 'h2, p.body, .p-list li, .spectrum, .p-shot')),
				q(pageEl, '.p-foot .btn')
			],
			0
		)
	}
	function closePage(toSky) {
		if (mode !== 'page') return
		more = false
		if (!toSky) setHash(placeHash())
		// measure from where the reader scrolled to, so the stars fly back from the right places
		targets = Array.from(pageEl.querySelectorAll('.node')).map((n) => {
			const r = n.getBoundingClientRect()
			const cy = r.top + r.height / 2
			return { x: r.left + r.width / 2, y: cy < -40 ? -60 : cy > H + 40 ? H + 60 : cy }
		})
		mode = 'merging'
		if (toSky) {
			setHash('')
			island.setPlace('projects')
		}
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
					glanceEl.inert = false
					glanceEl.classList.add('on')
					riseBlocks(glanceBlocks(), 0)
				},
				D(settleAt + 120)
			)
		}
		const mine = fx
		if (toSky)
			setTimeout(
				() => {
					mode = 'lens'
					closeLens()
				},
				D(fx.c + Z0 * SIGMA)
			)
		setTimeout(
			() => {
				pageEl.classList.remove('arriving')
				if (fx === mine) fx = null
				if (toSky) return
				mode = 'lens'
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
		if (island.isOpen()) {
			island.dismiss()
			return
		}
		if (navMoving()) {
			queued = flyNext = null
			escLater = true
			turnBack()
		} else stepOut()
	})
	let escLater = false
	function stepOut() {
		if (mode === 'page') closePage(false)
		else if (mode === 'lens') closeLens()
		else if (mode === 'work' || mode === 'about' || mode === 'writing') {
			byKey = true
			go('projects')
		}
	}

	// ======================= the menu, work and about =======================
	const workEl = $('work'),
		aboutEl = $('about')
	aboutEl.inert = glanceEl.inert = true // hidden places are out of the tab order
	const ABOUT_MS = 2000
	let place = 'projects'

	const aboutRight = () => [
		...$('abRight').querySelectorAll(
			'.ab-avatar, .ab-name, .ab-role, .ab-bio, .ab-k, .ab-edu, .ab-link'
		)
	]
	const aboutLeft = () => [...$('abLeft').querySelectorAll('.ab-k, .ab-build')]
	// split the hidden pages' text now, so nothing shows before it rises
	;[...aboutRight(), ...aboutLeft()].forEach((el) => {
		if (!el.hasAttribute('data-unit')) splitWords(el)
		else wrapUnit(el)
	})

	// ---- the menu (the same island as on every page): here a pick flies there instead of loading a page ----
	const island = createIsland({
		navEl,
		place: 'projects',
		word: navEl.querySelector('.nav-word').textContent,
		intro: !lit,
		pick(key, e) {
			e.preventDefault()
			go(key === 'home' ? 'projects' : key)
		}
	})
	if (document.fonts && document.fonts.ready) document.fonts.ready.then(resize)
	function setCur() {
		island.setCur(place)
	}
	function navMoving() {
		return !['writing', 'sky', 'lens', 'page', 'work', 'about'].includes(mode)
	}
	let navWasMoving = true
	function navWatchMoves() {
		const mv = navMoving()
		if (mv !== navWasMoving) {
			navWasMoving = mv
			if (mv) island.sepIntro()
			else if (island.introWaiting) setTimeout(island.sepIntro, 1200)
		}
		if (!mv && wanted !== null && (escLater || queued !== null)) {
			// what was picked during a Back or Forward comes after it, and wins
			wanted = null
			history.replaceState(null, '', addressOf(placeHash()))
		}
		if (!mv && escLater) {
			escLater = false
			stepOut()
		} else if (!mv && queued !== null) {
			const next = queued
			queued = null
			go(next)
		} else if (!mv && flyNext) {
			const next = flyNext
			flyNext = null
			leaveTo(...next)
		}
	}

	var queued = null
	function go(target) {
		if (navMoving()) {
			queued = target // a pick made mid-move is not lost: it is next, unless another follows
			flyNext = null
			escLater = false
			turnBack()
			return
		}
		if (mode === 'page' || mode === 'lens') {
			if (target !== 'projects') cutTo(target)
			else if (mode === 'page') closePage(true)
			else closeLens()
		} else if (target !== place) travel(target)
	}
	// the menu, the address and the marker name the place you are going to as soon as you leave
	function headFor(to) {
		place = to
		setHash(placeHash())
		setCur()
		island.setPlace(island.words[to])
	}
	// home's own links and buttons can be reached only at home
	const homeOnly = [sideEl, $('pbtns'), replayBtn]
	let homeLive = null
	function liveTick() {
		const on = mode === 'sky'
		if (on !== homeLive) homeOnly.forEach((el) => (el.inert = !on))
		homeLive = on
		const open = mode === 'page'
		if (pageEl.inert === open) pageEl.inert = !open
	}
	// each place has its own name in the tab and in the browser's history
	const homeTitle = document.title,
		TITLES = { writing: 'Writing', work: 'Work with me', about: 'About' }
	function titleTick() {
		if (mode === 'gather' || mode === 'away') return
		const name = focus ? focus.name : TITLES[place],
			title = name ? name + homeTitle.slice(homeTitle.indexOf(' • ')) : homeTitle
		if (document.title !== title) document.title = title
	}
	let byKey = false // left a place with Escape: the keyboard needs somewhere to stand at home
	function homeAgain() {
		mode = 'sky'
		liveTick()
		homeText()
		pbtns.forEach((b) => b.classList.add('on'))
		if (!replayBtn.classList.contains('on')) riseIn(cornerBtns, 0)
		corner(true)
		if (byKey) starBtn.focus({ preventScroll: true })
		byKey = false
	}
	function homeText() {
		if (!nameEl.classList.contains('dim')) return
		nameEl.classList.remove('dim')
		riseIn(nameParts(), 0)
		showSide(120)
	}
	function dimHome() {
		if (!nameEl.classList.contains('dim')) riseOut([...nameParts(), ...sideParts()])
		nameEl.classList.add('dim')
		sideEl.classList.add('dim')
	}

	// ---- travelling. Every place is one move from every other, never by way of home: ----
	// home, about and writing are the same star seen from different distances, so the camera flies straight from
	// one to the other. Everything else (the flight check, a project, a real page) is reached through the black
	// circle: the place you leave gathers into it, and the next one opens out of it.
	// Leaving, the text of a place sinks while the camera sets off.
	const hideText = {
		projects() {
			if (pbtns.includes(document.activeElement)) document.activeElement.blur()
			pbtns.forEach((b) => b.classList.remove('on'))
			PROJECTS.forEach((p) => setHover(p, false))
			corner(false)
			dimHome()
		},
		work() {
			workEl.inert = true
			fc.busy = true
			riseOut([...rowParts(), ...stageParts()])
		},
		about() {
			aboutEl.inert = true
			const out = riseOut([...aboutRight(), ...aboutLeft()])
			setTimeout(() => aboutEl.classList.remove('on'), D(out))
		},
		writing() {
			canvas.style.cursor = ''
			wrEl.inert = true
			const out = riseOut(wrParts())
			setTimeout(() => wrEl.classList.remove('on'), D(out))
		}
	}
	const showText = {
		projects: homeText,
		about() {
			aboutEl.inert = false
			aboutEl.classList.add('on')
			const R = (q) => [...$('abRight').querySelectorAll(q)],
				L = aboutLeft()
			riseBlocks(
				[R('.ab-avatar, .ab-name, .ab-role'), R('.ab-bio'), R('.ab-k, .ab-edu'), R('.ab-link')],
				0
			)
			riseBlocks([L.slice(0, 3), L.slice(3)], BLOCK_GAP)
			if (byStar) aboutEl.querySelector('.ab-link').focus({ preventScroll: true })
			byStar = false
		},
		writing() {
			wrEl.inert = false
			wrEl.classList.add('on')
			riseBlocks(wrBlocks(), 0)
		}
	}
	// the sky exactly as it stands at a place (or in the telescope, at project p), with no move
	function setScene(to, p) {
		if (to === 'about') layoutAbout()
		if (to === 'writing') layoutFar()
		dive = null
		direct = to === 'about' || to === 'writing'
		cam.jump(p ? lensCam(p) : to === 'about' ? aboutCam() : to === 'writing' ? farCam() : HOME_CAM)
		still(farK, to === 'writing' ? 1 : 0)
		still(parK, to === 'about' ? 0 : 1)
		workEl.classList.toggle('on', to === 'work')
		still(lens, p ? 1 : 0)
		still(details, 1)
		;[split, pageDim, pic, focusPull].forEach((tw) => still(tw, 0))
	}
	function travel(to) {
		const from = place
		if (from === 'work' || to === 'work') {
			cutTo(to)
			return
		}
		const ms = from === 'writing' || to === 'writing' ? FAR_MS : ABOUT_MS
		hideText[from]()
		mode = 'move'
		headFor(to)
		direct = from !== 'projects' && to !== 'projects'
		zoomTo(from, to, ms)
		setTimeout(showText[to], D(ms * (to === 'projects' ? 0.88 : 0.7)))
		setTimeout(
			() => {
				mode = to
				setScene(to)
				if (to === 'projects') homeAgain()
			},
			D(ms + 30)
		)
	}
	function zoomTo(from, to, ms) {
		if (from === 'about' || to === 'about') {
			layoutAbout()
			const other = from === 'about' ? to : from
			if (other === 'writing') layoutFar()
			dive = makeDive(other === 'writing' ? farCam() : HOME_CAM)
			// only the zoom moves; the star's place on screen follows from it
			cam.zl.set(Math.log((to === 'about' ? aboutCam() : dive.base).zoom), ms, CAMERA_EASE)
			if (to === 'about') parK.set(0, ms * 0.3, easeOutCubic)
			else parK.set(1, ms, easeInOutCubic)
		} else {
			if (to === 'writing') layoutFar()
			cam.jump(to === 'writing' ? HOME_CAM : farCam())
			cam.set(to === 'writing' ? farCam() : HOME_CAM, ms, CAMERA_EASE)
		}
		if (from === 'writing' || to === 'writing') farK.set(to === 'writing' ? 1 : 0, ms, CAMERA_EASE)
	}
	// ---- the black circle between places: always the same size and on the same spot, here and on every page ----
	const DOT = { x: 0.5, y: 0.42, r: 10 },
		GATHER_MS = 800,
		OPEN_MS = 1200,
		// CAMERA_EASE with less of a wait at the circle's end
		GATHER_EASE = bezier(0.7, 0, 0.55, 1),
		OPEN_EASE = bezier(0.45, 0, 0.3, 1),
		TINY = 0.014 // the rocket, as small as the circle
	const gate = new Tween(0) // 0 = at the place, 1 = only the circle
	let gateAt = null, // the place that is gathering or opening
		gateR = 0, // the size of the star it gathers round, at the place itself
		gatePic = false // the telescope has its picture; without one, its planet is what becomes the circle
	const spot = () => (mode === 'lens' || mode === 'page' ? mode : place)
	const dotCam = (c, zoom) => ({ fx: c.fx, fy: c.fy, zoom, sx: DOT.x, sy: DOT.y })
	// the sky at a place, described as "this star, where it sits on screen"; and how small it is in the circle
	function anchored(at, star) {
		if (at === 'projects') return { cam: HOME_CAM, zoom: 0.02, r: (STAR_R * U) / POSTER.unit }
		const c = farCam()
		if (!star) return { cam: c, zoom: FAR_ZOOM / 90, r: 7 }
		const x = star.dx * far.deg,
			y = star.dy * far.deg,
			px = U * FAR_ZOOM
		return {
			cam: { fx: x, fy: y, zoom: FAR_ZOOM, sx: c.sx + (x * px) / W, sy: c.sy + (y * px) / H },
			zoom: FAR_ZOOM / 90,
			r: starSize(star)
		}
	}
	const aboutDot = () => ({
		fx: 0,
		fy: 0,
		zoom: Math.pow((DOT.r * POSTER.unit) / (STAR_R * U), 1 / 0.55),
		sx: DOT.x,
		sy: DOT.y
	})
	const nodesNow = () =>
		[...pageEl.querySelectorAll('.node')].map((n) => {
			const r = n.getBoundingClientRect(),
				y = r.top + r.height / 2
			return { x: r.left + r.width / 2, y: Math.max(-60, Math.min(H + 60, y)) }
		})
	function gather(then, star) {
		const at = spot()
		mode = 'gather'
		gateAt = at
		if (at === 'lens') {
			const out = riseOut(glanceParts())
			glanceEl.inert = true
			setTimeout(() => glanceEl.classList.remove('on'), D(out))
			details.set(0, 220, easeOutCubic)
			gatePic = pic.v > 0.5 && !!shotLayers(focus)
		} else if (at === 'page') {
			targets = nodesNow()
			pageEl.classList.add('cut')
			pageEl.classList.remove('on')
		} else hideText[at]()
		still(gate, 0)
		gate.set(1, GATHER_MS, GATHER_EASE)
		if (at === 'work') {
			// the rocket stays clear of the words until they have sunk
			setTimeout(() => maskK.set(0, 220, easeOutCubic), rkNarrow() ? 340 : 160)
			rkSet({ ...rkSeed(), yaw: rkc.yaw.v + 1.4 }, GATHER_MS, GATHER_EASE)
		} else if (at === 'about') {
			layoutAbout()
			dive = makeDive(aboutDot())
			cam.zl.set(Math.log(dive.base.zoom), GATHER_MS, GATHER_EASE)
		} else if (at === 'projects' || at === 'writing') {
			const a = anchored(at, star)
			gateR = a.r
			cam.jump(a.cam)
			cam.set(dotCam(a.cam, a.zoom), GATHER_MS, GATHER_EASE)
			parK.set(0, GATHER_MS * 0.6, easeOutCubic)
		}
		setTimeout(
			() => {
				pageEl.classList.remove('cut')
				workEl.classList.remove('on')
				rkIdle()
				then()
			},
			D(GATHER_MS * 0.95)
		)
	}
	// p: a project's close-up; deep: its page, one step further
	function open(to, p, deep, star) {
		const at = p ? (deep ? 'page' : 'lens') : to,
			ms = at === 'about' ? OPEN_MS + 200 : OPEN_MS
		clearTimeout(stay)
		leaving = false
		fx = null
		focus = p || null
		more = !!deep
		dimHome()
		setScene(to, p)
		mode = 'open'
		gateAt = at
		still(gate, 1)
		gate.set(0, ms, OPEN_EASE)
		if (p) {
			loadShot(p)
			writeGlance(p)
			still(details, 0)
			gatePic = !deep && !!shotLayers(p)
			if (deep) openPage(p, ms)
			else
				setTimeout(
					() => {
						glanceEl.inert = false
						glanceEl.classList.add('on')
						riseBlocks(glanceBlocks(), 0)
					},
					D(ms * TEXT_AT)
				)
		} else if (to === 'about') {
			dive = makeDive(aboutDot())
			cam.jump(dive.base)
			cam.zl.set(Math.log(aboutCam().zoom), ms, OPEN_EASE)
		} else if (to !== 'work') {
			const a = anchored(to, star)
			gateR = a.r
			cam.jump(dotCam(a.cam, a.zoom))
			cam.set(a.cam, ms, OPEN_EASE)
			still(parK, 0)
			parK.set(1, ms, easeInOutCubic)
		}
		if (to === 'work') fcEnter()
		else if (!p) setTimeout(showText[to], D(ms * (to === 'about' ? 0.7 : TEXT_AT)))
		setTimeout(
			() => {
				mode = p ? at : to
				gateAt = null
				if (p) {
					if (deep) {
						layoutSpine()
						pageEl.querySelector('[data-act="back"]').focus({ preventScroll: true })
					} else {
						details.set(1, 420, easeOutCubic)
						if (gatePic) [pic, focusPull].forEach((tw) => still(tw, 1))
						else still(pic, 0)
					}
				} else if (to !== 'work') setScene(to)
				if (at === 'projects') homeAgain()
			},
			D(ms + 30)
		)
	}
	function openPage(p, ms) {
		buildPage(p)
		ringOn = []
		pageEl.classList.add('measure', 'arriving')
		pageEl.classList.remove('drawn')
		pageEl.scrollTop = history.state?.y || 0 // back from its case study: where you were
		targets = nodesNow()
		layoutSpine()
		pageEl.classList.remove('measure')
		still(pageDim, 1)
		setTimeout(
			() => {
				pageEl.classList.add('on', 'drawn')
				risePage()
			},
			D(ms * TEXT_AT)
		)
	}
	function cutTo(to, p, deep) {
		const old = focus,
			mine = p
				? p.id + (deep ? '+more' : '')
				: Object.keys(PLACES).find((k) => PLACES[k] === to) || ''
		gather(() => divert(mine) || open(to, p, deep))
		more = !!deep
		focus = p || null
		headFor(to)
		if (p) island.setPlace(p.name)
		focus = old // still on screen while it gathers
	}
	// the rim of the telescope, and round it a second ring with ticks
	function eyepiece(x, y, r, a, now) {
		ring(x, y, r, 0.55 * a, 1)
		const b = a * details.v
		if (b < 0.01) return
		ring(x, y, r + 7, 0.18 * b, 1)
		ctx.strokeStyle = 'rgba(255,255,255,' + 0.35 * b + ')'
		ctx.lineWidth = 1
		for (let k = 0; k < 72; k++) {
			const t = (k / 72) * Math.PI * 2 - Math.PI / 2 + (RM ? 0 : now / 60000),
				len = k % 6 === 0 ? 7 : 3
			ctx.beginPath()
			ctx.moveTo(x + Math.cos(t) * (r + 10), y + Math.sin(t) * (r + 10))
			ctx.lineTo(x + Math.cos(t) * (r + 10 + len), y + Math.sin(t) * (r + 10 + len))
			ctx.stroke()
		}
	}
	// the flight check, a telescope or a project's page on its way into the circle or out of it
	function drawGate(now) {
		gate.update(now)
		const g = mode === 'away' ? 1 : gate.v,
			x = DOT.x * W,
			y = DOT.y * H,
			soft = (a, b) => {
				const q = clamp((g - a) / (b - a))
				return q * q * (3 - 2 * q)
			}
		if (canvas.style.filter) canvas.style.filter = canvas.style.transform = ''
		if (mode === 'away') {
			if (!RM) dot(x, y, DOT.r, 1)
		} else if (gateAt === 'work') {
			rkFrame(now)
			// the circle rides on the rocket, which grows out of it
			const q = clamp((rkc.zl.v / Math.log(TINY) - 0.62) / 0.38)
			dot(rkc.ax.v * W, rkc.ay.v * H, DOT.r * q * q * (3 - 2 * q), 1)
		} else if (gateAt === 'lens') {
			// the eyepiece itself is the circle: it closes over the picture, or opens on it
			const lx = lerp(layout.lx, x, g),
				ly = lerp(layout.ly, y, g),
				full = gatePic ? layout.R : focus.size * 1.9 * Math.pow(3.1, 0.55),
				r = Math.exp(lerp(Math.log(full), Math.log(DOT.r), g))
			dot(lx, ly, r, 1)
			if (gatePic) {
				pic.v = 1 - soft(0.1, 0.55)
				focusPull.v = 1
				drawShot(lx, ly, r - 1, now)
			}
			details.update(now)
			eyepiece(lx, ly, gatePic ? r : lerp(layout.R, DOT.r, g), 1 - soft(0, 0.5), now)
		} else {
			const n = targets.length
			targets.forEach((q, i) => {
				const k = clamp(g * 1.25 - (0.25 * i) / Math.max(1, n - 1))
				dot(lerp(q.x, x, k), lerp(q.y, y, k), 4.5, 1)
			})
			dot(x, y, DOT.r * soft(0.55, 1), 1)
		}
	}
	// the next page starts from the circle this one ended on
	function passOn() {
		try {
			sessionStorage.setItem('passage', String(Date.now()))
		} catch {
			/* storage is off: the page simply appears */
		}
	}
	// from another page of the site, or straight to one place: the page is white with the circle on it from its
	// first paint (.seed), and the place opens out of that. No opening, no stop at home.
	function arrive(to, p, deep, star) {
		mode = 'away'
		noteSeen()
		startBtn.classList.add('gone')
		startBtn.inert = true
		hit.classList.add('gone')
		still(flip, 1)
		t0 = revealAt = performance.now() - 9000 // everything has long been drawn
		fromDotShown = true
		// home's own text is there but stays out of sight from the first frame
		;[nameEl, sideEl].forEach((el) => {
			el.classList.add('snap', 'dim', 'on')
			void el.offsetWidth
			el.classList.remove('snap')
		})
		navEl.classList.add('on')
		focus = p || null
		place = to
		setCur()
		island.placeNow(p ? p.name : island.words[to])
		if (p) loadShot(p)
		// the text splits into lines when it rises, so its fonts come first (but never hold the page up for long)
		Promise.race([
			document.fonts ? document.fonts.ready : null,
			new Promise((done) => setTimeout(done, 500))
		]).then(() => {
			resize()
			open(to, p, deep, star)
		})
	}

	// ======================= work with me: the flight check =======================
	// A line-art rocket in 3D, drawn like the poster: thin lines, a few rings, no shading.
	// Five questions = five checks. Each check flies the camera to a part of the rocket
	// (zoom + spin + tilt on the one shared curve), sweeps a scan ring over it and calls it "go".
	// The last button launches: countdown, ignition, lift-off, white, and the star system is born again.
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
	const rkNarrow = () => rkW < 900 && !(rkH < 480 && rkW > rkH) // on its side, a phone has the wide layout
	let rkFloor = 0 // on a phone the rocket ends just above the question
	const rkBase = () =>
		(rkNarrow() ? Math.min(0.4 * rkH, 0.8 * rkW) : Math.min(0.68 * rkH, 0.42 * rkW)) / 4.9 // px per rocket unit
	const easeInCubic = (t) => t * t * t

	// ---- the model: a body of revolution (its radius at each height) + fins + porthole ----
	// the engine bell, then the skirt, the straight body and a tangent ogive nose
	const BELL = [
		[-0.55, 0.34],
		[-0.44, 0.315],
		[-0.32, 0.275],
		[-0.2, 0.23],
		[-0.1, 0.19],
		[-0.03, 0.16]
	]
	const bellAt = (y) => {
		// a smooth curve through those points
		let i = 0
		while (i < BELL.length - 2 && y > BELL[i + 1][0]) i++
		const [y0, r0] = BELL[i],
			[y1, r1] = BELL[i + 1],
			t = clamp((y - y0) / (y1 - y0)),
			slope = (k) => {
				const a = BELL[Math.max(0, k - 1)],
					b = BELL[Math.min(BELL.length - 1, k + 1)]
				return ((b[1] - a[1]) / (b[0] - a[0])) * (y1 - y0)
			}
		return (
			(2 * t ** 3 - 3 * t ** 2 + 1) * r0 +
			(t ** 3 - 2 * t ** 2 + t) * slope(i) +
			(3 * t ** 2 - 2 * t ** 3) * r1 +
			(t ** 3 - t ** 2) * slope(i + 1)
		)
	}
	const NOSE = 1.45,
		OGIVE = (0.25 + NOSE * NOSE) / 1
	const rAt = (y) =>
		// the outer skin, without the bell
		y < 0.28
			? 0.38 + (0.12 * Math.max(0, y)) / 0.28
			: y <= 3
				? 0.5
				: Math.max(0, Math.sqrt(Math.max(0, OGIVE * OGIVE - (y - 3) ** 2)) - (OGIVE - 0.5))
	// each smooth stretch of it as [height, radius, and which way its surface faces: out, up]
	const stretch = (at, y0, y1, n) =>
		Array.from({ length: n + 1 }, (_, i) => {
			const y = lerp(y0, y1, i / n),
				e = 0.002,
				a = Math.max(y0, y - e),
				b = Math.min(y1, y + e),
				k = (at(b) - at(a)) / (b - a),
				l = Math.hypot(1, k)
			return [y, at(y), 1 / l, -k / l]
		})
	const SKIN = [
		stretch(bellAt, -0.55, -0.03, 16),
		stretch(rAt, 0, 0.28, 8),
		stretch(rAt, 0.28, 3, 90),
		stretch(rAt, 3, 4.449, 48)
	]
	// the rings where two stretches meet, and two more round the body: height, radius, the surfaces
	// below and above, and the stretches below and above
	const EDGES = [
		[-0.55, 0.34, null, SKIN[0][0], 0, 0],
		[-0.03, 0.16, SKIN[0][16], null, 0, 0],
		[0, 0.38, null, SKIN[1][0], 1, 1],
		[0.28, 0.5, SKIN[1][8], SKIN[2][0], 1, 2],
		[1.5, 0.5, SKIN[2][1], SKIN[2][1], 2, 2],
		[1.62, 0.5, SKIN[2][1], SKIN[2][1], 2, 2],
		[3, 0.5, SKIN[2][1], SKIN[2][1], 2, 3]
	]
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
	const RN = 128,
		SINS = [],
		COSS = []
	for (let k = 0; k < RN; k++) {
		SINS.push(Math.sin((k / RN) * Math.PI * 2))
		COSS.push(Math.cos((k / RN) * Math.PI * 2))
	}
	// the outer radius of the whole body (bell included) every 0.01 in height
	const RLUT = Array.from({ length: 501 }, (_, i) => {
		const y = -0.55 + i * 0.01
		return Math.max(y <= -0.03 ? bellAt(y) : 0, y >= 0 ? rAt(y) : 0)
	})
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
	// ---- the parts the checks visit ----
	const PARTS = [
		{
			name: 'payload',
			y0: 3.0,
			y1: 4.38,
			cam: { fy: 1.95, yaw: 0.75, pitch: 0.28, roll: -0.3, zoom: 1.12 } // all of it first, then closer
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
			{
				fx: 0,
				fy: c.fy,
				fz: c.fz || 0,
				yaw,
				pitch: c.pitch,
				roll: c.roll,
				zoom: c.zoom * (i === 0 && rkNarrow() ? 0.7 : 1)
			},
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
				if (q > radAt(hy) + 0.003 && inFin(q, hy)) return true // only the part of the fin outside the body can hide anything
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
				const at = [1.45, 1.507, 1.563, 1.62].map((R) => [R * s, gy, R * co])
				path(at.map((P) => (finHit(P, -1) ? null : V.p(V.v(P[0], P[1], P[2])))))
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

		// The outline and the rings, worked out exactly: seen from the camera (at height cy, distance cr from the
		// axis, in direction ca), the part of a ring that faces it is an arc round ca, `turn` wide on each side.
		const cr = Math.hypot(camM[0], camM[2]) || 1e-6,
			ca = Math.atan2(camM[0], camM[2]),
			cy = camM[1] - lift
		const turn = ([y, r, out, up]) => {
			const c = (out * r - up * (cy - y)) / (out * cr)
			return c >= 1 ? 0 : c <= -1 ? Math.PI : Math.acos(c)
		}
		const onSkin = (y, r, a) => [r * Math.sin(a), y + lift, r * Math.cos(a)]
		const seen = (P) => (finHit(P, -1) ? null : V.p(V.v(P[0], P[1], P[2])))
		const arc = (y, r, a, b, see) => {
			const n = Math.max(2, Math.ceil(((b - a) / (Math.PI * 2)) * RN)),
				pts = []
			for (let k = 0; k <= n; k++) {
				const P = onSkin(y, r, a + ((b - a) * k) / n)
				pts.push(see ? seen(P) : V.p(V.v(P[0], P[1], P[2])))
			}
			return pts
		}
		// left and right edge of each stretch; nothing where all of it faces us, or none
		const outline = SKIN.map((st) => {
			const at = st.map((q) => [q, turn(q)])
			return [-1, 1].map((side) =>
				at.map(([q, t]) => (t > 0 && t < Math.PI ? onSkin(q[0], q[1], ca + side * t) : null))
			)
		})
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
				const n = Math.max(4, Math.ceil(Math.hypot(q1 - q0, y1 - y0) * 72))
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

		// The body, one stretch after the other, the farthest first: each hides what is behind it.
		// Seen from below its base the bell is the nearest, otherwise the farthest.
		const under = cy < 0
		const ring = ([y, r, below, above]) => {
			const t = Math.max(...[below, above].map((q) => (q ? turn([y, r, q[2], q[3]]) : 0))),
				open = !below ? clamp((y - cy) / (0.12 * V.dist)) : 0 // 1 well below an open end: all of its rim shows
			rk.lineWidth = 0.9
			rk.strokeStyle = LN(0.85 * fade)
			if (t > 0) {
				path(arc(y, r, ca - t, ca + t, true))
				rk.stroke()
			}
			if (open > 0 && t < Math.PI) {
				rk.strokeStyle = LN(0.85 * open * fade)
				path(arc(y, r, ca + t, ca + Math.PI * 2 - t, true))
				rk.stroke()
			}
		}
		const order = [0, 1, 2, 3]
		if (under) order.reverse()
		order.forEach((i) => {
			const st = SKIN[i],
				step = [4, 8, 45, 8][i]
			rk.fillStyle = '#000'
			// discs along it, and the outline between them
			rk.beginPath()
			for (let j = 0; j < st.length; j += step) {
				const pts = arc(st[j][0], st[j][1], 0, Math.PI * 2)
				if (pts.some((p) => !p)) continue
				rk.moveTo(pts[0][0], pts[0][1])
				for (const p of pts) rk.lineTo(p[0], p[1])
				rk.closePath()
			}
			rk.fill()
			const [l, m] = outline[i]
			path(
				[...l, ...m.slice().reverse()].filter(Boolean).map((P) => V.p(V.v(P[0], P[1], P[2]))),
				true
			)
			rk.fill()
			// looking into the engine bell: the throat and a few lines down its inside, fading in
			if (i === 0 && belowK > 0) {
				rk.lineWidth = 0.9
				rk.strokeStyle = LN(0.6 * belowK * fade)
				path(arc(-0.03, 0.16, 0, Math.PI * 2))
				rk.stroke()
				rk.strokeStyle = LN(0.3 * belowK * fade)
				for (let k = 0; k < 8; k++) {
					const a = (k / 8) * Math.PI * 2
					path(SKIN[0].map(([y, r]) => V.p(V.v(...onSkin(y, r, a)))))
					rk.stroke()
				}
			}
			rk.strokeStyle = LN(0.95 * fade)
			rk.lineWidth = 1.1
			;[l, m].forEach((side) => {
				path(side.map((P) => P && seen(P)))
				rk.stroke()
			})
			// its rings; one shared by two stretches comes with the nearer
			EDGES.forEach((e) => {
				if ((under ? e[4] : e[5]) === i) ring(e)
			})
		})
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
			// its two rings lie on the skin and bend with it
			;[0.15, 0.105].forEach((rr, j) => {
				const pts = []
				for (let k = 0; k <= 72; k++) {
					const a = (k / 72) * Math.PI * 2,
						y = PORT.y + Math.sin(a) * rr,
						rad = rAt(y),
						th = PORT.ang + Math.asin(clamp1((Math.cos(a) * rr) / rad)),
						slope = (rAt(y + 0.002) - rAt(y - 0.002)) / 0.004,
						v = V.v(rad * Math.sin(th), y + lift, rad * Math.cos(th))
					pts.push(V.face(V.n(Math.sin(th), -slope, Math.cos(th)), v) > 0 ? V.p(v) : null)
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
			const floor = Math.min(0.55 * rkH, fcStage.offsetTop - 14)
			rkFloor = rkFloor ? rkFloor + (floor - rkFloor) * 0.12 : floor
			const clear = fcStage.offsetLeft + fcStage.offsetWidth
			const g = rkNarrow()
				? rk.createLinearGradient(0, rkFloor, 0, rkFloor - 0.09 * rkH)
				: rk.createLinearGradient(clear, 0, clear + rkW * 0.06, 0)
			g.addColorStop(0, 'rgba(0,0,0,' + maskK.v + ')')
			g.addColorStop(1, 'rgba(0,0,0,0)')
			rk.fillStyle = g
			if (rkNarrow()) rk.fillRect(0, rkFloor - 0.09 * rkH, rkW, rkH)
			else rk.fillRect(0, 0, clear + rkW * 0.06, rkH)
			if (rkNarrow()) {
				// and under the menu and the kicker at the top
				const g2 = rk.createLinearGradient(0, 0, 0, 136)
				g2.addColorStop(0, 'rgba(0,0,0,' + maskK.v + ')')
				g2.addColorStop(0.77, 'rgba(0,0,0,' + maskK.v + ')')
				g2.addColorStop(1, 'rgba(0,0,0,0)')
				rk.fillStyle = g2
				rk.fillRect(0, 0, rkW, 136)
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
	const fc = {
		cur: 0,
		reached: 0,
		ans: [null, null, null, null, null],
		label: [null, null, null, null, null],
		name: '',
		email: '',
		busy: false,
		entered: false
	}
	// the answers are kept for this visit, so its own links do not lose them; who is flying is not
	const FC_KEY = 'flight'
	function fcKeep() {
		try {
			sessionStorage.setItem(FC_KEY, JSON.stringify([fc.cur, fc.reached, ...fc.ans.slice(0, 4)]))
		} catch {
			/* not available here */
		}
	}
	try {
		const [cur, reached, ...ans] = JSON.parse(sessionStorage.getItem(FC_KEY)) || []
		if (ans.length === 4) Object.assign(fc, { cur, reached, ans: [...ans, null] })
	} catch {
		/* nothing kept */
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
		fcKeep()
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
					'<p class="fc-q">what does it need?</p>' +
					pills(['hack cleanup', 'repairs', 'new host or email', 'not sure yet'], a[1])
			else
				h +=
					'<p class="fc-q">tell me in a line</p><div class="fc-field" data-unit><input class="fc-in" id="fcLine" type="text" aria-label="tell me in a line" autocomplete="off" placeholder="i have an idea about…" value="' +
					esc(a[1] || '') +
					'"></div><button type="button" class="btn line" id="fcNext">next</button><p class="fc-hint" id="fcHint"></p>'
		} else if (i === 2) {
			h +=
				'<p class="fc-q">' +
				(a[0] === 'i wanna hire you' ? 'when would it start?' : 'when do you need it?') +
				'</p>' +
				pills(['asap', 'this month', 'in a few months', 'no rush'], a[2])
		} else if (i === 3) {
			h +=
				'<p class="fc-q">anything i should know?</p><div class="fc-field" data-unit><textarea class="fc-in" id="fcNote" rows="3" placeholder="' +
				(a[0] === 'i wanna hire you'
					? 'the team, the role, a link…'
					: 'your site, links, what you need…') +
				'" aria-label="your note">' +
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
				'<button type="button" class="btn solid fc-go" id="fcLaunch">send</button><p class="fc-hint" id="fcHint">opens your email app, all filled in.</p>'
		}
		fcStage.innerHTML = h
		fcStage
			.querySelectorAll('.fc-opt')
			.forEach((b) => b.addEventListener('click', () => choose(i, b.dataset.v, b)))
		// what is missing, said once under the button, until the field is touched again
		const hintEl = $('fcHint'),
			rest = hintEl ? hintEl.textContent : ''
		const say = (txt) => {
			if (hintEl.dataset.msg === txt) return
			hintEl.dataset.msg = txt
			hintEl.classList.toggle('wrong', txt !== rest)
			hintEl.textContent = txt
			delete hintEl.dataset.split
			riseIn([hintEl], 0)
		}
		const settle = (el) =>
			['aria-invalid', 'aria-describedby'].forEach((k) => el.removeAttribute(k))
		const hint = (txt, el) => {
			fcStage.querySelectorAll('.fc-in').forEach(settle)
			el.closest('.fc-field').appendChild(hintEl) // right under the line it is about
			say(txt)
			el.setAttribute('aria-invalid', 'true')
			el.setAttribute('aria-describedby', 'fcHint')
			el.focus()
		}
		if (hintEl)
			fcStage.querySelectorAll('.fc-in').forEach((el) =>
				el.addEventListener('input', () => {
					if (!el.hasAttribute('aria-invalid')) return
					settle(el)
					fcStage.appendChild(hintEl)
					say(rest)
				})
			)
		const next = $('fcNext')
		if (next) {
			const field = $('fcLine') || $('fcNote')
			if (field.id === 'fcNote')
				field.addEventListener('input', () => {
					next.textContent = field.value.trim() ? 'next' : 'skip'
				})
			const go = () => {
				if (field.id === 'fcLine' && !field.value.trim()) {
					hint('a few words are enough.', field)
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
				if (!n) {
					hint('every flight needs a pilot: your name?', $('fcName'))
					return
				}
				if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)) {
					hint(
						m ? 'that email doesn’t look right. check it?' : 'the rocket needs a return address.',
						$('fcMail')
					)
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
	const rowParts = () => [
		fcKick,
		...fcList.querySelectorAll('.fc-row'),
		...workEl.querySelectorAll('.fc-more a')
	]

	function choose(i, v, el) {
		if (fc.busy || mode !== 'work') return
		fc.busy = true
		if (i === 1 && fc.ans[1] !== v) fc.ans[1] = v
		if (i === 0 && fc.ans[0] !== v) fc.ans[1] = null // a different "what for" changes the next question
		fc.ans[i] = v
		fcStage.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'))
		if (el) el.classList.add('sel')
		setTimeout(() => {
			if (mode !== 'work') return // left for another place in the meantime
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
				// the answer that was pressed is gone: the keyboard goes on from the new question
				const at = document.activeElement,
					had = at === document.body || fcStage.contains(at) || fcList.contains(at)
				renderStep(ni)
				updateRows()
				riseIn(stageParts(), 0)
				const q = fcStage.querySelector('.fc-q')
				q.tabIndex = -1
				if (had) q.focus({ preventScroll: true })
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
	renderStep(fc.cur)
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
		// the rocket spins up out of the circle, straight into the part being checked
		const p = poseFor(fc.cur)
		rkJump({ ...rkSeed(), yaw: p.yaw - 1.6 })
		rkSet(p, OPEN_MS + 300, OPEN_EASE)
		still(maskK, 0)
		maskK.set(1, OPEN_MS * 0.8)
		riseIn(rowParts(), OPEN_MS * 0.55)
		riseIn(stageParts(), OPEN_MS * 0.75)
		setTimeout(() => {
			fc.busy = false
		}, D(OPEN_MS))
	}
	// the whole rocket as small as the black circle, and in its place
	const rkSeed = () => ({
		fx: 0,
		fy: 1.9,
		fz: 0,
		yaw: 0,
		pitch: 0.4,
		roll: 0.3,
		zoom: TINY,
		ax: DOT.x,
		ay: DOT.y
	})
	// ---- launch ----
	function launch(out) {
		mode = 'launch'
		navEl.classList.remove('on')
		island.close()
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
				'from: ' + fc.name + ' (' + fc.email + ')'
			]
		return (
			'mailto:' +
			DATA.email +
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
		workEl.classList.remove('on')
		workEl.inert = true
		Object.assign(fc, {
			cur: 0,
			reached: 0,
			ans: [null, null, null, null, null],
			name: '',
			email: '',
			busy: false,
			entered: false
		})
		fcKeep()
		maskK.v = maskK.from = maskK.to = 1
		maskK.moving = false
		place = 'projects'
		setCur()
		setHash('')
		fromDotShown = false
		beginReveal()
		// a mail app may not open, so the address stays on screen too
		setTimeout(() => {
			if (place !== 'projects' || focus) return // already gone elsewhere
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
			// its edge crosses the top, under the menu, highest right of the middle; the star fills the rest
			const top = 94,
				drop = Math.min(0.15 * W, 0.16 * H), // how much lower the edge is at the left
				dx = 0.75 * W
			R = (dx * dx + drop * drop) / (2 * drop)
			a = dx
			b = top + R
		} else {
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
			// the text starts below the edge, and what scrolls up ends at it
			const pad = parseFloat(getComputedStyle($('abLeft')).paddingLeft) || 20,
				edge = b - Math.sqrt(R * R - (a - pad) * (a - pad))
			$('abRight').style.cssText = 'padding-top:' + Math.round(edge + 36) + 'px'
			$('abLeft').style.cssText = ''
			aboutEl.style.clipPath = `circle(${(R - 2).toFixed(1)}px at ${a.toFixed(1)}px ${b.toFixed(1)}px)`
			return
		}
		aboutEl.style.clipPath = ''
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
	// the star at the place on the other end, small, and the huge star on the about page). The zoom runs on the
	// shared curve; the star's screen position is derived from its size every frame, so it can only grow, never slide.
	function makeDive(base) {
		const { a, b, R } = aboutCircle,
			x = base.sx * W,
			y = base.sy * H,
			r0 = ((STAR_R * U) / POSTER.unit) * Math.pow(base.zoom, 0.55)
		return {
			base,
			px: (R * x - r0 * a) / (R - r0),
			py: (R * y - r0 * b) / (R - r0),
			c0x: x,
			c0y: y,
			zl0: Math.log(base.zoom)
		}
	}
	function applyDive() {
		if (!dive) return
		const k = Math.exp(0.55 * (cam.zl.v - dive.zl0)) // how many times bigger the star is than at the other end
		cam.sx.v = (dive.px + (dive.c0x - dive.px) * k) / W
		cam.sy.v = (dive.py + (dive.c0y - dive.py) * k) / H
	}
	// ---- writing: the camera pulls back until this whole system is one star, Sirius, in its constellation.
	// The other stars of Canis Major, at their real places, are the posts (newest on the brightest).
	const FAR_ZOOM = 0.03,
		FAR_MS = 2000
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
	const wrParts = () => [...wrEl.querySelectorAll('.w-now, .w-k, .w-link, .w-all')]
	const wrBlocks = () => [
		[$('wNow')],
		[wrEl.querySelector('.w-all')],
		...[...wrEl.querySelectorAll('.w-group')].map((g) => [...g.querySelectorAll('.w-k, .w-link')])
	]
	// one piece is always in focus: set large on the left, ringed in the sky. The index and the stars both choose it.
	let farFocus = null,
		farSwap = null
	function focusPost(s, instant) {
		if (s === farFocus) return
		if (farFocus) farFocus.post.el.classList.remove('lit')
		farFocus = s
		s.post.el.classList.add('lit')
		const write = () => {
			$('wTitle').textContent = s.post.title
			$('wLine').textContent = s.post.line
			$('wNow').href = s.post.el.href
		}
		if (farSwap) farSwap.cancel()
		if (instant || RM) {
			write()
			return
		}
		farSwap = $('wIn').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 90, fill: 'forwards' })
		farSwap.onfinish = () => {
			write()
			farSwap.cancel() // or its last frame (invisible) would hold for good
			farSwap = $('wIn').animate(
				[
					{ opacity: 0, transform: 'translateY(8px)' },
					{ opacity: 1, transform: 'none' }
				],
				{ duration: 420, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
			)
		}
	}
	wrEl.querySelectorAll('.w-link').forEach((a) => {
		const s = far.stars[a.dataset.i]
		if (!s || !s.post) return
		s.post.el = a
		a.addEventListener('mouseenter', () => focusPost(s))
		a.addEventListener('focus', () => focusPost(s))
	})
	focusPost(far.stars[DATA.lead], true)
	// the stars can be pointed at too (the list holds the real links, so these stay out of the tab order)
	const nearestStar = (e) => {
		let b = null
		far.stars.forEach((s) => {
			const d = Math.hypot(e.clientX - s.at.x, e.clientY - s.at.y)
			if (s.post && d < 26 && (!b || d < b.d)) b = { s, d }
		})
		return b && b.s
	}
	canvas.addEventListener('pointermove', (e) => {
		const s = mode === 'writing' ? nearestStar(e) : null
		if (s) focusPost(s)
		canvas.style.cursor = s ? 'pointer' : ''
	})
	canvas.addEventListener('click', (e) => {
		const s = mode === 'writing' ? nearestStar(e) : null
		if (!s) return
		history.replaceState(null, '', '#writing/' + s.post.el.pathname.split('/')[2])
		leaveTo(s.post.el.href, s)
	})
	wrParts().forEach((el) => (el.hasAttribute('data-unit') ? wrapUnit(el) : splitWords(el)))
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
	const starSize = (s) => (1.4 + (4.7 - s.mag) * 1.05) * (s.post ? 1 : 0.7)
	function drawFar(S, now, k) {
		const a = clamp((farK.v - 0.35) / 0.65) * k
		if (a <= 0) return
		const c = S(0, 0, 0.5),
			at = { sirius: c }
		far.stars.forEach((s) => {
			s.at = at[s.name] = S(s.dx * far.deg, s.dy * far.deg, 0.5)
			s.hover += ((s === farFocus ? 1 : 0) - s.hover) * 0.14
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
			const r = starSize(s),
				tw = RM || whiteMode ? 1 : 0.88 + 0.12 * Math.sin(now / 700 + i * 2.1)
			glow(s.at.x, s.at.y, r, 0.7 * a * tw, 5)
			dot(s.at.x, s.at.y, r, (s.post ? 1 : 0.4) * a * tw)
			if (s.hover > 0.01)
				ring(s.at.x, s.at.y, r + (W < 700 ? 3 : 6) + 3 * s.hover, 0.7 * s.hover * a, 0.8)
		})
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
	let seedEl = $('seed')
	let ringOn = [] // 'see more': how far the ring is in, for each section
	let frozen = false // the sky behind the flight check: wiped once, then left alone
	function frame(now) {
		navWatchMoves()
		flipTick(now)
		driftTick(now)
		routeTick()
		liveTick()
		titleTick()
		// on the flight check there is no sky: wipe it once and draw only the rocket
		if (mode === 'work' || mode === 'launch') {
			if (launching && now - launching.t0 > 7000) finishLaunch()
			if (mode === 'work' || mode === 'launch') {
				if (!frozen) {
					// wiped first: with reduced motion the last frame is still the place you left
					ctx.fillStyle = '#000'
					ctx.fillRect(0, 0, W, H)
					frozen = true
				}
				if (canvas.style.filter) canvas.style.filter = canvas.style.transform = ''
				rkFrame(now)
				requestAnimationFrame(frame)
				return
			}
		}
		frozen = false
		mx += (tx - mx) * 0.04
		my += (ty - my) * 0.04
		ctx.fillStyle = '#000'
		ctx.fillRect(0, 0, W, H)
		const cx = homeX,
			cy = homeY

		if (seedEl) {
			seedEl.remove() // from here on the circle is drawn on the canvas
			seedEl = null
		}
		if (mode === 'away' || gateAt === 'work' || gateAt === 'lens' || gateAt === 'page') {
			drawGate(now)
			requestAnimationFrame(frame)
			return
		}
		if (mode === 'intro') {
			const p = (Math.sin(now / 900) + 1) / 2
			glow(cx, cy, 3.2, 0.6 + p * 0.4)
			dot(cx, cy, 2.6 + p * 0.5, 0.95)
			ring(cx, cy, 13 + p * 4, 0.14 + p * 0.12, 1)
			requestAnimationFrame(frame)
			return
		}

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
		parK.update(now)
		gate.update(now)
		const g = gateAt ? gate.v : 0 // how far this place has gone into the black circle
		rkIdle()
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
		if (blurPx > 0.05) {
			canvas.style.filter = 'blur(' + blurPx.toFixed(2) + 'px)'
			// a hair larger while it is soft, or the blur would show the edge of the canvas as a line
			canvas.style.transform = 'scale(' + (1 + (6 * blurPx) / Math.min(W, H)).toFixed(5) + ')'
		} else if (canvas.style.filter) canvas.style.filter = canvas.style.transform = ''
		// a gentle growth as the black bubble opens: the universe expands into place
		const ex = 0.86 + 0.14 * easeOutCubic(clamp((t - 1100) / 2200))
		const par = (1 - lens.v) * parK.v // parallax fades out inside the telescope and the star
		const S = (x, y, depth) => ({
			x: cam.sx.v * W + (x * ex - cam.fx.v) * U * zoom - mx * 14 * (depth || 1) * par,
			y: cam.sy.v * H + (y * ex - cam.fy.v) * U * zoom - my * 14 * (depth || 1) * par
		})
		const dim = 1 - pageDim.v * 0.75

		// ---- text and the telescope rim: lines stay clear of them ----
		const holes = [],
			near = direct ? 0 : clamp(1 - farK.v / 0.55) * (1 - clamp((g - 0.6) / 0.4)) // near: the system itself, fading as it shrinks to a point
		labelFont()
		// names stay on screen at home; once the camera goes in, they leave with their planets
		const slack = 2 * U * Math.max(0, zoom - 1)
		const projPos = PROJECTS.map((p) => {
			const sp = S(p.x, p.y)
			p.hover += ((p.hovering ? 1 : 0) - p.hover) * 0.12
			const label = p.name
			const lw = ctx.measureText(label).width
			const at = labelAt(p.side, sp, p, lw, zs),
				lx = Math.max(lw / 2 + 14 - slack, Math.min(W - lw / 2 - 14 + slack, at[0])),
				ly = at[1]
			// every name is shown at rest (readable grey), and full on hover
			const la =
				Math.max(LABEL_REST, p.hover) *
				easeOutCubic(clamp((t - p.birth) / 700)) *
				(1 - lens.v) *
				near *
				clamp((zoom - 0.8) / 0.2)
			if (la > 0.02) holes.push({ x: lx - lw / 2 - 10, y: ly - 15, w: lw + 20, h: 22, own: p })
			return { sp, label, lx, ly, la, ta: p.tag ? p.hover * la : 0 }
		})
		// pointed at, a planet also says what it is, in one small line by its name
		tagFont()
		projPos.forEach((q, i) => {
			if (q.ta < 0.02) return
			const tw = ctx.measureText(PROJECTS[i].tag).width
			q.tx = Math.max(tw / 2 + 14, Math.min(W - tw / 2 - 14, q.lx))
			const w = (tw + 20) * q.ta // the lines draw back as it fades in
			q.ty = q.ly + (PROJECTS[i].side.startsWith('above') ? -18 : 18)
			holes.push({ x: q.tx - w / 2, y: q.ty - 13, w, h: 20, own: PROJECTS[i] })
		})
		labelFont()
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
				fx || mode === 'lens' || mode === 'splitting' || mode === 'page' || mode === 'merging'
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
		drawStars(bgStars, day * (1 - g))
		drawStars(nightStars, 1 - day)

		// inside the star every orbit is far off screen, and from the constellation it has shrunk away: draw none of it
		const system = near > 0 && !(0.1 * U * zoom > 2 * Math.hypot(W, H) && !focus)
		// ---- the lines: three rings and four orbits, thin, drawing themselves in ----
		if (system) {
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
		}

		// ---- the star, its tiny moon (Sirius B), and the planets (the projects) ----
		const k = (U / POSTER.unit) * zs
		const se = easeOutCubic(clamp((t - 1200) / 700))
		drawFar(S, now, 1 - clamp((g - 0.6) / 0.4))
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
			(W < 900 ? 30 : 62) + 6000 * burst,
			0.85 * dim * lerp(1, 0.12, lens.v) * (1 - g),
			now
		)
		glow(ce.x, ce.y, starR, sa * dim * (1 - lens.v), 5)
		dot(ce.x, ce.y, gateAt === 'writing' ? starR * (1 - g * g) : starR, sa * dim)
		// the black circle: what everything here gathers into (inside the star, the star itself is the circle)
		if (g > 0 && gateAt !== 'about')
			dot(cam.sx.v * W, cam.sy.v * H, lerp(gateR, DOT.r, g), clamp(g * 6))
		const me = easeOutCubic(clamp((t - 1700) / 700))
		if (me > 0 && system) {
			const mp = S(moon.x, moon.y)
			dot(mp.x, mp.y, moon.r * k, me * dim * near)
		}
		PROJECTS.forEach((p, i) => {
			const { sp, label, lx, ly, la, ta, tx, ty } = projPos[i]
			const e = easeOutCubic(clamp((t - p.birth) / 700))
			if (!system || e <= 0 || p === focus || behindText(sp, true)) return // a planet is never hidden by a name
			dot(sp.x, sp.y, p.size * zs * (0.3 + 0.7 * e), e * dim * near)
			// on hover: a thin ring; the project's name is always there
			if (p.hover > 0.01)
				ring(sp.x, sp.y, (p.size + 6 + 3 * p.hover) * zs, 0.6 * p.hover * dim, 0.8)
			if (la > 0.01) {
				ctx.textAlign = 'center'
				ctx.fillStyle = 'rgba(232,232,228,' + (la * dim).toFixed(3) + ')'
				ctx.fillText(label, lx, ly)
				if (ta > 0.02) {
					tagFont()
					ctx.fillStyle = 'rgba(232,232,228,' + (ta * 0.62 * dim).toFixed(3) + ')'
					ctx.fillText(p.tag, tx, ty)
					labelFont()
				}
			}
		})
		// the real buttons follow, all at once: a style write between text draws makes the browser recompute styles
		const place2d = (b, q) =>
			(b.style.transform = 'translate(' + q.x.toFixed(1) + 'px,' + q.y.toFixed(1) + 'px)')
		place2d(starBtn, ce)
		projPos.forEach(({ sp }, i) => place2d(pbtns[i], sp))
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
		const settled =
			fx || mode === 'lens' || mode === 'splitting' || mode === 'page' || mode === 'merging'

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
			eyepiece(lx, ly, r, ra, now)
			if (det > 0.01) {
				const rd = ra * det
				ctx.lineWidth = 1
				ctx.strokeStyle = 'rgba(255,255,255,' + 0.35 * rd * (1 - pic.v) + ')' // no scratches on the picture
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
				// the ring is round the section being read, and passes on as the page scrolls
				const end = pageEl.scrollTop + pageEl.clientHeight >= pageEl.scrollHeight - 2
				let here = 0
				for (let i = 1; i < n; i++) if (end || (targets[i] && targets[i].y < H * 0.45)) here = i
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
					// the ring grows in smoothly over the last part of the landing (and out at take-off)
					const rp = clamp((p.pi - 0.94) / 0.06),
						on = (ringOn[i] = lerp(ringOn[i] ?? +(i === here), +(i === here), RM ? 1 : 0.14)),
						ra = rp * rp * (3 - 2 * rp) * on
					if (ra > 0.001) ring(p.x, p.y, lerp(7, 11.5, ra), 0.35 * ra, 1)
				}
			}
		}

		requestAnimationFrame(frame)
	}
	requestAnimationFrame(frame)
	linesOf([...nameParts(), ...sideParts()])
	resize() // measured with the text in its final pieces
	const first = readHash(),
		[deep, deeper] = first.split('+'),
		deepProject = PROJECTS.find((p) => p.id === deep)
	if (deepProject) arrive('projects', deepProject, !!deeper)
	else if (PLACES[deep])
		arrive(PLACES[deep], null, false, location.hash.startsWith('#writing/') && farFocus)
	else if (lit) arrive('projects')
	else setTimeout(anyStart, 6000)
})()
