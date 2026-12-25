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
					.filter(
						(file) =>
							file.isFile() && /\.(html|js|css|xml|txt|webmanifest|svg|json)$/.test(file.name)
					)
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

				const add = async (file: string, tags: string) => {
					const next = texts.get(file)!.replace('</head>', tags + '</head>')
					texts.set(file, next)
					await writeFile(file, next)
				}
				// About and contact are the sky opened at one place: their text shows once its scripts run, so all of
				// them are asked for at once. (Left to itself the browser finds them in up to three rounds.) Not on other
				// pages: their text is there without a script, and would come later on a slow line.
				for (const place of ['about', 'contact']) {
					const file = join(root, place, 'index.html')
					const names = scripts(texts.get(file)!)
					if (!names.length) throw new Error(`No scripts found in ${file}: has their tag changed?`)
					await add(
						file,
						names.map((name) => `<link rel="modulepreload" href="/_astro/${name}">`).join('')
					)
				}
				// An ordinary page knows what the sky is made of, to fetch it as soon as someone is on the way there
				// (BaseLayout.astro).
				for (const [file, html] of texts) {
					if (!file.endsWith('.html') || !html.includes('name="astro-view-transitions-enabled"'))
						continue
					const have = [...scripts(html), ...styles(html)]
					const more = [...scripts(sky), ...styles(sky)].filter((name) => !have.includes(name))
					await add(file, `<meta name="sky-files" content="${more.join(' ')}">`)
				}

				// Vite also writes the original of every picture and drawing it was shown; most are not used.
				const everything = [...texts.values()].join('\n')
				const unused = (await readdir(join(root, '_astro'))).filter(
					(name) => !everything.includes(name) && !everything.includes(encodeURI(name))
				)
				await Promise.all(unused.map((name) => rm(join(root, '_astro', name))))
				logger.info(`${unused.length} unused files left out of _astro.`)
			}
		}
	}
}
