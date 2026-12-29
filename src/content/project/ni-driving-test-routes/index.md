---
title: 'NI Driving Test Routes website'
name: 'NI Driving Test Routes'
description: 'A WooCommerce shop selling driving test route guides for Northern Ireland, built on WordPress and Elementor, which I have kept running since launch.'
publishDate: '03 November 2024'
homePageIdx: 11
updatedDate: '03 November 2024'
coverImage:
  src: './cover.jpg'
  alt: 'NI Driving Test Routes website'
links:
  - { label: 'live site', url: 'https://testroutesni.co.uk/', kind: 'live' }
tags: ['web-development', 'wordpress', 'woocommerce', 'elementor', 'seo']
facts:
  status: 'Live'
  client: 'Test Routes NI'
  stack: ['WordPress', 'WooCommerce', 'Elementor', 'Stripe']
shot:
  src: './homepage.png'
  alt: 'NI Driving Test Routes homepage: headline, call-to-action buttons and a road-sign photo'
glance:
  does: 'A shop selling driving test route guides for the test centres in Northern Ireland.'
  did: 'Built the site and have looked after it since launch.'
---

I built a site about Northern Ireland driving test routes. The audience: people nervous about their test who want to know exactly where they'll be driving. Many of them look on a phone, so the pages have to load fast on one.

The brief was straightforward. Useful content. Fast pages. A clean mobile experience. And a way to pay for the routes: the site is a shop. Each test centre's route guide is a product in WooCommerce, paid for by card through Stripe. It runs on WordPress with the Elementor page builder.

> **Key Takeaways**
>
> - The people who use it are nervous about their test and often on a phone, so every page has to load fast on one.
> - Each test centre's route guide is a WooCommerce product, paid for by card through Stripe.
> - In PageSpeed Insights it scored 97 for performance on desktop and 91 on mobile, with the main content on screen in 0.7 s and 2.6 s.
> - I've kept the site running since launch: updates, payment checks, a bonus guide with each purchase and a link to the companion app.

![Homepage](./homepage.png)

## What the site covers

Route pages for all 19 test centres in Northern Ireland, the "show me, tell me" vehicle questions examiners ask at the start of the test, road signs, and a contact page. The home page leads with two actions: explore the test routes, or download the companion app.

![The 'Tell me' questions, as an accordion: each question opens to its answer](./faq-ni-test.png)

## How the site performed

I tested the site with Google PageSpeed Insights on 6 December 2024.

| PageSpeed Insights       | Desktop | Mobile |
| ------------------------ | ------: | -----: |
| Performance              |      97 |     91 |
| Accessibility            |      93 |     94 |
| Best practices           |      93 |     96 |
| SEO                      |      85 |     85 |
| First Contentful Paint   |   0.7 s |  2.6 s |
| Largest Contentful Paint |   0.7 s |  2.6 s |

Desktop loads its main content in 0.7 seconds. Mobile is slower on PageSpeed's simulated mid-range phone over slow 4G: 2.6 seconds. That's the figure to watch, since people preparing for a test often check routes on a phone.

![PageSpeed Insights desktop report, 6 December 2024: performance 97, accessibility 93, best practices 93, SEO 85](./page-speed-desktop.png)

![PageSpeed Insights mobile report, 6 December 2024: performance 91, accessibility 94, best practices 96, SEO 85](./page-speed-phone.png)

## Keeping it running

I've kept looking after the site since launch. Some of that work:

- **Updates.** PHP, WordPress and every plugin kept current, with card payments through Stripe checked after updates.
- **A bonus guide with each purchase.** The route guides now come with a bonus PDF, added to the products in WooCommerce, with a banner on the product and checkout pages.
- **The app.** The site's popup now links to the companion app in the App Store, and I changed when the popup appears.
- **An FAQ page.** A new page of common questions, added after launch.
