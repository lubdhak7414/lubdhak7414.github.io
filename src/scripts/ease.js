// Shared by the home page and the menu.
export const clamp = (v) => Math.max(0, Math.min(1, v))

// a cubic-bezier ease, like an After Effects keyframe curve
export function bezier(x1, y1, x2, y2) {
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
