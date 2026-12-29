/* eslint-disable no-undef, @typescript-eslint/ban-ts-comment */
// @ts-nocheck
// The orbit home page: every animation is computed live here, no library, no video.
// Started from the "expand the universe" handoff (branch orbit/4-nav-springy).
import { sirius, constellation, figure } from './sky.js'
import { drawEmblem } from './emblems.js'
import { bezier, clamp } from '../ease.js'
import { createIsland } from '../island.js'
import { lensAt } from '../lens.js'
import { apart, DHAKA, skyOver } from '../daylight'
import { prefetch } from 'astro:prefetch'
;(function () {
	// ======================= the content (written into the page by src/pages/index.astro) =======================
	const DATA = JSON.parse(document.getElementById('orbit-data').textContent)
	// five of the poster's planets (x, y, size), spread round the star; the first project gets the largest
	const SPOTS = [
		[168.4, 122.9, 4.48],
		[464.5, 397, 4.3],
		[352, 141.5, 3.6],
		[195.2, 328.6, 4.41],
		[355.5, 518.3, 4.15]
	]
	// every project has a close-up; the first five are also planets. The others have nothing at home: their
	// close-up looks at a spot in the empty sky, far from everything that is drawn
	const PROJECTS = DATA.projects,
		PLANETS = PROJECTS.slice(0, SPOTS.length),
		NOWHERE = [2850, 290, 4.15]
	// poster px -> sky units (1 unit = 250 poster px), centred on the star
	const POSTER = { sx: 347.3, sy: 289.5, unit: 250 }
	PROJECTS.forEach((p, i) => {
		const [x, y, r] = SPOTS[i] || NOWHERE
		p.x = (x - POSTER.sx) / POSTER.unit
		p.y = (y - POSTER.sy) / POSTER.unit
		p.r = r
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
		sideEl.querySelector('.s-all a'),
		sideEl.querySelector('.s-time'),
		$('gh').parentNode,
		$('ghLine'),
		...sideEl.querySelectorAll('.s-icon, .s-cv')
	]
	const RM = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
	// ---- a year on GitHub: a dot a day. They arrive in a wave, oldest week first; the pointer parts them, and
	// the day it is on holds its place, with a ring round it and its number below ----
	const year = (() => {
		const svg = $('gh'),
			line = $('ghLine'),
			at = $('ghAt'),
			link = svg.parentNode,
			total = line.textContent,
			{ from, counts } = DATA.activity,
			dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }),
			pitch = svg.viewBox.baseVal.height / 7,
			REACH = pitch * 4.2, // how far from the pointer a dot gives way
			PUSH = pitch * 0.95
		const dots = [...svg.querySelectorAll('circle:not(#ghAt)')].map((el, i) => {
			const col = Math.floor(i / 7),
				row = i % 7
			return {
				el,
				x: (col + 0.5) * pitch,
				y: (row + 0.5) * pitch,
				r: +el.getAttribute('r'),
				wait: col * 13 + row * 26,
				dx: 0,
				dy: 0,
				vx: 0,
				vy: 0
			}
		})
		let born = 0, // when the wave set off
			point = null, // the pointer, in the drawing's own units
			day = -1,
			grow = 0, // of the day under the pointer
			raf = 0,
			last = 0
		function tick(now) {
			const step = Math.min(3, (now - last) / 16.7)
			last = now
			let busy = false
			grow += ((day >= 0 ? 1 : 0) - grow) * (1 - Math.pow(0.8, step))
			dots.forEach((d, i) => {
				let tx = 0,
					ty = 0
				if (point && i !== day) {
					const ax = d.x - point.x,
						ay = d.y - point.y,
						far = Math.hypot(ax, ay) || 1
					if (far < REACH) {
						const k = (PUSH * Math.pow(1 - far / REACH, 2)) / far
						tx = ax * k * 2
						ty = ay * k * 2
					}
				}
				d.vx = (d.vx + (tx - d.dx) * 0.055 * step) * Math.pow(0.8, step)
				d.vy = (d.vy + (ty - d.dy) * 0.055 * step) * Math.pow(0.8, step)
				d.dx += d.vx * step
				d.dy += d.vy * step
				const k = easeOutCubic(clamp((now - born - d.wait) / 620)),
					moving =
						Math.abs(d.vx) + Math.abs(d.vy) + Math.abs(d.dx - tx) + Math.abs(d.dy - ty) > 0.01
				if (!moving && k === 1 && i !== day && d.still) return
				d.still = !moving && k === 1 && i !== day
				busy ||= !d.still
				if (d.still && !tx && !ty) d.dx = d.dy = 0
				d.el.setAttribute('cx', (d.x + d.dx).toFixed(2))
				d.el.setAttribute('cy', (d.y + d.dy - (1 - k) * pitch).toFixed(2))
				d.el.setAttribute('r', (d.r * k + (i === day ? 0.5 * grow : 0)).toFixed(2))
			})
			at.style.opacity = grow > 0.01 ? grow : 0
			raf = busy || grow > 0.01 ? requestAnimationFrame(tick) : 0
		}
		const wake = () => {
			if (raf || RM) return
			last = performance.now() - 16.7
			raf = requestAnimationFrame(tick)
		}
		link.addEventListener('pointermove', (e) => {
			const b = svg.getBoundingClientRect(),
				k = svg.viewBox.baseVal.width / b.width,
				x = (e.clientX - b.left) * k,
				y = (e.clientY - b.top) * k,
				col = Math.floor(x / pitch),
				row = Math.floor(y / pitch),
				i = col * 7 + row,
				on = row >= 0 && row < 7 && col >= 0 && i < counts.length
			point = { x, y }
			if (e.pointerType === 'mouse' && on) {
				if (i !== day) grow *= 0.4
				if (day >= 0) dots[day].still = false
				day = i
				at.setAttribute('cx', dots[i].x)
				at.setAttribute('cy', dots[i].y)
				if (RM) at.style.opacity = 1
				line.textContent =
					(counts[i] || 'no') +
					(counts[i] === 1 ? ' contribution, ' : ' contributions, ') +
					dayFmt.format(Date.parse(from) + i * 86400000)
			}
			wake()
		})
		;['pointerleave', 'pointercancel'].forEach((ev) =>
			link.addEventListener(ev, () => {
				point = null
				if (day >= 0) dots[day].still = false
				day = -1
				if (RM) at.style.opacity = 0
				line.textContent = total
				wake()
			})
		)
		return {
			arrive(delay) {
				if (RM) return
				born = performance.now() + delay
				dots.forEach((d) => {
					d.still = false
					d.el.setAttribute('r', 0)
				})
				wake()
			}
		}
	})()
	const nameParts = () => [$('nm'), $('what'), $('does')] // the name, then the role and the work, a line later each
	function showSide(delay) {
		sideEl.classList.remove('dim')
		sideEl.classList.add('on')
		riseIn(sideParts(), delay || 0)
		year.arrive((delay || 0) + 700)
	}
	const glanceEl = $('glance')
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
	const clamp1 = (v) => Math.max(-1, Math.min(1, v))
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
	PLANETS.forEach((p, i) => {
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
		PLANETS.forEach((p) => {
			const d = p.drift
			;[p.x, p.y] = onLine(d.o, d.a + d.amp * Math.sin(driftT * d.w))
		})
	}
	const STAR_R = 5 // poster px
	const moon = { x: P2U(30.4 * 0.62), y: P2U(30.4 * 0.785), r: 1.8 } // Sirius B: the tiny dot on the first ring
	// the whole composition (orbits + title) is centred on screen, not the star
	const COMP = { cx: P2U(250 - POSTER.sx), cy: P2U(367 - POSTER.sy), w: P2U(470), h: P2U(650) }
	const TITLE = { barY: P2U(612 - POSTER.sy) }
	PLANETS.forEach((p, i) => {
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
	// inside the star, its rays reach out where the pointer is
	const finger = { x: 0, y: 0, tx: 0, ty: 0, on: false, v: 0 }
	addEventListener('pointermove', (e) => {
		if (e.pointerType !== 'mouse' || RM) return
		finger.tx = e.clientX
		finger.ty = e.clientY
		if (finger.v < 0.01) [finger.x, finger.y] = [finger.tx, finger.ty]
		finger.on = true
	})
	document.documentElement.addEventListener('pointerleave', () => (finger.on = false))
	// What follows the pointer goes a share of the way in every frame. The shares are for 60 frames a second; this is
	// the same speed at any other rate (a fast screen shows three times as many).
	let sixtieths = 1, // how long the last frame took
		frameAt = 0
	const follow = (share) => 1 - Math.pow(1 - share, sixtieths)
	function drawRays(x, y, r0, len, cap, a, now) {
		if (a < 0.01 || len < 0.3) return
		len = cap * (1 - Math.exp(-len / cap)) // huge star, short rays: the longest still leave the text alone
		const gap = (Math.PI * 2 * (r0 + len * 0.3)) / RAYS
		const air = 2 + 2.5 * clamp((r0 - 60) / 300) // the edge of a huge star is not hatched
		const huge = finger.v * clamp((r0 - 300) / 300)
		ctx.lineWidth = 0.8
		for (let step = RAYS / 16, first = true; step >= 1; step /= 2, first = false) {
			const k = first ? 1 : clamp((gap * step - air) / 1.4) // this half fades in once there is room for it
			if (k <= 0) break
			ctx.strokeStyle = 'rgba(255,255,255,' + (a * k).toFixed(3) + ')'
			// each by itself: a plain line is the cheapest thing there is to draw (see wipe)
			for (let i = first ? 0 : step; i < RAYS; i += first ? step : step * 2) {
				const q = rays[i],
					x0 = x + q.cos * r0,
					y0 = y + q.sin * r0
				if (x0 < -cap || x0 > W + cap || y0 < -cap || y0 > H + cap) continue
				const flick = RM ? 0 : twinkle * Math.sin(now * q.w + q.ph)
				let l = len * q.len * (1 + flick)
				if (huge > 0.01) {
					const d = Math.hypot(x0 - finger.x, y0 - finger.y) / 80
					if (d < 3) l = Math.min(Math.max(l, cap * 0.94), l + huge * len * 0.55 * Math.exp(-d * d))
				}
				ctx.beginPath()
				ctx.moveTo(x0, y0)
				ctx.lineTo(x0 + q.cos * l, y0 + q.sin * l)
				ctx.stroke()
			}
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
		safe = 0, // what a notch takes from the side
		dpr = 1
	const layout = { lx: 0, ly: 0, R: 0 }
	// Some browsers shrink the page for the keyboard: the sky keeps its size meanwhile, only the form moves up.
	const typing = () =>
		window.innerWidth === W &&
		window.innerHeight < H &&
		!!document.activeElement?.matches('.fc-in') &&
		matchMedia('(pointer: coarse)').matches
	const holdSize = (on) =>
		document.querySelectorAll('canvas').forEach((c) => (c.style.height = on ? H + 'px' : ''))
	document.addEventListener('focusout', () =>
		setTimeout(() => window.innerHeight !== H && window.dispatchEvent(new Event('resize')), 300)
	)
	function resize() {
		if (typing()) {
			holdSize(true)
			return
		}
		holdSize(false)
		dpr = Math.min(window.devicePixelRatio || 1, 2)
		W = window.innerWidth
		H = window.innerHeight
		safe = parseFloat(getComputedStyle(sideEl).scrollMarginLeft) || 0
		// the composition takes ~60% of the height (or 72% of the width), leaving plenty of empty space
		short = H < 480 && W > H && W >= 480 // a phone on its side: the list stays beside the orbits
		// the list sits beside the orbits on a wide window, and under them on a tall one
		const beside = short || (W >= 700 && W > H),
			sideW = short ? 240 : 280,
			sideGap = short ? 40 : 72
		sideEl.classList.toggle('stacked', !beside)
		$('sArrow').textContent = beside ? '→' : '↑' // point at the orbits
		U = Math.min(
			((short ? 0.61 : beside ? 0.6 : W >= 700 ? 0.56 : H < 720 ? 0.48 : 0.56) * H) / COMP.h,
			(beside ? Math.min(0.72 * W, W - sideW - sideGap - 48) : (W < 700 ? 0.88 : 0.72) * W) / COMP.w
		)
		const orbitsLeft = P2U(22 - POSTER.sx),
			orbitsTop = P2U(17 - POSTER.sy)
		sideEl.style.maxHeight = ''
		for (let pass = 0; pass < 3; pass++) {
			homeX = W / 2 - COMP.cx * U
			homeY = H / 2 - COMP.cy * U
			if (short) homeY = 62 - orbitsTop * U
			if (!beside) homeY = Math.min(homeY, 84 - orbitsTop * U) // the top of the orbits, just under the menu
			// not enough room on the left for the list: the orbits and the name move over
			let shift = beside ? Math.max(0, 24 + sideW + sideGap - (homeX + orbitsLeft * U)) : 0
			// on a phone on its side the list and the orbits stand in the middle as one group
			if (short) {
				const left = homeX + orbitsLeft * U - sideGap - sideW,
					right = homeX + (COMP.cx + COMP.w / 2) * U
				shift = 24 + safe - left
				// (on a small one it stands at the left edge: the names need what is left on the other side)
				if (W >= 700) shift = Math.max(shift, (W - left - right) / 2)
			}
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
			if (over <= 0) {
				// an upright tablet has room to spare: the whole of it stands nearer the middle
				if (W >= 600) {
					const down = Math.min(0.42 * -over, 0.12 * H)
					homeY += down
					nameEl.style.top = barY + down + 'px'
					sideEl.style.top = top + down + 'px'
				}
				break
			}
			// zoomed in so far that it cannot fit: the list scrolls
			if (pass === 2) sideEl.style.maxHeight = Math.max(44, H - top - 8) + 'px'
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
		canvas.width = Math.round(W * dpr)
		canvas.height = Math.round(H * dpr)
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
		Object.assign(layout, lensAt(W, H, safe))
		// where the text has to scroll, the links stay in reach with the buttons
		const ways = glanceEl.querySelector('.g-all'),
			row = short || H < 660 ? glanceEl.querySelector('.g-actions') : glanceEl
		if (ways.parentNode !== row) row.append(ways)
		if (layout.beside) {
			const left = layout.lx + layout.R + (short ? (W < 620 || H < 340 ? 32 : 44) : 64)
			// on its side, a phone has the room for all three ways out in one row, and needs it
			glanceAt(
				left,
				Math.max(H < 380 ? 72 : 76, H / 2 - 190),
				Math.min(short ? 500 : 400, W - left - (short ? 20 + safe : 32))
			)
		} else {
			const edge = Math.min(40, Math.max(20, W * 0.04)), // --pad-x in orbit.css
				width = Math.min(560, W - 2 * edge)
			glanceAt((W - width) / 2, layout.ly + layout.R + (H < 700 ? 16 : H < 760 ? 24 : 60), width)
		}
		if (focus && mode !== 'toSky') cam.set(lensCam(focus), 1)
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
	// The width of a planet's name, measured once: setting a font on the canvas makes the browser bring the styles of
	// the whole page up to date, which is too much for every frame. Measured again when a font arrives.
	const labelWidths = new Map()
	document.fonts?.addEventListener('loadingdone', () => labelWidths.clear())
	function labelWidth(p) {
		if (!labelWidths.has(p)) {
			labelFont()
			labelWidths.set(p, ctx.measureText(p.name).width)
		}
		return labelWidths.get(p)
	}
	function labelAt(side, sp, p, lw, zs) {
		const g = (p.size + 14) * zs,
			sx = side.endsWith('<') ? 6 - lw / 2 : side.endsWith('>') ? lw / 2 - 6 : 0 // < and >: slid to one side
		if (side.startsWith('above')) return [sp.x + sx, sp.y - g]
		if (side === 'right') return [sp.x + (p.size + 10) * zs + lw / 2, sp.y + 4]
		if (side === 'left') return [sp.x - (p.size + 10) * zs - lw / 2, sp.y + 4]
		return [sp.x + sx, sp.y + g + 12]
	}
	// the button over a planet reaches over its name too
	function coverName(p) {
		if (!p.btn) return
		const lw = labelWidth(p),
			x = homeX + p.x * U,
			y = homeY + p.y * U,
			[lx, ly] = labelAt(p.side, { x, y }, p, lw, 1),
			mid = Math.max(lw / 2 + 14, Math.min(W - lw / 2 - 14, lx))
		p.btn.style.setProperty('--nx', (mid - x - lw / 2 - 4).toFixed(1) + 'px')
		p.btn.style.setProperty('--ny', (ly - 15 - y).toFixed(1) + 'px')
		p.btn.style.setProperty('--nw', (lw + 8).toFixed(1) + 'px')
	}
	function placeLabels() {
		labelWidths.clear() // the size of the names goes with the window
		const k = U / POSTER.unit,
			at = (q) => ({ x: homeX + q.x * U, y: homeY + q.y * U })
		const dots = PLANETS.map((q) => ({ ...at(q), r: q.size + 5, q })).concat([
			{ x: homeX, y: homeY, r: 27 * k, star: true }, // the way to the about page: never under a name
			{ ...at(moon), r: moon.r * k + 4 }
		])
		const listEdge = sideEl.classList.contains('stacked')
			? 10
			: homeX + P2U(22 - POSTER.sx) * U - (short ? 40 - 6 : 72 - 16) // names keep off the list beside the orbits
		const barTop = homeY + TITLE.barY * U // on the smallest screens the last planet comes close to it
		const over = (b, boxes) =>
			boxes.filter((o) => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h)
				.length
		// how bad a spot is: off screen or on the title, then each name it runs into (text on text cannot be read), then each planet or star it covers
		const hits = (b, boxes, p) =>
			(b.x < listEdge || b.x + b.w > W - (short ? 2 : 10) ? 100 : 0) +
			(b.y + b.h > barTop - 6 ? 50 : 0) +
			dots.reduce(
				(sum, d) =>
					d.q !== p &&
					d.x > b.x - d.r &&
					d.x < b.x + b.w + d.r &&
					d.y > b.y - d.r &&
					d.y < b.y + b.h + d.r
						? sum + (d.star ? 30 : 10)
						: sum,
				0
			) +
			60 * over(b, boxes)
		// each name takes the first clear spot (or the least bad one), in turn; a few orders are tried and the best layout kept
		const place = (order) => {
			const boxes = [],
				sides = new Map(),
				crowded = new Set() // no room at all: a name on a name, neither can be read
			let total = 0
			order.forEach((p) => {
				const lw = labelWidth(p),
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
				if (pick.bad >= 60 && over(pick.b, boxes)) crowded.add(p)
				else boxes.push(pick.b)
				total += pick.bad
			})
			return { sides, crowded, total }
		}
		const far = (p) => Math.hypot(p.x, p.y)
		let best = [
			PLANETS,
			PLANETS.slice().reverse(),
			PLANETS.slice().sort((a, b) => far(a) - far(b)),
			PLANETS.slice().sort((a, b) => far(b) - far(a))
		]
			.map(place)
			.reduce((m, o) => (o.total < m.total ? o : m))
		// on a very small screen none of these may do: then every order is tried
		const orders = (a) =>
			a.length < 2 ? [a] : a.flatMap((p) => orders(a.filter((q) => q !== p)).map((o) => [p, ...o]))
		if (best.total >= 20)
			best = orders(PLANETS)
				.map(place)
				.reduce((m, o) => (o.total < m.total ? o : m), best)
		PLANETS.forEach((p) => {
			p.side = best.sides.get(p)
			p.unnamed = best.crowded.has(p)
			coverName(p)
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
	// ---- one address per place: /about/, /contact/, /#writing, /#pacioli. Back and forward move the camera ----
	let wanted = null
	const PLACES = { __proto__: null, writing: 'writing', contact: 'work', about: 'about' },
		// the two with a page of their own (src/pages): the same sky, opened there
		PAGES = { __proto__: null, contact: '/contact/', about: '/about/' }
	const isPlace = (id) => !!PLACES[id] || PROJECTS.some((p) => p.id === id)
	const addressOf = (h) => (PAGES[h] ?? '/') + location.search + (h && !PAGES[h] ? '#' + h : '')
	// what the address says: "about", "pacioli", "contact/website" (/contact/#website), "" at home. The old
	// /#about and /#contact still say the same.
	function address() {
		const hash = location.hash.slice(1),
			path = location.pathname.replace(/\/?$/, '/'),
			page = Object.keys(PAGES).find((k) => PAGES[k] === path)
		if (!page || isPlace(hash.toLowerCase().split(/[+/]/)[0])) return hash
		return hash ? page + '/' + hash : page
	}
	function setHash(h) {
		if (wanted !== null || address().split('/')[0] === h) return
		history.pushState(null, '', addressOf(h))
	}
	const placeHash = () =>
		focus ? focus.id : Object.keys(PLACES).find((k) => PLACES[k] === place) || ''
	// the place the address asks for. /#writing/<post> is writing with that post's star lit; /contact/#<what> is
	// the flight check with its first question answered, and is read once: from there on it is /contact/.
	// For an address that is no place, stay here and put the right one back. (/#pacioli+more was once a page of
	// its own; it opens the close-up.)
	function readHash() {
		const asked = address(),
			[id, rest] = asked.toLowerCase().split(/[+/]/)
		let h = asked ? placeHash() : ''
		if (isPlace(id)) h = id
		if (id === 'contact' && rest) fcAsk(rest)
		if (id === 'writing' && rest) {
			const s = far.stars.find((q) => q.post && q.post.el.pathname.split('/')[2] === rest)
			if (s) {
				focusPost(s, true)
				return h
			}
		}
		const right = addressOf(h)
		if (right !== location.pathname + location.search + location.hash)
			history.replaceState(null, '', right)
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
		if (wanted === placeHash()) {
			wanted = null
			return
		}
		const p = PROJECTS.find((q) => q.id === wanted)
		if (!p) go(PLACES[wanted] || 'projects')
		else if (mode === 'sky' && PLANETS.includes(p)) openLens(p)
		else cutTo('projects', p)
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
		gather(
			() => {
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
			},
			star,
			focus && new URL(href, location.href).pathname === focus.href
		)
	}
	function reopen() {
		if (!leaving) return
		queued = flyNext = null
		escLater = false
		open(place, focus, place === 'writing' && farFocus)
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
			h = ''
			standAt = starBtn
		} else if (queued !== null) h = Object.keys(PLACES).find((k) => PLACES[k] === queued) || ''
		queued = flyNext = wanted = null
		escLater = false
		const p = PROJECTS.find((q) => q.id === h),
			to = PLACES[h] || 'projects'
		if (forPage && went === null) setHash(h)
		else if (h !== went) history.replaceState(null, '', addressOf(h)) // never seen: no step of its own
		place = to
		setCur()
		island.setPlace(p ? p.menu : island.words[to])
		open(to, p, location.hash.startsWith('#writing/') && farFocus)
		return true
	}
	document.addEventListener('click', (e) => {
		const a = e.target.closest && e.target.closest('a[data-fly], a[data-place]')
		if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
			return
		e.preventDefault()
		if (a.dataset.place) {
			go(a.dataset.place) // another place of this same sky
			return
		}
		// what Back should find again: the star that was lit
		const inWriting = place === 'writing' && !focus
		if (inWriting && farFocus)
			history.replaceState(
				null,
				'',
				addressOf('writing/' + farFocus.post.el.pathname.split('/')[2])
			)
		leaveTo(
			a.href,
			inWriting &&
				far.stars.find((s) => s.post && (s.post.el === a || (a.id === 'wNow' && s === farFocus)))
		)
	})
	window.addEventListener('pageshow', (e) => {
		if (e.persisted) {
			fcRead() // answered on another page in the meantime
			reopen()
		}
	})

	// ======================= state =======================
	let mode = 'intro' // intro | reveal | sky | toLens | lens | toSky,
	// move | gather | away | open (between places), and at each place: work, about, writing; launch
	let t0 = 0,
		focus = null
	let mx = 0,
		my = 0,
		tx = 0,
		ty = 0

	window.addEventListener('resize', resize)
	window.addEventListener('pointermove', (e) => {
		tx = e.clientX / W - 0.5
		ty = e.clientY / H - 0.5
	})
	// where the pointer really is, for what answers it: a mouse, or a finger while it is down
	let aim = null
	;['pointerdown', 'pointermove'].forEach((n) =>
		window.addEventListener(n, (e) => (aim = { x: e.clientX, y: e.clientY }))
	)
	;['pointerup', 'pointercancel'].forEach((n) =>
		window.addEventListener(n, (e) => e.pointerType !== 'mouse' && (aim = null))
	)
	document.documentElement.addEventListener('pointerleave', () => (aim = null))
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
	const pbtns = PLANETS.map((p) => {
		const b = document.createElement('button')
		b.type = 'button'
		b.className = 'pbtn'
		b.setAttribute('aria-label', 'open project: ' + p.name)
		b.addEventListener('click', () => openLens(p))
		b.addEventListener('mouseenter', () => setHover(p, true))
		b.addEventListener('mouseleave', () => setHover(p, false))
		// a finger gets the same answer the moment it lands
		b.addEventListener('pointerdown', () => setHover(p, true))
		b.addEventListener('pointercancel', () => setHover(p, false))
		b.addEventListener('focus', () => b.matches(':focus-visible') && setHover(p, true)) // by keyboard
		b.addEventListener('blur', () => setHover(p, false))
		$('pbtns').appendChild(b)
		p.btn = b
		coverName(p)
		return b
	})
	pbtns.push(starBtn) // switched on and off with the planets
	function setHover(p, on) {
		p.hovering = on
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
		const gone = [nameEl, sideEl]
		;[...gone, replayBtn].forEach((el) =>
			el.querySelectorAll('.ri').forEach((r) => r.classList.remove('go', 'out'))
		)
		cornerBtns.forEach((b) => b.classList.remove('go', 'out'))
		gone.forEach((el) => {
			el.classList.add('snap') // gone at once: no fading bar
			el.classList.remove('on', 'dim')
			void el.offsetWidth
			el.classList.remove('snap')
		})
		corner(false)
		pbtns.forEach((b) => b.classList.remove('on'))
		island.placeNow('projects')
		setTimeout(() => {
			nameEl.classList.add('on')
			riseIn(nameParts(), 0)
			showSide(180)
			navEl.classList.add('on')
			navEl.classList.remove('away')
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
		const block = btn.tagName === 'DIV' // the fields of the flight check keep their full width
		const o = document.createElement(block ? 'div' : 'span')
		o.className = 'rw unit' + (block ? ' block' : '')
		btn.parentNode.insertBefore(o, btn)
		o.appendChild(btn)
		btn.classList.add('ri')
	}
	// collect the word (or button) pieces of some elements, grouped into visual lines
	function linesOf(els) {
		const items = []
		els.forEach((el) => {
			if (!el) return
			if (el.classList.contains('btn') || el.hasAttribute('data-unit')) {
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
	const LINE_GAP = 210 // ms between lines; the 0.5 s ease-out is all but done by then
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
	const OUT_GAP = 6,
		OUT_MS = 230 // as in orbit.css
	function riseOut(els, gap = OUT_GAP) {
		const lines = linesOf(els),
			all = []
		lines
			.flat()
			.map((it) => [it.ri, getComputedStyle(it.ri).opacity])
			.forEach(([ri, o]) => ri.style.setProperty('--seen', o))
		lines.forEach((line, k) =>
			line.forEach((it) => {
				const d = (k * gap) / 1000 + 's'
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
		return lines.length * gap + OUT_MS
	}
	const glanceBlocks = () => [
		[$('gName'), $('gLine')],
		[...$('gList').children],
		[$('gMeta')],
		[$('gCase'), $('closeLens'), ...($('gOut').hidden ? [] : [$('gOut')]), $('gAll')]
	]
	const glanceParts = () => glanceBlocks().flat()

	// ---- what the telescope shows: the project's emblem (emblems.js). It grows out of the planet in the middle
	// and goes back into it.
	const pic = new Tween(0), // how far it has come out
		EMBLEM_MS = 1100
	let picAt = 0 // when it began to
	function drawPic(x, y, r, now) {
		// it starts while the circle is still opening round it
		if ((mode === 'lens' || (mode === 'open' && gate.v < 0.55)) && pic.to === 0) {
			pic.set(1, EMBLEM_MS, (p) => p) // it has its own curve
			picAt = now
		}
		if (pic.v <= 0) return
		dot(x, y, r, pic.v, '0,0,0,') // nothing of the sky shows through it
		drawEmblem(focus.id, ctx, x, y, r, {
			t: Math.max(0, now - picAt) / 1000,
			k: pic.v,
			m: aim && { x: (aim.x - x) / r, y: (aim.y - y) / r },
			still: RM
		})
	}
	// what is left of the planet while its emblem comes out of it
	const planetLeft = () => 1 - easeOutCubic(clamp(pic.v / 0.35))

	// one unit per name, the dot kept with the name before it, so no line starts with a dot
	const stackLine = (s) => s.map((t) => t.replace(/ /g, '\u00a0')).join(' ') // the dots: .g-meta in orbit.css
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
		$('gCase').href = p.href
		$('gOut').hidden = !p.out
		if (p.out) {
			$('gOut').href = p.out.url
			$('gOut').textContent = p.out.text
		}
		prefetch(p.href)
		;['gName', 'gLine', 'gMeta'].forEach((id) => {
			$(id).dataset.split = ''
		})
	}

	const TEXT_AT = 0.72 // the panel text starts at this point of the zoom-in (it settles at 1.0)
	function openLens(p) {
		if (mode !== 'sky') return
		focus = p
		mode = 'toLens'
		details.v = 1
		details.to = 1
		details.moving = false
		setHover(p, false)
		setHash(p.id)
		dimHome()
		corner(false)
		island.setPlace(p.menu)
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
				$('gCase').focus({ preventScroll: true })
			},
			D(CAMERA_MS * 0.8)
		)
	}
	function closeLens() {
		if (mode !== 'lens') return
		if (!PLANETS.includes(focus)) {
			// no planet to go back to: home opens out of the circle, and the keyboard is at the way to the list
			standAt = sideEl.querySelector('.s-all a')
			cutTo('projects')
			return
		}
		mode = 'toSky'
		setHash('')
		pic.set(0, EMBLEM_MS * 0.45, (p) => p) // back in the way it came out, before the circle has opened far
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
				const i = PLANETS.indexOf(focus)
				focus = null
				homeAgain()
				pbtns[i].focus({ preventScroll: true })
			},
			D(CAMERA_MS + 50)
		)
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
	$('closeLens').addEventListener('click', closeLens)
	window.addEventListener('keydown', (e) => {
		if (e.key !== 'Escape') return
		if (island.isOpen()) {
			island.dismiss()
			return
		}
		if (mode === 'sky') sentGo()
		if (navMoving()) {
			queued = flyNext = null
			escLater = true
			turnBack()
		} else stepOut()
	})
	let escLater = false
	function stepOut() {
		if (mode === 'lens') closeLens()
		else if (mode === 'work' || mode === 'about' || mode === 'writing') {
			standAt = starBtn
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
			'.ab-avatar, .ab-now, .ab-name, .ab-role, .ab-bio, .ab-k, .ab-edu, .ab-link'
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
		return !['writing', 'sky', 'lens', 'work', 'about'].includes(mode)
	}
	// the pages one step from the place on screen are loaded ahead (Astro leaves it out on data saver and slow lines)
	function loadAhead() {
		const from = { sky: sideEl, work: workEl, about: aboutEl, writing: wrEl }[mode]
		from?.querySelectorAll('a[data-fly]').forEach((a) => {
			const { top, bottom } = a.getBoundingClientRect()
			if (bottom > 0 && top < H) prefetch(a.href)
		})
	}
	let navWasMoving = true
	function navWatchMoves() {
		const mv = navMoving()
		if (mv !== navWasMoving) {
			navWasMoving = mv
			if (mv) island.sepIntro()
			else if (island.introWaiting) setTimeout(island.sepIntro, 1200)
			if (!mv) loadAhead()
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
		if (mode === 'lens') {
			if (target !== 'projects') cutTo(target)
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
	// the words of home, and when each was last there, for the stars behind them
	const homeWords = [sideEl, nameEl, replayBtn],
		seenAt = new Map()
	let homeLive = null
	function liveTick() {
		const on = mode === 'sky'
		if (on !== homeLive) homeOnly.forEach((el) => (el.inert = !on))
		homeLive = on
		// a finger on the emblem plays with it, and does not pull the page
		const touch = mode === 'lens' ? 'pinch-zoom' : ''
		if (canvas.style.touchAction !== touch) canvas.style.touchAction = touch
	}
	// each place has its own name in the tab and in the browser's history
	const homeTitle = DATA.title,
		TITLES = { writing: 'Writing', work: 'Work with me', about: 'About' }
	function titleTick() {
		if (mode === 'gather' || mode === 'away') return
		const name = focus ? focus.name : TITLES[place],
			title = name ? name + homeTitle.slice(homeTitle.indexOf(' • ')) : homeTitle
		if (document.title !== title) document.title = title
	}
	let standAt = null // where the keyboard goes on at home, when the way there was not from a planet
	function homeAgain() {
		mode = 'sky'
		liveTick()
		homeText()
		pbtns.forEach((b) => b.classList.add('on'))
		if (!replayBtn.classList.contains('on')) riseIn(cornerBtns, 0)
		corner(true)
		standAt?.focus({ preventScroll: true })
		standAt = null
	}
	function homeText() {
		if (!nameEl.classList.contains('dim')) return
		nameEl.classList.remove('dim')
		riseIn(nameParts(), 0)
		showSide(120)
	}
	function dimHome() {
		sentGo()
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
			PLANETS.forEach((p) => setHover(p, false))
			corner(false)
			dimHome()
		},
		work() {
			workEl.inert = true
			fc.busy = true
			riseOut([...rowParts(), ...stageParts()])
			fcSky.classList.add('gone')
		},
		about() {
			aboutEl.inert = true
			const out = riseOut([...aboutRight(), ...aboutLeft()], 2) // all but at once: the edge of the star is on its way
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
				[
					R('.ab-avatar, .ab-now, .ab-name, .ab-role'),
					R('.ab-bio'),
					R('.ab-k, .ab-edu'),
					R('.ab-link')
				],
				0
			)
			riseBlocks([L.slice(0, 3), L.slice(3)], BLOCK_GAP)
			if (byStar) aboutEl.querySelector('.ab-now').focus({ preventScroll: true })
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
		still(pic, 0)
	}
	// What was pressed may be gone with the place it was in, and the keyboard with it: then it goes on from the new
	// place, and a screen reader says where that is. (Not after a full load, where the page is read from its start.)
	let arriving = false
	function land(at) {
		if (arriving) {
			arriving = false
			return
		}
		const on = document.activeElement
		if (on && on !== document.body && !on.closest('[inert]')) return
		const el =
			at === 'lens'
				? $('gCase')
				: at === 'work'
					? fcStage.querySelector('.fc-q')
					: at === 'projects'
						? nameEl
						: $(at)
		if (at !== 'lens') el.tabIndex = -1
		el.focus({ preventScroll: true })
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
		// (about has further to grow from the constellation, and its text waits for the star to be there)
		const at = to === 'projects' ? 0.88 : from === 'writing' ? 0.86 : 0.76
		setTimeout(showText[to], D(ms * at))
		setTimeout(
			() => {
				mode = to
				setScene(to)
				if (to === 'projects') homeAgain()
				land(to)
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
	// where the circle stands: DOT, or right in the telescope between a close-up and its case study, whose
	// pieces fly out of it and back into it
	let hub = DOT
	let gateAt = null, // the place that is gathering or opening
		gateR = 0 // the size of the star it gathers round, at the place itself
	const spot = () => (mode === 'lens' ? mode : place)
	const dotCam = (c, zoom) => ({ fx: c.fx, fy: c.fy, zoom, sx: hub.x, sy: hub.y })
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
		sx: hub.x,
		sy: hub.y
	})
	function gather(then, star, inside) {
		const at = spot(),
			ms = inside ? GATHER_MS * 0.8 : GATHER_MS // the circle does not travel then
		hub = inside ? { x: layout.lx / W, y: layout.ly / H } : DOT
		mode = 'gather'
		gateAt = at
		if (at === 'lens') {
			const out = riseOut(glanceParts())
			glanceEl.inert = true
			setTimeout(() => glanceEl.classList.remove('on'), D(out))
			details.set(0, 220, easeOutCubic)
		} else hideText[at]()
		still(gate, 0)
		gate.set(1, ms, GATHER_EASE)
		if (at === 'work') {
			// the rocket stays clear of the words until they have sunk
			setTimeout(() => maskK.set(0, 220, easeOutCubic), rkNarrow() ? 340 : 160)
			rkSet({ ...rkSeed(), yaw: rkc.yaw.v + 1.4 }, ms, GATHER_EASE)
		} else if (at === 'about') {
			layoutAbout()
			dive = makeDive(aboutDot())
			cam.zl.set(Math.log(dive.base.zoom), ms, GATHER_EASE)
		} else if (at === 'projects' || at === 'writing') {
			const a = anchored(at, star)
			gateR = a.r
			cam.jump(a.cam)
			cam.set(dotCam(a.cam, a.zoom), ms, GATHER_EASE)
			parK.set(0, ms * 0.6, easeOutCubic)
		}
		setTimeout(
			() => {
				workEl.classList.remove('on')
				rkIdle()
				then()
			},
			D(ms * 0.95)
		)
	}
	// p: a project's close-up
	function open(to, p, star) {
		const at = p ? 'lens' : to,
			ms = at === 'about' ? OPEN_MS + 200 : OPEN_MS
		clearTimeout(stay)
		leaving = false
		focus = p || null
		dimHome()
		setScene(to, p)
		mode = 'open'
		gateAt = at
		still(gate, 1)
		gate.set(0, ms, OPEN_EASE)
		if (p) {
			writeGlance(p)
			still(details, 0)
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
		else if (!p) setTimeout(showText[to], D(ms * (to === 'about' ? 0.76 : TEXT_AT)))
		setTimeout(
			() => {
				mode = p ? at : to
				gateAt = null
				hub = DOT
				if (p) details.set(1, 420, easeOutCubic)
				else if (to !== 'work') setScene(to)
				if (at === 'projects') homeAgain()
				land(at)
			},
			D(ms + 30)
		)
	}
	function cutTo(to, p) {
		const old = focus,
			mine = p ? p.id : Object.keys(PLACES).find((k) => PLACES[k] === to) || ''
		gather(() => divert(mine) || open(to, p))
		focus = p || null
		headFor(to)
		if (p) island.setPlace(p.menu)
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
	// how much of the circle there is while it rides on the rocket
	const rider = () => clamp((rkc.zl.v / Math.log(TINY) - 0.62) / 0.38)
	// the flight check or a telescope on its way into the circle or out of it
	function drawGate(now) {
		gate.update(now)
		const g = mode === 'away' ? 1 : gate.v,
			x = hub.x * W,
			y = hub.y * H,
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
			const q = rider()
			if (q > 0) dot(rkc.ax.v * W, rkY(), DOT.r * q * q * (3 - 2 * q), 1)
		} else {
			// the emblem goes back into its planet, and the planet is the circle
			const lx = lerp(layout.lx, x, g),
				ly = lerp(layout.ly, y, g),
				full = focus.size * 1.9 * Math.pow(3.1, 0.55),
				rim = lerp(layout.R, DOT.r, g)
			if (mode === 'gather') pic.v = Math.min(pic.v, 1 - soft(0, 0.4))
			else pic.update(now)
			drawPic(lx, ly, rim, now)
			dot(lx, ly, Math.exp(lerp(Math.log(full), Math.log(DOT.r), g)) * planetLeft(), 1)
			details.update(now)
			eyepiece(lx, ly, rim, 1 - soft(0, 0.5), now)
		}
	}
	// the next page starts from the circle this one ended on
	function passOn() {
		try {
			sessionStorage.setItem('passage', [Date.now(), hub.x, hub.y].join(' '))
		} catch {
			/* storage is off: the page simply appears */
		}
	}
	// from another page of the site, or straight to one place: the page is white with the circle on it from its
	// first paint (.seed), and the place opens out of that. No opening, no stop at home.
	function arrive(to, p, star) {
		mode = 'away'
		const [hx, hy] = window.passageAt || []
		if (p && hy) hub = { x: +hx, y: +hy }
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
		navEl.classList.remove('away')
		focus = p || null
		place = to
		setCur()
		island.placeNow(p ? p.menu : island.words[to])
		// the text splits into lines when it rises, so its fonts come first (but they do not hold the page up for long)
		Promise.race([document.fonts?.ready, new Promise((done) => setTimeout(done, 500))]).then(() => {
			resize()
			arriving = true
			open(to, p, star)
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
		rkBlur = '',
		rkDirty = false
	function rkResize() {
		rkDpr = Math.min(2, window.devicePixelRatio || 1)
		rkW = window.innerWidth
		rkH = window.innerHeight
		rkCanvas.width = Math.round(rkW * rkDpr)
		rkCanvas.height = Math.round(rkH * rkDpr)
	}
	rkResize()
	window.addEventListener('resize', () => {
		if (typing()) return
		rkResize()
		// its place in the window depends on the layout, which turning a phone changes, on the way here too
		rkFloor = 0
		if (place === 'work' && !launching) rkJump(poseFor(fc.cur))
	})
	// the rocket above the question: a phone or a tablet held upright (on its side, a phone has the wide layout)
	const rkNarrow = () => !short && (rkW < 900 || (rkW < 1200 && rkH > rkW))
	// there it fills the room between the menu and the question, whatever the window leaves of it
	const RK_TOP = 112
	let rkFloor = 0
	const rkRoom = () => Math.max(0, (rkFloor || 0.5 * rkH) - RK_TOP)
	// a small phone on its side: the pill to the help page stands under the rocket (orbit.css)
	const rkLow = () => short && rkW <= 660
	const rkBase = () => {
		if (short) return Math.min(rkH - (rkLow() ? 140 : 96), 0.42 * rkW) / 4.9
		if (!rkNarrow()) return Math.min(0.68 * rkH, 0.42 * rkW) / 4.9 // px per rocket unit
		const free = Math.min(0.4 * rkH, 0.8 * rkW)
		return lerp(free, Math.min(rkRoom(), 0.8 * rkW, 0.5 * rkH), rkc.seat.v) / 4.9
	}
	const rkY = () => lerp(rkc.ay.v * rkH, RK_TOP + rkRoom() / 2, rkc.seat.v)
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
		ay: new Tween(0.5),
		seat: new Tween(0) // 1 = in its room above the question
	}
	const maskK = new Tween(1) // fades the rocket away under the form
	function anchorFor(launch) {
		return rkNarrow()
			? { ax: 0.5, ay: launch ? 0.56 : (RK_TOP + rkRoom() / 2) / rkH, seat: launch ? 0 : 1 }
			: {
					ax: launch ? 0.5 : 0.71,
					ay: launch ? 0.56 : short ? 0.5 + (rkLow() ? 14 : 42) / rkH : 0.5,
					seat: 0
				}
	}
	// where the room is small the whole nose stays in it: how close each check goes there
	const RK_CLOSER = { 0: 0.86, 4: 0.6 }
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
				zoom: c.zoom * (rkNarrow() || short ? (RK_CLOSER[i] ?? 0.88) : 1)
			},
			anchorFor(false)
		)
	}
	function rkSet(c, dur, ease) {
		;['fx', 'fy', 'fz', 'yaw', 'pitch', 'roll', 'ax', 'ay', 'seat'].forEach((k) =>
			rkc[k].set(c[k], dur, ease || CAMERA_EASE)
		)
		rkc.zl.set(Math.log(c.zoom), dur, ease || CAMERA_EASE)
	}
	function rkJump(c) {
		;['fx', 'fy', 'fz', 'yaw', 'pitch', 'roll', 'ax', 'ay', 'seat'].forEach((k) => {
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
	// The line colour at strength a, mixed with the black behind it beforehand: the same picture, but a see-through
	// line first goes to a mask as large as the whole shape, and a solid one straight to the screen.
	const onBlack = (a) => {
		const q = clamp(a)
		return `rgb(${Math.round(232 * q)},${Math.round(232 * q)},${Math.round(228 * q)})`
	}
	const LN = (a) => 'rgba(232,232,228,' + Math.max(0, Math.min(1, a)).toFixed(3) + ')'
	// A line without the points that make no difference: each one left out is within a hundredth of a pixel of the
	// line drawn without it. A straight edge is worked out in many short pieces (each can be hidden by something) and
	// drawn in as few as it has gaps: every point costs, on the graphics card too.
	function slim(pts) {
		const out = []
		let from = null, // the last point kept
			last = null, // the last one looked at
			far = 0, // how far that one is from it,
			ux = 0,
			uy = 0, // in this direction,
			lo = 0,
			hi = 0 // which may still turn this much without leaving a point behind
		for (const p of pts) {
			if (!p || !from) {
				if (last !== from) out.push(last)
				out.push(p)
				from = last = p
				far = 0
				continue
			}
			let dx = p[0] - from[0],
				dy = p[1] - from[1]
			if (far) {
				const along = dx * ux + dy * uy,
					turn = (dy * ux - dx * uy) / along
				if (along >= far && turn >= lo && turn <= hi) {
					lo = Math.max(lo, turn - 0.01 / along)
					hi = Math.min(hi, turn + 0.01 / along)
					far = along
					last = p
					continue
				}
				out.push(last)
				from = last
				dx = p[0] - from[0]
				dy = p[1] - from[1]
			}
			// the first one after a point that was kept gives the direction
			const d = Math.sqrt(dx * dx + dy * dy)
			far = d > 0.01 ? d : 0
			ux = dx / d
			uy = dy / d
			hi = 0.01 / d
			lo = -hi
			last = p
		}
		if (last !== from) out.push(last)
		return out
	}
	function trace(pts) {
		let pen = false
		for (const p of slim(pts)) {
			if (p) rk[pen ? 'lineTo' : 'moveTo'](p[0], p[1])
			pen = !!p
		}
	}
	function path(pts, close) {
		rk.beginPath()
		trace(pts)
		if (close) rk.closePath()
	}
	// the same line in dashes, each a line of its own: Firefox can't draw a dash pattern on the graphics card
	function dashed(pts, on, off, from = 0) {
		const all = on + off
		let last = null,
			at = 0 // how far into the pattern
		rk.beginPath()
		for (const p of pts) {
			if (p && !last) {
				at = ((from % all) + all) % all
				if (at < on) rk.moveTo(p[0], p[1])
			} else if (p) {
				const dx = p[0] - last[0],
					dy = p[1] - last[1],
					len = Math.hypot(dx, dy)
				let gone = 0
				while (len - gone >= (at < on ? on : all) - at) {
					gone += (at < on ? on : all) - at
					const x = last[0] + (dx * gone) / len,
						y = last[1] + (dy * gone) / len
					if (at < on) {
						rk.lineTo(x, y)
						at = on
					} else {
						rk.moveTo(x, y)
						at = 0
					}
				}
				at += len - gone
				if (at < on) rk.lineTo(p[0], p[1])
			}
			last = p
		}
	}

	// ---- launch state ----
	// in ms from the moment the form goes, which is SEND_MS after the press
	const SEND_MS = 240,
		LAUNCH = { count: 920, beat: 530, ignite: 2400, lift: 2700, rise: 2150, end: 4950 }
	// The mail app opens this long after the press: with the rocket on its way up, and while the press still counts,
	// or the browser asks first or does nothing. Chrome and Firefox let it count for 5 s. Safari, and every browser
	// on an iPhone, lets a timer act for a press for 1 s (and userActivation.isActive does not know about that).
	const MAIL_MS = navigator.vendor.startsWith('Apple') ? 700 : 3800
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
		const { ignite, lift: go, rise, end } = LAUNCH
		const liftP = clamp((t - go) / rise)
		const lift = 30 * easeInCubic(liftP)
		const vel = (30 * 3 * liftP * liftP) / (rise / 1000) // units per second
		const ign = clamp((t - ignite) / 260)
		if (t > ignite && t < go + 0.7 * rise && now - lastSmoke > 110) {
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
			shake:
				t > ignite && t < go + 0.9 * rise
					? (0.5 + 1.4 * clamp((t - ignite) / 600)) * (1 - 0.6 * liftP)
					: 0,
			fade: 1 - clamp((t - end + 700) / 700)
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
		wipe(rk, true)
		rkDirty = true
		const L = launchState(now)
		// hardly any room above the question (the keyboard is up): no rocket, rather than a slice of one
		const fade =
			(L ? L.fade : 1) * (rkNarrow() ? lerp(1, clamp((rkRoom() - 60) / 30), rkc.seat.v) : 1)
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
			ay: rkY()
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
		if (rkBlur !== bf) rkCanvas.style.filter = rkBlur = bf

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
				rk.strokeStyle = onBlack(a * gA)
				if (dash) dashed(pts, ...dash)
				else path(pts)
				rk.stroke()
			})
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
					rk.strokeStyle = LN(0.5 * fade)
					rk.lineWidth = 0.9
					dashed([a, b], 5, 7, -now * 0.12)
					rk.stroke()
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
			rk.strokeStyle = onBlack(0.92 * fade)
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
			rk.strokeStyle = onBlack(0.85 * fade)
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
				[l, m] = outline[i],
				// an outline with no gaps already holds the discs between the first and the last
				step = l.every(Boolean) ? st.length - 1 : [4, 8, 45, 8][i]
			rk.fillStyle = '#000'
			// discs along it, and the outline between them
			rk.beginPath()
			for (let j = 0; j < st.length; j += step) {
				const pts = arc(st[j][0], st[j][1], 0, Math.PI * 2)
				if (pts.some((p) => !p)) continue
				trace(pts)
				rk.closePath()
			}
			rk.fill()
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
			rk.strokeStyle = onBlack(0.95 * fade)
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
				rk.strokeStyle = onBlack((j ? 0.7 : 0.95) * fade)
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
				rk.lineWidth = 0.8
				rk.strokeStyle = LN(0.4 * a)
				dashed(back, 2, 4)
				rk.stroke()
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
			const form = fcStage.getBoundingClientRect(),
				floor = Math.min((short || rkW < 600 ? 0.6 : 0.72) * rkH, form.top - 14)
			rkFloor = rkFloor ? rkFloor + (floor - rkFloor) * follow(0.12) : floor
			const clear = form.right
			const g = rkNarrow()
				? rk.createLinearGradient(0, rkFloor, 0, rkFloor - 0.09 * rkH)
				: rk.createLinearGradient(clear, 0, clear + rkW * 0.06, 0)
			g.addColorStop(0, 'rgba(0,0,0,' + maskK.v + ')')
			g.addColorStop(1, 'rgba(0,0,0,0)')
			rk.fillStyle = g
			if (rkNarrow()) rk.fillRect(0, rkFloor - 0.09 * rkH, rkW, rkH)
			else rk.fillRect(0, 0, clear + rkW * 0.06, rkH)
			if (rkNarrow() || rkH < 480) {
				// and under the menu and what stands beside it at the top
				const end = rkNarrow() ? 136 : 96
				const g2 = rk.createLinearGradient(0, 0, 0, end)
				g2.addColorStop(0, 'rgba(0,0,0,' + maskK.v + ')')
				g2.addColorStop(0.77, 'rgba(0,0,0,' + maskK.v + ')')
				g2.addColorStop(1, 'rgba(0,0,0,0)')
				rk.fillStyle = g2
				rk.fillRect(0, 0, rkW, end)
			}
			rk.globalCompositeOperation = 'source-over'
		}
	}
	function rkIdle() {
		if (rkDirty) {
			rk.setTransform(1, 0, 0, 1, 0, 0)
			rk.clearRect(0, 0, rkCanvas.width, rkCanvas.height)
			rkDirty = false
			if (rkBlur) rkCanvas.style.filter = rkBlur = ''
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
		note: '', // what stands in the field, answered or not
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
	function fcRead() {
		try {
			const [cur, reached, ...ans] = JSON.parse(sessionStorage.getItem(FC_KEY)) || []
			if (ans.length === 4) Object.assign(fc, { cur, reached, ans: [...ans, null] })
		} catch {
			/* nothing kept */
		}
	}
	fcRead()
	// "ask about this" on src/pages/what-i-can-help-with.astro (/contact/#website) comes with the first question answered
	const FC_ASK = {
		__proto__: null,
		hire: 'i wanna hire you',
		website: 'i want a website',
		fix: 'fix or move my site'
	}
	function fcAsk(what) {
		const v = FC_ASK[what]
		if (!v) return
		if (fc.ans[0] !== v) fc.ans[1] = null
		fc.ans[0] = v
		fc.reached = Math.max(fc.reached, 1)
		// already here, by an address typed in: go there as from the list
		if (mode === 'work' && !fc.busy) {
			fc.busy = true
			moveToStep(1, riseOut(stageParts()))
			return
		}
		fc.cur = 1
		fcKeep()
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
			if (i === fc.cur) b.setAttribute('aria-current', 'step')
			else b.removeAttribute('aria-current')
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
			note = a[3] || fc.note,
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
					'<p class="fc-q">tell me in a line</p><div class="fc-field" data-unit><input class="fc-in" id="fcLine" type="text" aria-label="tell me in a line" autocomplete="off" enterkeyhint="next" placeholder="i have an idea about…" value="' +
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
				esc(note) +
				'</textarea></div><button type="button" class="btn line" id="fcNext">' +
				(note.trim() ? 'next' : 'skip') +
				'</button>'
		} else {
			h +=
				'<p class="fc-q">who’s flying?</p>' +
				'<div class="fc-field" data-unit><label class="fc-lab" for="fcName">name</label><input class="fc-in" id="fcName" type="text" autocomplete="name" enterkeyhint="next" value="' +
				esc(fc.name) +
				'"></div>' +
				'<div class="fc-field" data-unit><label class="fc-lab" for="fcMail">email</label><input class="fc-in" id="fcMail" type="email" autocomplete="email" enterkeyhint="send" placeholder="so i can write back" value="' +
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
					const word = field.value.trim() ? 'next' : 'skip'
					if (next.textContent !== word) next.textContent = word // (a screen reader says every change)
					fc.note = field.value // kept as it is typed, for whoever steps away first
					if (fc.ans[3] != null) fc.ans[3] = field.value.trim()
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
			$('fcName').addEventListener('input', (e) => (fc.name = e.target.value))
			$('fcMail').addEventListener('input', (e) => (fc.email = e.target.value))
			;['fcName', 'fcMail'].forEach((id) =>
				$(id).addEventListener('keydown', (e) => {
					if (e.key !== 'Enter') return
					// from the name on to the email, with nothing to complain about yet
					if (id === 'fcName' && e.target.value.trim() && !$('fcMail').value.trim())
						$('fcMail').focus()
					else tryLaunch()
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
		$('fcSub'),
		...fcList.querySelectorAll('.fc-row'),
		...fcSky.querySelectorAll('p'),
		...workEl.querySelectorAll('.fc-more a')
	]

	// ---- the sky over Dhaka, where the email goes: the dot is where the sun or the moon is now ----
	const fcSky = $('fcSky')
	function skyTick() {
		const at = new Date(),
			{ clock, offset, f, night } = skyOver(at, DHAKA.zone, DHAKA.at),
			turned = fcSky.classList.contains('night') !== night
		if ($('fcTime').textContent !== clock) $('fcTime').textContent = clock
		$('fcApart').textContent = apart(offset + at.getTimezoneOffset())
		// at sunrise and sunset the one goes down on the right and the other comes up on the left: no slide back
		if (turned) fcSky.classList.add('turn')
		fcSky.classList.toggle('night', night)
		fcSky.style.setProperty('--at', (f * 180).toFixed(1) + 'deg')
		if (turned) {
			void fcSky.offsetWidth
			fcSky.classList.remove('turn')
		}
	}
	skyTick()
	setInterval(skyTick, 10000)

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
			if (i === 4) {
				launch()
				return
			}
			const out = riseOut(stageParts())
			const ni = fc.ans.findIndex((x, j) => j > i && x == null)
			moveToStep(ni < 0 ? 4 : ni, out)
		}, D(SEND_MS))
	}
	function moveToStep(ni, out) {
		fc.cur = ni
		fc.reached = Math.max(fc.reached, ni)
		setTimeout(
			() => {
				// on the way out it is shrinking into the circle
				if (place === 'work' && mode !== 'gather') rkSet(poseFor(ni), RK_MS)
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
		fcBody.forEach((x) => (x.inert = false))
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
		skyTick()
		fcSky.classList.remove('on', 'gone')
		setTimeout(() => fcSky.classList.add('on'), D(OPEN_MS * 0.75))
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
		ax: hub.x,
		ay: hub.y,
		seat: 0
	})
	// ---- launch ----
	const sentEl = $('sent'),
		sentTo = $('sentTo'),
		sentParts = [...sentEl.children] // as they are now: rising wraps them, and the wrapper is not a text to split
	const fcBody = workEl.querySelectorAll('.fc-form, .fc-foot') // out of reach once sent; the count is read out
	let countdown = [],
		sentTimer,
		sentGoing = false
	function launch() {
		sentTo.href = mailtoHref()
		sentCopy.textContent = 'copy the note'
		mode = 'launch'
		fcBody.forEach((x) => (x.inert = true))
		navEl.classList.remove('on')
		navEl.classList.add('away') // from the first paint too, where it stands without .on
		island.close()
		sentOff()
		setTimeout(
			() => {
				if (launching) launching.sent = true
				sentTo.click()
			},
			D(MAIL_MS - SEND_MS)
		)
		if (RM) {
			riseOut(stageParts())
			finishLaunch()
			return
		}
		// everything goes at once, and the camera sets off with it
		riseOut([...stageParts(), ...rowParts()])
		fcSky.classList.add('gone')
		// on a phone the rocket stays clear of the words until they have sunk
		if (rkNarrow()) countdown.push(setTimeout(() => maskK.set(0, 600, easeInOutCubic), 350))
		else maskK.set(0, 950, easeInOutCubic)
		rkSet(
			{
				fx: 0,
				fy: 1.9,
				fz: 0,
				yaw: rkc.yaw.v + 0.6,
				pitch: -0.16,
				roll: 0,
				zoom: 0.9,
				...anchorFor(true)
			},
			1300
		)
		launching = { t0: performance.now(), sent: false }
		smoke = []
		const num = $('fcNum'),
			{ count, beat } = LAUNCH
		num.textContent = ''
		fcCount.classList.add('on')
		const say = (txt, at, stay) =>
			countdown.push(
				setTimeout(() => {
					num.textContent = txt
					delete num.dataset.split
					riseIn([num], 0)
				}, at),
				setTimeout(() => riseOut([num]), at + stay)
			)
		say('3', count, beat - 100)
		say('2', count + beat, beat - 100)
		say('1', count + 2 * beat, beat - 60)
		say('lift-off', count + 3 * beat, 640)
	}
	// Back from the mail app before the rocket was gone (a phone stops the page meanwhile): straight to the start
	document.addEventListener('visibilitychange', () => {
		if (!document.hidden && launching?.sent) finishLaunch()
		sentStay()
	})
	const noteText = () => {
		const a = fc.ans
		return [
			'what for: ' + (a[0] || '-'),
			'details: ' + (a[1] || '-'),
			'when: ' + (a[2] || '-'),
			'note: ' + (a[3] || '-'),
			'',
			'from: ' + fc.name + ' (' + fc.email + ')'
		].join('\n')
	}
	// no mail app: the note is still theirs to send
	const sentCopy = $('sentCopy')
	sentCopy.addEventListener('click', async () => {
		try {
			await navigator.clipboard.writeText(noteText())
			sentCopy.textContent = 'note copied'
		} catch {
			sentCopy.textContent = 'copying is blocked here'
		}
		sentStay()
	})
	function mailtoHref() {
		const a = fc.ans,
			// a mail link wants whole line breaks, and half a character would stop it
			enc = (t) => encodeURIComponent((t.toWellFormed?.() ?? t).replace(/\r?\n/g, '\r\n'))
		return (
			'mailto:' +
			DATA.email +
			'?subject=' +
			enc('flight check · ' + (a[0] || 'hello')) +
			'&body=' +
			enc(noteText())
		)
	}
	function finishLaunch() {
		launching = null
		countdown.forEach(clearTimeout)
		countdown = []
		smoke = []
		scan = null
		rkIdle()
		fcCount.classList.remove('on')
		// back to the start of everything. The answers stay in the form: nobody can tell whether a mail app opened.
		workEl.classList.remove('on')
		workEl.inert = true
		Object.assign(fc, { busy: false, entered: false })
		maskK.v = maskK.from = maskK.to = 1
		maskK.moving = false
		place = 'projects'
		setCur()
		setHash('')
		fromDotShown = false
		beginReveal()
		// a mail app may not open, so the address stays on screen too
		setTimeout(() => {
			if (place !== 'projects' || focus || mode === 'gather') return // already gone elsewhere
			sentEl.classList.add('on')
			riseIn(sentParts, 0)
			sentStay()
		}, D(4800))
	}
	// The note stays for as long as somebody may need it. After a while the first press anywhere else puts it away.
	let sentRead = false
	function sentStay() {
		if (sentGoing) return
		clearTimeout(sentTimer)
		sentRead = false
		if (document.hidden || !sentEl.classList.contains('on')) return
		sentTimer = setTimeout(() => (sentRead = true), 25000)
	}
	document.addEventListener('pointerdown', (e) => {
		if (sentRead && !sentEl.contains(e.target)) sentGo()
	})
	// it sinks: it has been read, or the sky is left for another place
	function sentGo() {
		if (sentGoing || !sentEl.classList.contains('on')) return
		clearTimeout(sentTimer)
		sentGoing = true
		riseOut(sentParts)
		sentTimer = setTimeout(sentOff, 500)
	}
	function sentOff() {
		clearTimeout(sentTimer)
		sentGoing = false
		sentEl.classList.remove('on')
	}

	// ---- about: dive into Sirius until its edge is a gentle curve across the screen ----
	// `up`: how much higher than usual its text starts, where the window is low
	function layoutAbout(
		narrow = W < 900 || short || (W < 1200 && H > W), // an upright screen has no room beside the curve
		up = 0
	) {
		aboutEl.classList.toggle('narrow', narrow)
		let a, b, R
		if (narrow) {
			// its edge crosses the top, under the menu, highest right of the middle; the star fills the rest
			const top = short ? 60 : W >= 700 ? Math.max(104, 0.12 * H) : 104,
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
				edgeAt = (x) => b - Math.sqrt(R * R - (a - x) * (a - x)),
				who = parseFloat(getComputedStyle(aboutEl.querySelector('.ab-top')).left) || pad
			// on its side who it is stands further left, where the edge is lower
			$('abRight').style.cssText =
				`--top:${Math.round(edgeAt(pad) + (short ? 32 : 36))}px;--who:${Math.round(edgeAt(who) + 12)}px`
			$('abLeft').style.cssText = ''
			aboutEl.style.clipPath = `circle(${(R - 2).toFixed(1)}px at ${a.toFixed(1)}px ${b.toFixed(1)}px)`
			return
		}
		aboutEl.style.clipPath = ''
		const curveX = (y) => a - Math.sqrt(Math.max(0, R * R - (y - b) * (y - b)))
		const PAD = 64,
			ptR = 0.22 * H - up,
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
		// Nothing scrolls here, so the last line has to be on screen: first the text starts higher, and where that is
		// not enough the page is the one that scrolls.
		const links = aboutEl.querySelector('.ab-links'),
			over = links.offsetTop + links.offsetHeight - H + 4
		if (over <= 0) return
		if (!up && ptR - over >= 88) layoutAbout(false, over)
		else layoutAbout(true)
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
	// a finger cannot point first: its first tap on a star shows the piece, the next one opens it
	let tapped = null
	canvas.addEventListener('pointerdown', (e) => {
		tapped = e.pointerType !== 'mouse' && mode === 'writing' ? { focus: farFocus } : null
	})
	canvas.addEventListener('click', (e) => {
		const s = mode === 'writing' ? nearestStar(e) : null
		if (!s) return
		if (tapped && tapped.focus !== s) {
			focusPost(s)
			return
		}
		history.replaceState(null, '', addressOf('writing/' + s.post.el.pathname.split('/')[2]))
		leaveTo(s.post.el.href, s)
	})
	wrParts().forEach((el) => (el.hasAttribute('data-unit') ? wrapUnit(el) : splitWords(el)))
	function layoutFar() {
		const narrow = W < 900 && !short,
			xs = constellation.map((s) => s.dx).concat(0),
			ys = constellation.map((s) => s.dy).concat(0)
		const x0 = Math.min(...xs),
			x1 = Math.max(...xs),
			y0 = Math.min(...ys),
			y1 = Math.max(...ys)
		const box = narrow
			? { x: 0.12 * W, y: 92, w: 0.76 * W, h: 0.34 * H }
			: short
				? { x: 0.58 * W, y: 74, w: 0.34 * W, h: H - 74 - 34 }
				: W < 1180
					? { x: 0.57 * W, y: 0.16 * H, w: 0.35 * W, h: 0.7 * H }
					: { x: 0.5 * W, y: 0.16 * H, w: 0.4 * W, h: 0.7 * H }
		const px = Math.min(box.w / (x1 - x0), box.h / (y1 - y0)) // screen px per degree of sky
		far.deg = px / (U * FAR_ZOOM)
		far.sx = (box.x + box.w / 2 - ((x0 + x1) / 2) * px) / W
		far.sy = (box.y + box.h / 2 - ((y0 + y1) / 2) * px) / H
		wrEl.classList.toggle('narrow', narrow)
		wrEl.style.setProperty('--sky', Math.round(0.34 * H) + 'px') // the height of the constellation above it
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
			s.hover += ((s === farFocus ? 1 : 0) - s.hover) * follow(0.14)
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
	// Every frame starts empty, and is emptied in strips. In one piece it would look the same, but Firefox takes a
	// canvas off the graphics card, for good, when more than a third of its frames are mostly shapes it has not drawn
	// before, and a sky growing into place is nothing else. Plain rectangles and lines count for it, so there are
	// always enough. (They overlap, or their edges would leave a trace of the last frame.)
	const STRIPS = 64
	function wipe(c, clear) {
		const h = Math.ceil(H / STRIPS)
		c.fillStyle = '#000'
		for (let y = 0; y < H; y += h) c[clear ? 'clearRect' : 'fillRect'](0, y, W, h + 1)
	}
	function dot(x, y, size, a, ink = '255,255,255,') {
		ctx.fillStyle = 'rgba(' + ink + a + ')'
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
	const placed = new Map() // where the buttons over the planets were put last
	let frozen = false // the empty sky behind the rocket: wiped once, then left alone
	function frame(now) {
		sixtieths = Math.min(4, (now - frameAt) / (1000 / 60))
		frameAt = now
		navWatchMoves()
		flipTick(now)
		driftTick(now)
		routeTick()
		liveTick()
		titleTick()
		// on the flight check there is no sky: wipe it once and draw only the rocket
		if (mode === 'work' || mode === 'launch') {
			if (launching && now - launching.t0 > LAUNCH.end) finishLaunch()
			if (mode === 'work' || mode === 'launch') {
				if (!frozen) {
					// wiped first: with reduced motion the last frame is still the place you left
					wipe(ctx)
					frozen = true
				}
				if (canvas.style.filter) canvas.style.filter = canvas.style.transform = ''
				rkFrame(now)
				requestAnimationFrame(frame)
				return
			}
		}
		mx += (tx - mx) * follow(0.04)
		my += (ty - my) * follow(0.04)
		finger.x += (finger.tx - finger.x) * follow(0.16)
		finger.y += (finger.ty - finger.y) * follow(0.16)
		finger.v += ((finger.on ? 1 : 0) - finger.v) * follow(0.08)
		// with only the rocket on its way there is nothing on the sky, and it is wiped once
		const empty = mode !== 'away' && gateAt === 'work' && rider() <= 0
		if (!(empty && frozen)) wipe(ctx)
		frozen = empty
		const cx = homeX,
			cy = homeY

		if (seedEl) {
			seedEl.remove() // from here on the circle is drawn on the canvas
			seedEl = null
		}
		if (mode === 'away' || gateAt === 'work' || gateAt === 'lens') {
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
		details.update(now)
		pic.update(now)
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

		// ---- text and the telescope rim: lines stay clear of them ----
		const holes = [],
			near = direct ? 0 : clamp(1 - farK.v / 0.55) * (1 - clamp((g - 0.6) / 0.4)) // near: the system itself, fading as it shrinks to a point
		// names stay on screen at home; once the camera goes in, they leave with their planets
		const slack = 2 * U * Math.max(0, zoom - 1)
		const projPos = PLANETS.map((p) => {
			const sp = S(p.x, p.y)
			p.hover += ((p.hovering ? 1 : 0) - p.hover) * follow(0.12)
			const label = p.name
			const lw = labelWidth(p)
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
		projPos.forEach((q, i) => {
			if (q.ta < 0.02) return
			tagFont()
			const tw = ctx.measureText(PLANETS[i].tag).width
			q.tx = Math.max(tw / 2 + 14, Math.min(W - tw / 2 - 14, q.lx))
			const w = (tw + 20) * q.ta // the lines draw back as it fades in
			q.ty = q.ly + (PLANETS[i].side.startsWith('above') ? -18 : 18)
			holes.push({ x: q.tx - w / 2, y: q.ty - 13, w, h: 20, own: PLANETS[i] })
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
			// the lens closes in log space on the camera curve, all the way to the end, and rides with the star
			// (the camera's anchor), so it closes around it in sync
			rim = {
				x: cam.sx.v * W,
				y: cam.sy.v * H,
				r: Math.exp(lerp(Math.log(Math.hypot(W, H)), Math.log(layout.R), lens.v))
			}
		}
		// a star stays away from the words of home until the last of them has sunk
		const quiet = homeWords
			.filter((el) => {
				if (el.classList.contains('on') && !el.classList.contains('dim')) seenAt.set(el, now)
				return now - (seenAt.get(el) ?? -1e4) < 320
			})
			.map((el) => {
				const q = el.getBoundingClientRect()
				return { x: q.left - 8, y: q.top - 4, w: q.width + 16, h: q.height + 8 }
			})
		const starHoles = holes.concat(quiet)
		const behindText = (p, planet) =>
			(planet ? holes : starHoles).some(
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
					dot(p.x, p.y, b.size, b.alpha * a * k * tw)
				})
		}

		// inside the star every orbit is far off screen, and from the constellation it has shrunk away: draw none of it
		const system = near > 0 && !(0.1 * U * zoom > 2 * Math.hypot(W, H) && !focus)
		// ---- the lines: three rings and four orbits, thin, drawing themselves in ----
		if (system) {
			ctx.lineWidth = 0.8
			const a = 0.8 * lerp(1, 0.12, lens.v) * near // faint inside the telescope
			// on its way the camera gives them a new size in every frame, and then they are drawn the cheap way
			ctx.strokeStyle = cam.moving ? onBlack(a) : 'rgba(232,232,228,' + a + ')'
			orbitLines.forEach((o) => {
				const prog = easeInOutCubic(clamp((t - o.birth) / 1500))
				if (prog <= 0) return
				const c = S(o.x, o.y)
				const mid = -Math.PI / 2
				ctx.beginPath()
				ctx.ellipse(
					c.x,
					c.y,
					o.rx * U * ex * zoom,
					o.ry * U * ex * zoom,
					(o.rot * Math.PI) / 180,
					mid - prog * Math.PI,
					mid + prog * Math.PI
				)
				ctx.stroke()
			})
			// They stop short of the text and of the telescope: the sky is painted over them there, before anything
			// else is on it. (On a full-screen canvas of their own, with these places cut out, they looked the same, but
			// that copy took Firefox two thirds of every frame.)
			ctx.fillStyle = '#000'
			holes.forEach((h) => ctx.fillRect(h.x, h.y, h.w, h.h))
			if (rim) {
				ctx.strokeStyle = '#000'
				ctx.lineWidth = 34
				ctx.beginPath()
				ctx.arc(rim.x, rim.y, rim.r + 9, 0, Math.PI * 2)
				ctx.stroke()
			}
		}
		// (leaving the writing, they are gone before they can move behind its words)
		drawStars(
			bgStars,
			day * (gateAt === 'writing' && mode === 'gather' ? 1 - clamp(g * 40) : 1 - g)
		)
		drawStars(nightStars, 1 - day)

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
		starHover.v += ((starHover.on ? 1 : 0) - starHover.v) * follow(0.1)
		drawRays(
			ce.x,
			ce.y,
			lerp(starR + Math.min(2.6 * k, 8), big * 0.26, burst),
			lerp(4.6 * STAR_R * k * (1 + 0.45 * starHover.v) + 16 * farK.v, big, burst) * shoot,
			(W < 900 ? 30 : 62) + 6000 * burst,
			0.85 * lerp(1, 0.12, lens.v) * (1 - g),
			now
		)
		glow(ce.x, ce.y, starR, sa * (1 - lens.v), 5)
		dot(ce.x, ce.y, gateAt === 'writing' ? starR * (1 - g * g) : starR, sa)
		// the black circle: what everything here gathers into (inside the star, the star itself is the circle)
		if (g > 0 && gateAt !== 'about')
			dot(cam.sx.v * W, cam.sy.v * H, lerp(gateR, DOT.r, g), clamp(g * 6))
		const me = easeOutCubic(clamp((t - 1700) / 700))
		if (me > 0 && system) {
			const mp = S(moon.x, moon.y)
			dot(mp.x, mp.y, moon.r * k, me * near)
		}
		PLANETS.forEach((p, i) => {
			const { sp, label, lx, ly, la, ta, tx, ty } = projPos[i]
			const e = easeOutCubic(clamp((t - p.birth) / 700))
			if (!system || e <= 0 || p === focus || behindText(sp, true)) return // a planet is never hidden by a name
			dot(sp.x, sp.y, p.size * zs * (0.3 + 0.7 * e), e * near)
			// on hover: a thin ring; the project's name is always there
			if (p.hover > 0.01) ring(sp.x, sp.y, (p.size + 6 + 3 * p.hover) * zs, 0.6 * p.hover, 0.8)
			if (la > 0.01 && !p.unnamed) {
				labelFont()
				ctx.textAlign = 'center'
				ctx.fillStyle = 'rgba(232,232,228,' + la.toFixed(3) + ')'
				ctx.fillText(label, lx, ly)
				if (ta > 0.02) {
					tagFont()
					ctx.fillStyle = 'rgba(232,232,228,' + (ta * 0.62).toFixed(3) + ')'
					ctx.fillText(p.tag, tx, ty)
				}
			}
		})
		// the real buttons follow, all at once: a style write between text draws makes the browser recompute styles
		const place2d = (b, q) => {
			const at = 'translate(' + q.x.toFixed(1) + 'px,' + q.y.toFixed(1) + 'px)'
			if (placed.get(b) !== at) b.style.transform = at // a write that changes nothing costs a style pass too
			placed.set(b, at)
		}
		place2d(starBtn, ce)
		projPos.forEach(({ sp }, i) => place2d(pbtns[i], sp))
		try {
			ctx.letterSpacing = '0px'
		} catch {
			/* not available here */
		}

		// ===== the telescope =====
		if (rim) {
			const L = lens.v,
				{ x, y, r } = rim
			// the background fades out fully as the telescope comes in
			ctx.save()
			ctx.beginPath()
			ctx.rect(0, 0, W, H)
			ctx.arc(x, y, r, 0, Math.PI * 2, true)
			ctx.fillStyle = 'rgba(0,0,0,' + L + ')'
			ctx.fill()
			ctx.restore()
			// opening out of the circle, the sky inside the lens appears with the details
			if (mode === 'lens' && det < 0.999) {
				ctx.fillStyle = 'rgba(0,0,0,' + L * (1 - det) + ')'
				ctx.beginPath()
				ctx.arc(x, y, r + 1, 0, Math.PI * 2)
				ctx.fill()
			}
			if (mode === 'lens' || mode === 'toSky') drawPic(x, y, r - 1, now)
			// eyepiece: rings, ticks and a crosshair
			eyepiece(x, y, r, L, now)
			if (det > 0.01) {
				ctx.lineWidth = 1
				ctx.strokeStyle = 'rgba(255,255,255,' + 0.35 * L * det * (1 - pic.v) + ')' // no scratches on the emblem
				;[0, 1, 2, 3].forEach((k) => {
					const a = (k * Math.PI) / 2 + Math.PI / 4 // diagonals: never on top of the axis
					ctx.beginPath()
					ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8)
					ctx.lineTo(x + Math.cos(a) * r * 0.94, y + Math.sin(a) * r * 0.94)
					ctx.stroke()
				})
			}
		}

		// ===== the planet in the telescope, until its emblem comes out of it =====
		if (focus) {
			const L = lens.v,
				s = S(focus.x, focus.y),
				core = focus.size * zs * (1 + L * 0.9),
				bare = planetLeft()
			glow(s.x, s.y, core, bare, 5)
			dot(s.x, s.y, core * bare, 1)
			if (det > 0.01) {
				ring(s.x, s.y, core * 2.2, 0.32 * L * det * bare, 1)
				// small dots circle it, one for each thing it is built with
				const n = focus.stack.length
				for (let i = 0; i < n; i++) {
					const a = (i / n) * Math.PI * 2 + now / 9000,
						d = core * 2.2 + 14
					dot(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, 1.6, 0.85 * L * det * bare)
				}
			}
		}

		requestAnimationFrame(frame)
	}
	requestAnimationFrame(frame)
	linesOf([...nameParts(), ...sideParts()])
	resize() // measured with the text in its final pieces
	const first = readHash(),
		firstProject = PROJECTS.find((p) => p.id === first)
	if (firstProject) arrive('projects', firstProject)
	else if (PLACES[first])
		arrive(PLACES[first], null, location.hash.startsWith('#writing/') && farFocus)
	else if (lit) arrive('projects')
	else setTimeout(anyStart, RM ? 0 : 6000) // reduced motion: there is nothing to wait for
	window.skyUp?.()
})()
