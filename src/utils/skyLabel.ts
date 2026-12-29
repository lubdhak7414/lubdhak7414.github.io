/** What the way back from an ordinary page is called: the place on the home page it opens. */
export function skyLabel(sky: string): string {
	if (sky === '/contact/') return 'back to the rocket'
	if (sky === '/about/') return 'back to the star'
	if (sky === '/') return 'back to the sky'
	if (sky.startsWith('/#writing')) return 'back to writing' // as the menu calls it
	return 'back to the close-up' // of one project
}
