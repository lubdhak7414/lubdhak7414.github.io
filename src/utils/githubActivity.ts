// A year of GitHub activity, one level (0 to 4) and one count per day, read from the public profile when the site
// is built. If GitHub cannot be reached the saved copy next to this file is used, so a build never depends on it.
// Refresh the saved copy with: node src/utils/githubActivity.ts
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const SAVED = join(process.cwd(), 'src/utils/githubActivity.json')

/** Oldest day first; `from` is a Sunday. */
export interface Activity {
	from: string
	levels: string
	counts: number[]
}

async function read(user: string): Promise<Activity> {
	const res = await fetch(`https://github.com/users/${user}/contributions`, {
		signal: AbortSignal.timeout(6000)
	})
	if (!res.ok) throw new Error(`GitHub answered ${res.status}`)
	const html = await res.text()
	const counts = new Map(
		[...html.matchAll(/<tool-tip[^>]*\bfor="([^"]+)"[^>]*>\s*([\d,]+|No) contribution/g)].map(
			([, id, n]) => [id, n === 'No' ? 0 : Number(n.replace(/,/g, ''))]
		)
	)
	const days = [...html.matchAll(/<td\b[^>]*\bdata-date="[^"]+"[^>]*>/g)]
		.map(([tag]) => {
			const get = (name: string) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1]
			return {
				date: get('data-date') ?? '',
				level: Number(get('data-level')),
				count: counts.get(get('id') ?? '') ?? 0
			}
		})
		.sort((a, b) => (a.date < b.date ? -1 : 1))
	if (days.length < 360 || !counts.size) throw new Error('GitHub changed its page')
	return {
		from: days[0].date,
		levels: days.map((d) => d.level).join(''),
		counts: days.map((d) => d.count)
	}
}

// read once: the sky is built at three addresses and shows the same year at each
let kept: Promise<Activity> | undefined
export function githubActivity(profileUrl: string): Promise<Activity> {
	return (kept ??= load(profileUrl))
}
async function load(profileUrl: string): Promise<Activity> {
	try {
		return await read(new URL(profileUrl).pathname.split('/')[1])
	} catch (error) {
		console.warn(`[github activity] using the saved copy: ${(error as Error).message}`)
		return JSON.parse(await readFile(SAVED, 'utf8'))
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const data = await read('lubdhak7414')
	await writeFile(SAVED, JSON.stringify(data) + '\n')
	console.log(
		`saved ${data.counts.length} days, ${data.counts.reduce((a, b) => a + b, 0)} contributions`
	)
}
