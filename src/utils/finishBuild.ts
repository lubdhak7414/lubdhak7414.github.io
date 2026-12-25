// The last steps of a build, on its finished files.
import { readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AstroIntegration } from 'astro'

const all = (text: string, find: RegExp) => [...text.matchAll(find)].map(([, name]) => name!)

/** The scripts a script starts with, and theirs. (What it loads later, with import(), is not among them.) */
function chain(entries: string[], imports: Map<string, string[]>) {
	const seen = new Set(entries)
	for (const name of seen) imports.get(name)?.forEach((next) => seen.add(next))
	return [...seen]
}

export function finishBuild(): AstroIntegration {
	return {
		name: 'finish-build',
		hooks: {
			'astro:build:done': async ({ dir, logger }) => {
				const root = fileURLToPath(dir)
				const files = (await readdir(root, { recursive: true, withFileTypes: true }))
					.filter((file) => file.isFile() && /\.(html|js|css|xml|txt|webmanifest)$/.test(file.name))
					.map((file) => join(file.parentPath, file.name))
				const texts = new Map<string, string>()
				await Promise.all(files.map(async (file) => texts.set(file, await readFile(file, 'utf8'))))

				const imports = new Map<string, string[]>()
				for (const [file, text] of texts)
					if (file.endsWith('.js'))
						imports.set(
							file.split('/').pop()!,
							all(text, /(?:\bfrom|\bimport)\s*["']\.\/([\w.-]+\.js)["']/g)
						)
				const scripts = (html: string) =>
					chain(all(html, /<script type="module" src="\/_astro\/([^"]+)"/g), imports)
				const styles = (html: string) =>
					all(html, /<link rel="stylesheet" href="\/_astro\/([^"]+)"/g)
				const sky = texts.get(join(root, 'index.html')) ?? ''

				for (const [file, html] of texts) {
					if (!file.endsWith('.html') || !html.includes('<script type="module"')) continue
					const mine = scripts(html)
					// Every script the page starts with is asked for at once: left to itself the browser finds the
					// ones they import only after reading them, up to three rounds later.
					let head = mine
						.map((name) => `<link rel="modulepreload" href="/_astro/${name}">`)
						.join('')
					// An ordinary page also knows what the sky is made of, to fetch it as soon as someone is on
					// the way there (BaseLayout.astro).
					if (html.includes('name="astro-view-transitions-enabled"')) {
						const have = [...mine, ...styles(html)]
						const more = [...scripts(sky), ...styles(sky)].filter((name) => !have.includes(name))
						head += `<meta name="sky-files" content="${more.join(' ')}">`
					}
					const next = html.replace(/(?=<link rel="stylesheet"|<\/head>)/, head)
					texts.set(file, next)
					await writeFile(file, next)
				}

				// Vite also writes the original of every picture and drawing it was shown; most are not used.
				const used = new Set(
					[...texts.values()].flatMap((text) =>
						all(
							decodeURI(text.replace(/%(?![\dA-F]{2})/gi, '%25')),
							/([\w@ .~+-]+\.[a-z\d]{2,5})\b/g
						)
					)
				)
				const unused = (await readdir(join(root, '_astro'))).filter((name) => !used.has(name))
				await Promise.all(unused.map((name) => rm(join(root, '_astro', name))))
				logger.info(`${unused.length} unused files left out of _astro.`)
			}
		}
	}
}
