<p align="center">
  <a href="https://yournextstore.com">
    <img src="public/logo.svg" height="128">
  </a>
</p>

<h1 align="center">Your Next Store</h1>

<p align="center">
  <strong>Open-source AI-native Next.js e-commerce template.</strong>
</p>
<p align="center">
Powered by Stripe. Built for AI coding tools.
</p>

<div align="center">
  <a href="https://demo.yournextstore.com">
    <img src="public/screenshot.png" alt="Your Next Store Demo" width="800" />
  </a>
  <p><strong>Live Demo:</strong> <a href="https://demo.yournextstore.com">demo.yournextstore.com</a></p>
</div>

<div align="center">
  <a href="https://github.com/yournextstore/yournextstore/stargazers"><img src="https://img.shields.io/github/stars/yournextstore/yournextstore?style=for-the-badge&logo=github&labelColor=181717&color=181717" alt="GitHub Stars" /></a>
  <a href="https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fyournextstore%2Fyournextstore&env=ENABLE_EXPERIMENTAL_COREPACK,YNS_API_KEY&envDescription=Read%20more%20about%20required%20env%20variables%20in%20YNS&envLink=https%3A%2F%2Fgithub.com%2Fyournextstore%2Fyournextstore%2Ftree%2Fupcoming%3Ftab%3Dreadme-ov-file%23add-environmental-variables&project-name=yournextstore&repository-name=yournextstore&demo-title=Your%20Next%20Store&demo-description=A%20Next.js%20boilerplate%20for%20building%20your%20online%20store%20instantly%3A%20simple%2C%20quick%2C%20powerful.&demo-url=https%3A%2F%2Fdemo.yournextstore.com%2F&demo-image=https%3A%2F%2Fyournextstore.com%2Fdemo.png"><img src="https://img.shields.io/badge/Deploy-Vercel-000?style=for-the-badge&logo=vercel&labelColor=000" alt="Deploy with Vercel" /></a>
  <a href="https://yournextstore.com/discord"><img src="https://img.shields.io/discord/1206629600483082341?style=for-the-badge&logo=discord&logoColor=white&labelColor=5865F2&color=5865F2" alt="Discord" /></a>
  <a href="https://www.producthunt.com/posts/your-next-store"><img src="https://img.shields.io/badge/Product%20Hunt-720-DA552F?style=for-the-badge&logo=producthunt&logoColor=white&labelColor=DA552F" alt="Product Hunt" /></a>
</div>

<br/>

| | |
|:---|:---|
| **AI-Friendly Codebase** | Ships with [AGENTS.md](AGENTS.md) — idiomatic patterns, Commerce Kit SDK with typed methods. Claude Code, Cursor, and Codex work out of the box |
| **Stripe-Native** | Direct Stripe API integration — checkout, billing, subscriptions |
| **Next.js 16** | App Router, React Server Components, React Compiler |
| **Open Source** | Self-host anywhere, deploy to Vercel in one click |

## Quick Start

```bash
git clone https://github.com/yournextstore/yournextstore.git
cd yournextstore && bun install
cp .env.example .env.local   # Add your YNS_API_KEY from https://yns.store/manage/settings/api
bun dev
```

