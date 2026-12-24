/** What the way back from an ordinary page is called: the place on the home page it opens. */
export function skyLabel(sky: string): string {
	if (sky === '/#contact') return 'back to the rocket'
	if (sky === '/#about') return 'back to the star'
	if (sky === '/' || sky.startsWith('/#writing')) return 'back to the sky'
	return 'back to the planet' // a close-up of one project
}
