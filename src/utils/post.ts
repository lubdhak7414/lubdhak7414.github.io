import type { CollectionEntry } from 'astro:content'
import { getCollection } from 'astro:content'

export type Entry = CollectionEntry<'post'> | CollectionEntry<'project'>

/** Note: this function filters out draft posts based on the environment */
export async function getAllPosts() {
	return await getCollection('post', ({ data }) => {
		return import.meta.env.PROD ? data.draft !== true : true
	})
}

/**
 * Projects in homepage order: `homePageIdx` first, then newest, then title. Callers must
 * not re-sort. Drafts are filtered in production only, like posts.
 */
export async function getAllProjects() {
	const projects = await getCollection('project', ({ data }) => {
		return import.meta.env.PROD ? data.draft !== true : true
	})
	return projects.sort(
		(a, b) =>
			(a.data.homePageIdx ?? Infinity) - (b.data.homePageIdx ?? Infinity) ||
			b.data.publishDate.valueOf() - a.data.publishDate.valueOf() ||
			a.data.title.localeCompare(b.data.title)
	)
}

/** Canonical URL path for a post or a project. */
export function entryHref(entry: Entry) {
	return entry.collection === 'project' ? `/projects/${entry.id}/` : `/blog/${entry.id}/`
}

/**
 * The attributes of a link to it. A project opens one way from everywhere: its close-up on the home page
 * (/#<id>) first, then the case study. `data-closeup` is what BaseLayout.astro goes by; the address stays
 * the case study's, for search engines and for a browser without scripts. That page is not loaded ahead from here:
 * the close-up does it.
 */
export function entryLink(entry: Entry) {
	const project = entry.collection === 'project'
	return {
		href: entryHref(entry),
		'data-closeup': project ? entry.id : undefined,
		'data-astro-prefetch': project ? 'false' : undefined
	}
}

/** Topics whose name is more than their slug with spaces. */
const TOPIC: Record<string, string> = {
	alsa: 'ALSA',
	'arch-linux': 'Arch Linux',
	bison: 'Bison',
	cachyos: 'CachyOS',
	cloudflare: 'Cloudflare',
	codeigniter: 'CodeIgniter',
	cpp: 'C++',
	devops: 'DevOps',
	dns: 'DNS',
	docker: 'Docker',
	elementor: 'Elementor',
	fastapi: 'FastAPI',
	flex: 'Flex',
	'game-dev': 'game development',
	kde: 'KDE',
	linux: 'Linux',
	llm: 'language models',
	mysql: 'MySQL',
	nlp: 'natural language processing',
	'open-source': 'open source',
	'page-speed-optimization': 'page speed',
	php: 'PHP',
	python: 'Python',
	pytorch: 'PyTorch',
	qml: 'QML',
	'self-hosting': 'self-hosting',
	seo: 'SEO',
	woocommerce: 'WooCommerce',
	wordpress: 'WordPress'
}
/** A tag as people read it: "C++", "incident response". */
export const topic = (tag: string) => TOPIC[tag] ?? tag.replace(/-/g, ' ')

/** Tags worth showing next to an item: `project` is a bookkeeping tag, not a topic. */
export function displayTags(entry: Entry) {
	return entry.data.tags.filter((tag) => tag !== 'project')
}

/** Newest first by original publish date (the date the blog index shows and groups by). */
export function sortByPublishDate<T extends Entry>(posts: Array<T>) {
	return [...posts].sort((a, b) => b.data.publishDate.valueOf() - a.data.publishDate.valueOf())
}

/** Note: This function doesn't filter draft posts, pass it the result of getAllPosts above to do so. */
export function getAllTags(posts: Array<Entry>) {
	return posts.flatMap((post) => [...post.data.tags])
}

/** Note: This function doesn't filter draft posts, pass it the result of getAllPosts above to do so. */
export function getUniqueTags(posts: Array<Entry>) {
	return [...new Set(getAllTags(posts))]
}

/** What a topic holds: "5 articles · 2 projects". */
export function countLabel(entries: Array<Entry>) {
	const projects = entries.filter((entry) => entry.collection === 'project').length
	return (
		[
			[entries.length - projects, 'article'],
			[projects, 'project']
		] as const
	)
		.filter(([n]) => n > 0)
		.map(([n, word]) => `${n} ${word}${n === 1 ? '' : 's'}`)
		.join(' · ')
}

/** Note: This function doesn't filter draft posts, pass it the result of getAllPosts above to do so. */
export function getUniqueTagsWithCount(posts: Array<Entry>): Array<[string, number]> {
	return [
		...getAllTags(posts).reduce(
			(acc, t) => acc.set(t, (acc.get(t) || 0) + 1),
			new Map<string, number>()
		)
	].sort((a, b) => b[1] - a[1])
}
