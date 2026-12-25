import { siteConfig } from '@/site-config'
import face from '@/assets/face.png'

// Canonical site origin - single source of truth lives in site.config.ts (and is
// also used as `site` in astro.config.mjs), so a domain change updates the `@id`,
// canonical URLs, and entity consolidation in one place.
const ORIGIN = siteConfig.url

// Canonical author/entity identifier. The full `Person` object is emitted on the
// homepage and /about (the entity hub) sharing this `@id`, so Google treats them
// as one entity; every other page (blog posts) references the entity by `@id`
// only, avoiding duplicate structured data across the site.
export const PERSON_ID = `${ORIGIN}/#person`

/** Whoever wrote a page: the same person, named, because the full entry is not on that page. */
export const authorRef = {
	'@type': 'Person',
	'@id': PERSON_ID,
	name: siteConfig.author,
	url: `${ORIGIN}/about/`
}

const [givenName, ...rest] = siteConfig.author.split(' ')
const familyName = rest.at(-1) ?? ''

export const personSchema = {
	'@context': 'https://schema.org',
	'@type': 'Person',
	'@id': PERSON_ID,
	name: siteConfig.author,
	givenName,
	familyName,
	alternateName: ['Safwan Lubdhak', 'Safwan U. Lubdhak'],
	url: ORIGIN,
	mainEntityOfPage: `${ORIGIN}/about/`,
	email: `mailto:${siteConfig.socials.email}`,
	jobTitle: siteConfig.role,
	description: siteConfig.bio,
	image: new URL(face.src, ORIGIN).href,
	worksFor: { '@type': 'Organization', name: 'Metaora' },
	knowsAbout: ['Software Development', 'KDE', 'Linux', 'Web Development', 'Databases', 'DevOps'],
	address: {
		'@type': 'PostalAddress',
		addressCountry: siteConfig.location
	},
	sameAs: [siteConfig.socials.github, siteConfig.socials.linkedin]
}

export const websiteSchema = {
	'@context': 'https://schema.org',
	'@type': 'WebSite',
	'@id': `${ORIGIN}/#website`,
	name: siteConfig.author,
	alternateName: ['saf1', 'saf1.me'],
	url: `${ORIGIN}/`,
	inLanguage: siteConfig.lang,
	publisher: { '@id': PERSON_ID },
	copyrightHolder: { '@id': PERSON_ID },
	copyrightYear: new Date().getFullYear()
}

/** A page that is a list: what is on it, in its order. */
export const listSchema = (
	path: string,
	name: string,
	description: string,
	items: { name: string; path: string }[]
) => ({
	'@context': 'https://schema.org',
	'@type': 'CollectionPage',
	url: ORIGIN + path,
	name,
	description,
	inLanguage: siteConfig.lang,
	isPartOf: { '@id': websiteSchema['@id'] },
	author: authorRef,
	mainEntity: {
		'@type': 'ItemList',
		numberOfItems: items.length,
		itemListElement: items.map((item, i) => ({
			'@type': 'ListItem',
			position: i + 1,
			name: item.name,
			url: ORIGIN + item.path
		}))
	}
})
