import type { SiteConfig } from '@/types'
import type { AstroExpressiveCodeOptions } from 'astro-expressive-code'

export const siteConfig: SiteConfig = {
	author: 'Safwan Usaid Lubdhak',
	url: 'https://saf1.me',
	title: 'Safwan Usaid Lubdhak',
	description: 'Full stack developer in Dhaka: projects, writing and contact',
	role: 'Full stack developer',
	location: 'Bangladesh',
	bio: 'Works on web apps at Metaora, builds and fixes WordPress sites for small businesses, and writes open-source Linux desktop tools.',
	socials: {
		github: 'https://github.com/lubdhak7414',
		linkedin: 'https://www.linkedin.com/in/lubdhak7414/',
		email: 'hello@saf1.me'
	},
	// HTML lang attribute (BaseLayout.astro, index.astro) and the feeds' language
	lang: 'en-GB',
	// og:locale meta, emitted in src/components/HeadMeta.astro
	ogLocale: 'en_GB'
}

// Code-block theme for the "Breeze desk" design: Kate's Breeze Light syntax colours on
// the --soft grey, adjusted so every token clears WCAG AA (>= 4.5:1) on #F5F5F5.
// Background and line colours match --soft and --line in src/styles/app.css.
const breezeDeskCodeTheme = {
	name: 'breeze-desk',
	type: 'light' as const,
	colors: {
		'editor.background': '#F5F5F5',
		'editor.foreground': '#232629',
		'editor.selectionBackground': '#DEDEDE',
		'editorLineNumber.foreground': '#646A70',
		'terminal.background': '#F5F5F5',
		focusBorder: '#1A6AA6'
	},
	settings: [
		{ settings: { foreground: '#232629', background: '#F5F5F5' } },
		{
			scope: ['comment', 'punctuation.definition.comment', 'string.comment'],
			settings: { foreground: '#6B6A68' }
		},
		{
			scope: ['keyword', 'storage', 'storage.type', 'storage.modifier', 'variable.language'],
			settings: { foreground: '#1F1C1B', fontStyle: 'bold' }
		},
		{
			scope: ['string', 'punctuation.definition.string', 'string.template', 'markup.inline.raw'],
			settings: { foreground: '#B30000' }
		},
		{
			scope: [
				'entity.name.type',
				'entity.name.class',
				'entity.other.inherited-class',
				'support.type',
				'support.class',
				'entity.name.tag'
			],
			settings: { foreground: '#0057AE' }
		},
		{
			scope: ['entity.name.function', 'support.function', 'entity.other.attribute-name'],
			settings: { foreground: '#644A9B' }
		},
		{
			scope: ['constant.numeric', 'constant.language'],
			settings: { foreground: '#875F00' }
		}
	]
}

// https://expressive-code.com/reference/configuration/
export const expressiveCodeOptions: AstroExpressiveCodeOptions = {
	themes: [breezeDeskCodeTheme],
	// Every token colour passes WCAG AA (>= 4.5:1) on the code background; EC's default
	// 5.5 floor would recolour the comment and number colours away from the theme.
	minSyntaxHighlightingColorContrast: 4.5,
	// Shell blocks are plain boxes: an empty title bar says nothing.
	// A path comment on the first line stays a comment: it made a tab on two blocks and not on others.
	frames: { extractFileNameFromCode: false },
	defaultProps: {
		overridesByLang: { 'bash,sh,shell,shellsession,zsh,fish': { frame: 'none' } }
	},
	useThemedScrollbars: false,
	styleOverrides: {
		borderRadius: '6px',
		borderColor: '#DEDEDE',
		codeFontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
		codeFontSize: '14px',
		codeLineHeight: '1.65',
		codePaddingBlock: '1rem',
		codePaddingInline: '1rem',
		uiFontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
		uiFontSize: '13px',
		uiLineHeight: '1.5',
		frames: {
			frameBoxShadowCssValue: 'none',
			shadowColor: 'transparent',
			editorTabBarBackground: '#F5F5F5',
			editorActiveTabBackground: '#F5F5F5',
			editorActiveTabForeground: '#494949',
			editorActiveTabIndicatorTopColor: 'transparent',
			editorActiveTabIndicatorBottomColor: 'transparent',
			editorTabBarBorderBottomColor: '#DEDEDE',
			terminalBackground: '#F5F5F5',
			terminalTitlebarBackground: '#F5F5F5',
			terminalTitlebarForeground: '#494949',
			terminalTitlebarDotsOpacity: '0',
			terminalTitlebarBorderBottomColor: '#DEDEDE'
		}
	}
}
