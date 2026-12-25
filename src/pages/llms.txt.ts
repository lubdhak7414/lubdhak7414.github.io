import { getAllPosts, getAllProjects, getSeries, sortByPublishDate } from '@/utils'
import { siteConfig } from '@/site-config'

export const prerender = true

export async function GET() {
	const posts = await getAllPosts()
	const articles = sortByPublishDate(posts.filter((post) => !post.data.series))
	const series = getSeries(posts)
	const projects = await getAllProjects()

	// Escape Markdown link-text metacharacters in a title.
	const escapeTitle = (title: string) =>
		title
			.replace(/\[/g, '\\[')
			.replace(/\]/g, '\\]')
			.replace(/\(/g, '\\(')
			.replace(/\)/g, '\\)')
			.replace(/`/g, '\\`')
			.replace(/\*/g, '\\*')

	const lines = [
		`# ${siteConfig.title}`,
		'',
		`> ${siteConfig.description}`,
		'',
		`Website: ${siteConfig.url}`,
		...(projects.length > 0
			? [
					'',
					'## Projects',
					...projects.map(
						(project) =>
							`- [${escapeTitle(project.data.title)}](${new URL(`/projects/${project.id}/`, siteConfig.url).href})`
					)
				]
			: []),
		...(articles.length > 0
			? [
					'',
					'## Articles',
					...articles.map(
						(post) =>
							`- [${escapeTitle(post.data.title)}](${new URL(`/blog/${post.id}/`, siteConfig.url).href})`
					)
				]
			: []),
		...series.flatMap((s) => [
			'',
			`## ${escapeTitle(s.title)}`,
			`- [${escapeTitle(s.title)}](${new URL(`/series/${s.slug}/`, siteConfig.url).href})`,
			...s.parts.map(
				(part) =>
					`- [${escapeTitle(part.data.title)}](${new URL(`/blog/${part.id}/`, siteConfig.url).href})`
			)
		]),
		'',
		'## Resources',
		`- Writing: ${new URL('/blog/', siteConfig.url).href}`,
		`- About: ${new URL('/about/', siteConfig.url).href}`,
		`- Experience and skills: ${new URL('/experience/', siteConfig.url).href}`,
		`- What I can help with: ${new URL('/what-i-can-help-with/', siteConfig.url).href}`,
		`- Contact: ${new URL('/contact/', siteConfig.url).href}`,
		`- RSS: ${new URL('/rss.xml', siteConfig.url).href}`
	]

	return new Response(lines.join('\n') + '\n', {
		headers: {
			'Content-Type': 'text/plain; charset=utf-8'
		}
	})
}
