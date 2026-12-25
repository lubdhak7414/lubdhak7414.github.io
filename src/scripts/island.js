/* eslint-disable no-undef, @typescript-eslint/ban-ts-comment */
// @ts-nocheck
// The menu, one floating island for the whole site (markup: Island.astro, look: island.css). The home page
// flies between its places when a link is picked; every other page lets the link load the page.
import { bezier, clamp } from './ease.js'

/**
 * @param {{ navEl: HTMLElement, place: string | null, word: string, pick?: (key: string, e: MouseEvent) => void, intro?: boolean }} options
 * navEl  the <nav>
 * place  the marked link: 'projects' | 'writing' | 'work' | 'about', or null
 * word   what the closed island says after the slash
 * pick   called with a link's key, or 'home', and the click event
 * intro  the slash grows from a dot on the first arrival (home)
 */
export function createIsland({ navEl, place, word, pick = () => {}, intro = false }) {
	const RM = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
	// Every moving part (size, radius, press, each word, the marker's two edges, its pop, the place word)
	// is a "motion". By default each one moves on ONE no-bounce curve (NAV_EASE over NAV_MS) and all of a
	// move's parts start together. With --nav-spring: 1 on .nav they use springs and a stagger instead.
	const navToggle = navEl.querySelector('#navToggle'),
		navHome = navEl.querySelector('#navHome'),
		navCrumb = navEl.querySelector('#navCrumb'),
		navRow = navEl.querySelector('#navRow'),
		navSlot = navEl.querySelector('#navSlot'),
		navCaret = navEl.querySelector('#navCaret')
	const navLinksWrap = navEl.querySelector('.nav-links'),
		navLinks = [...navEl.querySelectorAll('.nav-it')]
	const NAV_KEYS = navLinks.map((b) => b.dataset.go),
		NAV_WORDS = navLinks.map((b) => b.textContent.trim())
	const NAV_SPRING = parseFloat(getComputedStyle(navEl).getPropertyValue('--nav-spring')) > 0
	const NAV_MS = 650,
		NAV_EASE = bezier(0.2, 0.9, 0.1, 1),
		NAV_PRESS_MS = 100
	// the spring presets (stiffness, damping ratio; mass 1)
	const NAV_PRESETS = {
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
	// ratio that gives that overshoot is solved for. Stiffness is unchanged, so the timing stays the same. Springs with no
	// overshoot (damping 1) stay as they are. 1 = the presets as they are.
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
		Object.entries(NAV_PRESETS).map(([name, s]) => [name, navGain(s)])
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
				if (m.v !== to || m.vel) {
					navActive.add(m)
					wake()
				}
			},
			jump(to) {
				m.v = m.to = m.from = to
				m.vel = 0
				navActive.delete(m)
				repaint()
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
		if (navActive.size) {
			const t = performance.now()
			for (const m of navActive) {
				let done
				if (m.spring) {
					// semi-implicit Euler in 1/240 s steps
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
	// its own loop, asleep whenever nothing moves
	let navFrame = 0
	function navLoop(now) {
		navTick(now)
		navFrame = navActive.size || navDirty ? requestAnimationFrame(navLoop) : 0
	}
	function wake() {
		if (navFrame) return
		navLast = performance.now()
		navFrame = requestAnimationFrame(navLoop)
	}
	function repaint() {
		navDirty = true
		wake()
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
		// the marker: it grows in with its pop and is kept inside the island's rounded edge.
		// its height may overshoot by up to 12%; that limit is part of the overshoot, so it scales with the gain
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
			navAimNow(true) // the links may have other widths now
		} else {
			nm.w.set(geo.closedW, 'tuck')
			nm.h.set(geo.closedH, 'tuck')
			nm.r.set(geo.closedH / 2, 'tuck')
		}
		repaint()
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
	let navHere = '',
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
		repaint()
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
		const i = NAV_KEYS.indexOf(cur)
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
	let cur = null // the place whose link is marked
	function setCur(key) {
		cur = key
		navLinks.forEach((b, i) => {
			b.classList.toggle('cur', i === navCurIdx())
			if (i === navCurIdx()) b.setAttribute('aria-current', 'page')
			else b.removeAttribute('aria-current')
		})
		navAimNow()
	}

	// ---- open and close ----
	// one rule: open while the mouse is on it, while the keyboard is in it, or after a tap; closed otherwise.
	// Picking a place never closes it under the mouse, and it never opens by itself.
	let navIsOpen = false,
		navTimers = [],
		navCloseDelay = 0
	const nf = { hov: false, foc: false, clk: false, sup: false } // sup: Esc keeps it shut until the mouse leaves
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
	function navSync() {
		const want = navEl.classList.contains('on') && !nf.sup && (nf.hov || nf.foc || nf.clk)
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
	function closeNav() {
		nf.hov = nf.foc = nf.clk = false
		navSync()
	}

	// the home page's first arrival: the separator starts as a dot and grows into the slash (sepIntro)
	let navSepWaiting = false
	const navSep = navEl.querySelector('#navSep')
	function navSepIntro() {
		if (!navSepWaiting) return
		navSepWaiting = false
		navSep.classList.remove('dot')
		navSep.classList.add('morph')
	}
	if (intro && !RM) {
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

	// hover: within 20px of the island opens it; leaving closes it 160 ms later. Measured against the size it is
	// heading for, not the one it has mid-spring, so its own movement can never open or close it.
	let navHoverTimer = 0
	const navFine = window.matchMedia ? window.matchMedia('(pointer: fine)') : { matches: true }
	const NAV_TOP = navEl.offsetTop
	window.addEventListener(
		'pointermove',
		(e) => {
			if (e.pointerType !== 'mouse' || !navEl.classList.contains('on')) return
			const b = navIsOpen
				? { width: geo.openW, height: geo.openH }
				: { width: geo.closedW, height: geo.closedH }
			const u = e.clientX - document.documentElement.clientWidth / 2,
				c = e.clientY - (NAV_TOP + b.height / 2)
			const near = navFine.matches && navEdgeDist(u, c, b) <= 20
			if (near !== nf.hov) {
				nf.hov = near
				clearTimeout(navHoverTimer)
				if (near) navSync()
				else {
					nf.sup = false
					navHoverTimer = setTimeout(navSync, 160)
				}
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
			clearTimeout(navHoverTimer)
			navHoverTimer = setTimeout(navSync, 160)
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
			// this tap only closes the menu; what is under it is not meant
			const swallow = (ev) => {
				ev.preventDefault()
				ev.stopPropagation()
			}
			// (on the window: ahead of the page's own listeners, which are on the document)
			window.addEventListener('click', swallow, { capture: true, once: true })
			setTimeout(() => window.removeEventListener('click', swallow, true), 600)
		}
	})
	navEl.addEventListener('keydown', (e) => {
		if (e.key === 'Escape' && navIsOpen) {
			e.stopPropagation()
			nf.clk = false
			nf.sup = true
			navSync()
			navToggle.focus()
		}
	})

	// press: the island gives a little (.96) and lets go; never more than 100 ms to respond
	const navPress = () => nm.s.set(0.96, 'press'),
		navRelease = () => nm.s.set(1, 'release')
	;[navHome, navToggle].forEach((b) => {
		b.addEventListener('pointerdown', navPress)
		;['pointerup', 'pointercancel', 'pointerleave'].forEach((t) =>
			b.addEventListener(t, navRelease)
		)
	})
	navToggle.addEventListener('click', () => {
		if (nf.hov && navIsOpen) return // the mouse already holds it open: a click must not shut it
		nf.clk = !navIsOpen
		nf.sup = navIsOpen
		if (navIsOpen) nf.foc = false
		navSync()
	})
	navToggle.addEventListener('keydown', (e) => {
		if (e.key === 'ArrowDown' && navIsOpen) {
			e.preventDefault()
			navLinks[navCurIdx() ?? 0].focus()
		}
	})
	const plain = (e) => !(e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) // not "open in a new tab"
	navHome.addEventListener('click', (e) => {
		if (plain(e)) pick('home', e)
	})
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
		;['pointerup', 'pointercancel', 'pointerleave'].forEach((t) =>
			b.addEventListener(t, () => {
				if (nm.pop.to === 0.86) nm.pop.set(1, 'release')
			})
		)
		b.addEventListener('click', (e) => {
			if (!plain(e)) return
			const r = b.querySelector('.nav-w').getBoundingClientRect()
			navPicked = { word: NAV_WORDS[i], x: r.left, y: r.top, at: performance.now() }
			navCloseDelay = nf.hov ? 0 : 50
			nf.clk = false
			if (e.detail === 0) {
				nf.foc = false
				nf.sup = true
				navToggle.focus({ preventScroll: true })
			} else if (navEl.contains(document.activeElement)) document.activeElement.blur()
			pick(NAV_KEYS[i], e)
			navSync()
		})
	})
	window.addEventListener('resize', navRefit)
	if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => navPlaceNow(navHere))
	navLinksWrap.inert = true
	cur = place
	navPlaceNow(word)
	navEl.classList.remove('raw')
	setCur(place)

	return {
		el: navEl,
		words: Object.fromEntries(NAV_KEYS.map((k, i) => [k, NAV_WORDS[i]])),
		isOpen: () => navIsOpen,
		close: closeNav,
		dismiss() {
			nf.sup = true // Esc keeps it shut until the mouse leaves
			closeNav()
		},
		setPlace: setNavPlace,
		placeNow: navPlaceNow,
		setCur,
		sepIntro: navSepIntro,
		get introWaiting() {
			return navSepWaiting
		}
	}
}
