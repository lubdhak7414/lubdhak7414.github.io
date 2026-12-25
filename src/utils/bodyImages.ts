import { getImage } from 'astro:assets'
import type { ImageMetadata } from 'astro'

// Screenshots inside an article or a case study: Markdown gives each one a single full-size file, up to 2880px
// wide. Here a screen gets one its own size. The widths are exact, so that nothing is scaled twice and a
// screenshot stays as sharp as it was: the column inside its border is 702px (1404 on a sharp screen), and a
// phone with 390px and three dots to a pixel shows 954.
const WIDTHS = [702, 954, 1404]
const SIZES = '(min-width: 800px) 702px, calc(100vw - 72px)'

const files = import.meta.glob<ImageMetadata>(
	'/src/content/{post,project}/*/*.{png,jpg,jpeg,webp}',
	{ import: 'default', eager: true }
)
// A drawing has its .svg source beside it. Those are small files already, and their thin lines and small text
// would come out softer.
const drawings = Object.keys(
	import.meta.glob('/src/content/{post,project}/*/*.svg', { query: '?url' })
)

const bare = (path: string) => path.replace(/\.\w+$/, '')

/** An entry's HTML with those sizes on its screenshots. `folder` is where the entry's own files are. */
export async function sizeBodyImages(html: string, folder: string) {
	const sized = new Map<string, string>()
	for (const [img, full, name] of html.matchAll(
		/<img\b[^>]*\ssrc="(\/_astro\/([^"/]+)\.[\w-]+\.webp)"[^>]*>/g
	)) {
		const own = folder + decodeURI(name!)
		const src = Object.entries(files).find(([path]) => bare(path) === own)?.[1]
		if (!src || src.width <= Math.max(...WIDTHS) || drawings.some((path) => bare(path) === own))
			continue
		const { srcSet } = await getImage({ src, format: 'webp', widths: WIDTHS })
		const srcset = `${srcSet.attribute}, ${full} ${src.width}w`
		sized.set(img, img.replace('<img', `<img srcset="${srcset}" sizes="${SIZES}"`))
	}
	return html.replace(/<img\b[^>]*>/g, (img) => sized.get(img) ?? img)
}