Open [localhost:3000](http://localhost:3000) — your store is running.

## Why AI Tools Work Better Here

| | |
|---|---|
| **Familiar patterns** | Idiomatic Next.js App Router (Server Components, Server Actions, `"use cache"`) — matches what LLMs have seen thousands of times |
| **Commerce Kit SDK** | `productCards()` and `cartUpsert()` have typed inputs and responses |
| **Well-defined domain** | Products, variants, carts, checkout — the data models already exist with clear types. No need for the LLM to invent them |
| **AGENTS.md** | Full project context, SDK examples, Biome rules, and validation checklist — AI agents understand the codebase before writing a single line |

## Storefront data

The template requires commerce-kit 0.93.0 or later. Use the shared `commerce` client in `lib/commerce.ts` and the cached navigation and sitemap loaders in `lib/catalog-paths.ts`. When upgrading an existing theme, verify that its platform serves the compact views before updating the SDK and the template together.

Use `productCards` for grids and ranked search, `collectionCards` for shelves, `collectionPage` for a collection with structured data and `productRelatedCards` for suggestions. Use `productPaths` for sitemap entries, `categoryTree` for navigation and `productGetCached` once for a product page. Indexes use `collectionLinks`, `legalPageLinks`, `collectionTeasers`, `postTeasers` and `productExcerpts`.

`bun run check` checks request shapes and counts offline. On the matching benchmark catalog, run `bun scripts/check-catalog.ts small` or `bun scripts/check-catalog.ts graingold` with that store's API key in the server environment. The script resolves the store once and checks one GET per measured view. Only post teasers require credentials after the store lookup. The small fixture also checks that the shelf and collection page agree on products and ordering. The script prints JSON, gzip and Brotli sizes. Review fixture drift before changing limits.

Run `bun scripts/check-catalog.ts graingold --release` once the target platform serves all compact views. It checks three home shelves, related cards, menu links, legal links, post teasers and product excerpts.

## Tech Stack

- **Next.js 16** — App Router, React Server Components, React Compiler
- **Bun** — Fast JavaScript runtime and package manager
- **Commerce Kit SDK** — Headless commerce API integration
- **Tailwind CSS v4** — Utility-first styling
- **Shadcn UI** — 50+ accessible components built on Radix UI
- **TypeScript** — Strict type-safe development
- **Biome** — Lightning-fast linter and formatter

Performance and accessibility defaults — prerendered chrome on every route, optimizer-served icons,
WCAG-AA colour tokens, tappable controls — are spelled out in [AGENTS.md](AGENTS.md#performance--accessibility-baseline)
and checked by `bun run build` and `bun test`.

## Prerequisites

- [Node.js 24+](https://nodejs.org/)
- [Bun 1.5.0](https://bun.sh/)
- YNS API key from [https://yns.store/manage/settings/api](https://yns.store/manage/settings/api)

### Environment Variables

Copy `.env.example` to `.env.local` and set:

- `YNS_API_KEY` — Your API token from the admin panel

## Publishing & Store API from the CLI

Two small scripts in `scripts/` talk to the YNS platform using only the store's `YNS_API_KEY` (read from `.env.local` / `.env`):

```bash
bun run publish:store            # Trigger a production publish (same as the admin "Publish" button) and wait for the build
bun run publish:store --no-wait  # Fire and forget

bun run api GET  /products?limit=5                      # Call any Store API endpoint
bun run api POST /products '{"name":"Tee","price":29.99}'
```

`scripts/publish.sh` deploys the tenant repo's **remote `main`** — push your commits first. `scripts/api.sh` is a thin wrapper around `curl` that handles auth, base-URL resolution, and pretty JSON output for every `/api/v1/*` endpoint (see the [API documentation](https://yns.store/manage/settings/api)).

## Updating a store to the template

A YNS store is a copy of this repo with no shared history, so it never picks up template changes on
its own. Stores update through the **Upgrade** button in Design: Elliot's `upgrade-storefront` skill
(in the YNS platform repo, `agent/skills/upgrade-storefront`) brings in each template change file by
file, keeps the store's look, and records the template commit it reached in `.yns/template.json`.
The same script runs on a store checkout:

```bash
UPGRADE=<platform>/agent/skills/upgrade-storefront/scripts/upgrade.ts
bun $UPGRADE --store <store dir>           # plan: what would change
bun $UPGRADE --store <store dir> --apply   # apply everything safe; conflicts are left for you
bun $UPGRADE --store <store dir> --record  # after a full refresh: write .yns/template.json
```

Don't merge or rebase a store onto the template. Its `main` is published, and Design's version
history restores published versions by their commit.

The two platform-managed files (`proxy.ts`, `instrumentation-client.ts`) are the
exception: every publish restores them from the store's own `main`, so a change to them goes out to
every store with the [`store-propagate`](.agents/skills/store-propagate/SKILL.md) skill.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for coding conventions and PR checklist.

## Next Steps

Refer to the [API documentation](https://yns.store/manage/settings/api) for details on fetching products, managing carts, and building on top of YNS.

## Themes

Your Next Store ships with **149 ready-made themes** across different store categories. Each theme includes a fully redesigned homepage, hero, color palette, and section layout — all built on the same core codebase.

Themes live on branches named `theme-001` … `theme-149`. Switch themes with a single command:

```bash
git checkout theme-016
```

### Browsing themes

Each theme branch is a single commit on top of `main` whose message describes the theme's vibe. List them all (id + description) with:

```bash
git for-each-ref --sort=refname --format='%(refname:short)  %(subject)' 'refs/remotes/origin/theme-*'
```

> All theme branches use a zero-padded three-digit id (`theme-001` … `theme-149`). Themes modify only visual components and static assets — your products, cart, and checkout remain unchanged.

## Star History

<a href="https://star-history.com/#yournextstore/yournextstore&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=yournextstore/yournextstore&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=yournextstore/yournextstore&type=Date" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=yournextstore/yournextstore&type=Date" width="600" />
  </picture>
</a>
