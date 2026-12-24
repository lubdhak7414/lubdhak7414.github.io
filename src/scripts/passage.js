/* eslint-disable no-undef, @typescript-eslint/ban-ts-comment */
// @ts-nocheck
// The way from one page to the next, the same as between the places of the home page: what is on screen
// gathers into one black circle, and the next page opens out of it. While a page is being read the circle is
// the star in the menu; it comes down to gather the page and goes back up when the new one is there.
// The home page draws its own half (engine.js); look: .passage in app.css.
const DOT = { x: 0.5, y: 0.42, r: 10 } // as in engine.js
const OUT_MS = 520,
	IN_MS = 600
const CAMERA = 'cubic-bezier(0.7, 0, 0.3, 1)',
	RISE = 'cubic-bezier(0.16, 1, 0.3, 1)',
	SINK = 'cubic-bezier(0.5, 0, 0.9, 0.4)'
const still = matchMedia('(prefers-reduced-motion: reduce)')
const root = document.documentElement

/** Where the menu's star is, as a transform of the circle on its spot. */
function atStar() {
	const s = document.querySelector('.nav .mark circle')?.getBoundingClientRect()
	if (!s) return 'scale(0)'
	const x = s.left + s.width / 2 - DOT.x * innerWidth,
		y = s.top + s.height / 2 - DOT.y * innerHeight
	return `translate(${x}px, ${y}px) scale(${s.width / 2 / DOT.r})`
}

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
export function gather() {
	going ??= gatherNow()
	return going
}
async function gatherNow() {
	const page = document.querySelector('.column'),
		dot = document.getElementById('passage')
	if (still.matches || !page || !dot) return
	// a page that is still opening turns round where it is
	const from = root.classList.contains('opening')
			? getComputedStyle(dot).transform
			: root.classList.contains('passing')
				? 'none'
				: atStar(),
		at = page.getBoundingClientRect()
	clearTimeout(window.passageTimer)
	root.classList.remove('opening')
	root.classList.add('passing')
	page.style.transformOrigin = `${DOT.x * innerWidth - at.left}px ${DOT.y * innerHeight - at.top}px`
	const moves = [
		page.animate(
			[
				{ opacity: 1, transform: 'none' },
				{ opacity: 0, transform: 'scale(0.6)' }
			],
			{ duration: OUT_MS * 0.8, easing: SINK, fill: 'forwards' }
		),
		dot.animate([{ transform: from }, { transform: 'none' }], {
			duration: OUT_MS,
			easing: CAMERA,
			fill: 'forwards'
		})
	]
	await Promise.all(moves.map((m) => m.finished.catch(() => {})))
}

/** The page opens out of the circle, which goes up to be the star in the menu. */
export function open() {
	clearTimeout(window.passageTimer)
	going = null
	const page = document.querySelector('.column'),
		dot = document.getElementById('passage')
	page?.getAnimations().forEach((a) => a.cancel())
	if (page) page.style.transformOrigin = ''
	if (!root.classList.contains('passing')) return
	root.classList.remove('passing')
	if (still.matches || !dot) return
	root.classList.add('opening')
	dot.getAnimations().forEach((a) => a.cancel())
	const up = dot.animate([{ transform: 'none' }, { transform: atStar() }], {
		duration: IN_MS,
		easing: CAMERA,
		fill: 'forwards'
	})
	up.finished.then(
		() => {
			root.classList.remove('opening')
			up.cancel()
		},
		() => {}
	)
	// block by block, out of the circle: down from it below, up from it above
	parts().forEach((el, i) =>
		el.animate(
			[
				{
					opacity: 0,
					transform: `translateY(${el.getBoundingClientRect().top > innerHeight * DOT.y ? -22 : 22}px)`
				},
				{ opacity: 1, transform: 'none' }
			],
			{ duration: 720, delay: 240 + Math.min(i, 6) * 60, easing: RISE, fill: 'backwards' }
		)
	)
}

/** The first opening after a full load, unless another page was asked for already. */
export const openFirst = () => going || open()

/** Tell the next page that it starts from the circle. */
export function passOn() {
	try {
		sessionStorage.setItem('passage', String(Date.now()))
	} catch {
		/* storage is off: the next page simply appears */
	}
}
