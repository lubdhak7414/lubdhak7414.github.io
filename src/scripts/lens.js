// Where the telescope of a close-up stands on the home page. The case study needs it too: its pieces fly back
// to exactly this spot (passage.js), and the telescope opens there (orbit/engine.js).
// `safe`: what a notch takes from the side.
export function lensAt(W, H, safe = 0) {
	const short = H < 480 && W > H && W >= 480 // a phone on its side: the text stays beside the circle
	if (W >= 860 || short) {
		const tiny = short && (W < 620 || H < 340), // the smallest phones: the text needs the width more
			R = Math.min(W * 0.2, H * (short ? (tiny ? 0.24 : H < 380 ? 0.28 : 0.32) : 0.34))
		return {
			R,
			lx: short ? R + (tiny ? 32 : 44) + safe : Math.max(R + 60, W * 0.5 - 220),
			ly: H * 0.5 + (short ? 22 : 0),
			beside: true
		}
	}
	const R = Math.min(W * 0.32, H * (H < 660 ? 0.105 : H < 700 ? 0.12 : H < 760 ? 0.13 : 0.2))
	return { R, lx: W / 2, ly: R + 86, beside: false }
}
