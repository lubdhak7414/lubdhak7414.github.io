import rss from '@astrojs/rss'
import MarkdownIt from 'markdown-it'
import sanitizeHtml from 'sanitize-html'
import { siteConfig } from '@/site-config'
import { getAllPosts, isoDate, sortByPublishDate } from '@/utils'

const parser = new MarkdownIt()

export const GET = async () => {
	// Series parts are reached from their series page, not pushed to feed readers 24 at a time.
	const posts = (await getAllPosts()).filter((post) => !post.data.series)

	return rss({
		title: siteConfig.title,
		description: 'Articles on WordPress, web security, Linux and computer science.',
		site: import.meta.env.SITE,
		xmlns: { atom: 'http://www.w3.org/2005/Atom' },
		customData: `<language>${siteConfig.lang}</language><atom:link href="${siteConfig.url}/rss.xml" rel="self" type="application/rss+xml"/>`,
		items: sortByPublishDate(posts).map((post) => ({
			title: post.data.title,
			description: post.data.description,
			pubDate: new Date(isoDate(post.data.publishDate)), // the calendar day, wherever it is built
			link: `/blog/${post.id}/`,
			// Full article body as HTML. Body images use relative (`./`) paths that
			// only resolve through Astro's image pipeline on-site, so strip <img> from
			// the feed rather than ship links that 404 in readers.
			content: sanitizeHtml(parser.render(post.body ?? ''), {
				allowedTags: sanitizeHtml.defaults.allowedTags.filter((tag) => tag !== 'img')
			})
		}))
	})
}
