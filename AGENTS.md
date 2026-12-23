# AGENTS.md

Guidance for AI coding agents working in this repository. This is the only instructions file: Claude Code reads it directly as long as there is no `CLAUDE.md` or `CLAUDE.local.md` here or in a folder above, so don't add one.

## Commands

```bash
# Development
hugo server                                               # local dev at http://localhost:1313
hugo --gc --minify                                        # production build
hugo --gc --minify --destination /tmp/blog-preview        # preview build without polluting repo

# Tests (requires hugo server running first)
npx playwright test                                       # run all E2E tests
npx playwright test tests/e2e/animation-stagger.spec.js  # run a single spec
npx playwright test --headed                              # run with browser visible
```

Do not use `hugo --contentDir` — shortcode changes silently won't take effect.  
macOS `grep` doesn't support `-P`; use `egrep` instead.

## Tech Stack

- **Hugo** (v0.160.0 extended) + **PaperMod** theme (git submodule at `themes/PaperMod`)
- Bilingual: English at `/`, Chinese at `/zh/` — configured in `hugo.toml` via `[languages.en]` and `[languages.zh]`
- Deployment: GitHub Pages via `.github/workflows/gh-pages.yml` → `https://neilmin.com/`
- E2E tests: Playwright (`tests/e2e/`), targeting `localhost:1313`
- No build system for CSS/JS — Hugo pipelines assets directly via `resources.Get | resources.Minify | fingerprint`

## Directory Structure

```
hugo.toml                          # all site config: menus, bilingual, GA4, PaperMod params
content/posts/                     # blog posts as leaf bundles: foo/index.md (EN), foo/index.zh.md (ZH), foo/cover.jpg (optional)
content/projects/_index.md         # projects section index (content is empty; data comes from data/)
content/reviews/_index.md          # reviews section index (title + intro only; data comes from data/)
content/reviews/_content.gotmpl    # generates one page per written review from data/reviews.yml
content/resume.md / resume.zh.md   # About page
content/search.md / search.zh.md   # Search page (layout: search)
content/archives.md / archives.zh.md
data/projects.yml                  # single source of truth for all projects
data/reviews.yml                   # single source of truth for film/book reviews and the "in progress" list
data/tech_icons.yml                # slug → emoji map for tech stack tags
assets/css/extended/custom.css     # ALL custom CSS — the only CSS file to touch
assets/images/reviews/             # review covers, <id>.en.jpg + <id>.zh.jpg (or one shared <id>.jpg), processed to WebP by Hugo
assets/js/                         # custom JS files (loaded via Hugo asset pipeline)
i18n/en.yaml / zh.yaml             # custom i18n strings (archive links, everything on the reviews page)
layouts/                           # Hugo template overrides (never touch themes/PaperMod/)
layouts/_default/                  # baseof, list, single, archives, search, rss, index.json
layouts/partials/                  # header, comments, extend_head, extend_footer
layouts/projects/list.html         # custom projects section template
layouts/reviews/                   # list.html = ticket wall, single.html = one review
layouts/shortcodes/                # about_* shortcodes + site-card shortcode
static/                            # copied as-is: favicon, images, CNAME
scripts/                           # standalone helper scripts (not Hugo scripts); review.py adds films and books
tests/e2e/                         # Playwright specs
tests/fixtures/reviews/            # made-up reviews for reviews.spec.js; Playwright serves them itself on port 1414
```

## Architecture: How the Pages Work

### Homepage (`list.html` with profileMode)
When `profileMode.enabled = true` and `.IsHome`, `list.html` renders the profile block, then a hardcoded "Recent Posts" section (last 3 posts from `mainSections`). The regular post list loop is skipped. Recent post entries carry `post-entry--awaiting` and the homepage loads `post-entries-animation.js`, but the hidden state is scoped to `.posts-grid`, so they show immediately.

### Blog list (`/posts/`, `list.html`)
Wraps `.post-entry` articles in `.posts-grid`. Every `post-entry` in the posts section gets `post-entry--awaiting` (opacity 0). `post-entries-animation.js` reveals them via IntersectionObserver with stagger. In the list loop, `post-entry--awaiting` is added only when `.Section == "posts"`. Keep its hidden state scoped to `.posts-grid`: the script that reveals entries loads only on `/posts/` and the homepage, so an unscoped rule would leave entries on other pages invisible.

### Projects page (`layouts/projects/list.html`)
Data-driven: reads `data/projects.yml` sorted by `weight`. Builds tag filter pills from all unique `tech_stack` values. Each card gets `project-card--awaiting`; `projects-showcase-filters.js` handles both entrance animation and tag filtering (via `?tag=slug` URL param). Tag icons come from `data/tech_icons.yml` keyed by urlized tag slug.

### Reviews (`/reviews/`, `layouts/reviews/`)
Single source: `data/reviews.yml`. Entries with both `score` and `review_zh` are written reviews; `status: done` without a review is an unpunched "待评 / Unrated" ticket that does not open, in its own smaller grid below the wall ("看完还没写的", 4 per row, 2 on phones); all others are listed under "To watch and read" (想看想读的) at the bottom.

- **Pages:** `content/reviews/_content.gotmpl` (a Hugo content adapter) turns every written review into a page in both languages (`/reviews/<id>/`, `/zh/reviews/<id>/`). That is what puts reviews into search, `/reviews/index.xml`, the sitemap, and gives each its own share image (`partials/review_share.html`, 1200×630). Never raise an error inside the adapter: `hugo server` crashes on the next change. Data mistakes and missing covers are reported by the layouts instead. Reviews are not in `mainSections`, so they stay out of the homepage, the archive and the main RSS feed.
- **Ticket:** `partials/review_ticket.html` draws one ticket for both the wall (`list.html`, closed) and the review's own page (`single.html`, always open). Film = ticket stub that tears along the perforation, book = library card that slides out of the cover. On the stub, Chinese titles run down in one column and size themselves to the room left (`.review__spine` is a size container; `--ticket` is registered with `@property` so it keeps meaning the wall's width inside it); only a title too long even at the smallest size takes a second column, split at its punctuation or evenly. English titles are set across the stub. Dates read across in both languages: `2026.10.22` in Chinese, `2026` over `OCT 22` in English.
- **Wall:** `reviews-wall.js` keeps **one ticket open at a time** and animates every layout change (FLIP). Each ticket is a link to its page; a plain click opens it in place and puts that page's address in the address bar. The title on the opened paper links to the page itself. The open ticket is moved to the start of its row with CSS `order`, never by moving DOM nodes (that would drop keyboard focus).
- **Width:** title and wall stay in the same 720px column as every other page. Ticket measurements all derive from `--ticket`.
- **TMDB:** posters come from the TMDB API (`TMDB_TOKEN` in the git-ignored `.env`). Its terms require the notice and logo in `partials/review_credit.html`, at the bottom of the wall and of every review page: keep them.
- **Ratings:** each IMDb / Douban link on an opened review carries that site's rating. IMDb's come from its non-commercial dataset (`python3 scripts/review.py ratings`); its terms require the "Information courtesy of IMDb" line, which `review_credit.html` shows wherever an IMDb rating is: keep it. Douban's are read off the entry's own page, opened in the browser (`/subject/<number>/`; no sign-in needed). `curl` and scripts only get a browser check there, so don't add Douban to `review.py`.
- **Covers:** `partials/review_cover_file.html` looks for `<id>.<lang>.jpg`, then the shared `<id>.jpg`, then the other language. Stub colours come from that cover via `partials/review_colors.html`, which only picks colours that keep text at 4.5:1 or better.

### Post detail (`single.html`)
TOC sidebar is shown only when `ShowToc = true` AND the post has ≥ 2 headings (`ge (len (findRE "<h[1-6].*?>" .Content)) 2`). `toc-scrollspy.js` is loaded only when TOC is rendered. Footer auto-injects a "Related Project" backlink by scanning `hugo.Data.projects` for any project whose `secondary_btn_url` matches the current page's permalink.

### Search (`layouts/_default/search.html`)
Depends on `home = ["HTML", "RSS", "JSON"]` in `hugo.toml`. `fastsearch.js` fetches `../index.json` (Fuse.js), searches on every `input` event (not keyup, which Chinese input methods may not send), and shows a `.search-no-results` item when nothing matches.

### Language auto-redirect (`site-preferences.js`)
Runs synchronously on every page load (loaded in `extend_head.html`). On the root path only, checks localStorage for `preferred-language`; if absent, picks from `navigator.languages`. Redirects to the preferred language's root if it differs from the current language. Language switcher clicks update localStorage via `data-language-switch` attribute.

### First-visit language nudge (`lang-nudge.js`)
Loads deferred on every EN and ZH page. Checks `localStorage['lang-nudge-seen']`; if absent, adds `lang-btn--nudge` class to `.lang-switch a` (CSS pulse ring) and inserts a `.lang-nudge-tooltip` div. Writes the key immediately on display so the nudge never re-fires. Auto-dismisses after 4 s; clicking the button dismisses immediately. Tooltip text comes from `window.LangNudgeConfig.tooltipText`, injected by `extend_head.html` via Hugo's `cond`: EN pages get `站点也有中文版`, ZH pages get `This site is also in English`.

## Layout Overrides Reference

| File | What it does |
|------|-------------|
| `layouts/_default/baseof.html` | Removes cached footer rendering so per-page footer logic varies correctly |
| `layouts/_default/list.html` | Homepage (profileMode + recent posts) + blog card grid + posts entrance animation |
| `layouts/_default/single.html` | Post: conditional TOC sidebar, project backlink, archive link, Giscus comments |
| `layouts/_default/archives.html` | Timeline archive page with breadcrumbs |
| `layouts/partials/extend_head.html` | Loads `site-preferences.js` (sync), `blob-layout-geometry.js` (deferred, home/search only), `lang-nudge.js` (deferred, EN+ZH pages) |
| `layouts/partials/extend_footer.html` | Blob HTML + WAAPI entrance + rAF mouse loop (home/search only); Vercount counter (posts only) |
| `layouts/partials/header.html` | Language switcher links to current page's translation (not the other language homepage) |
| `layouts/partials/index_profile.html` | Homepage profile block override: inserts the motto line (`.profile-motto`) under the subtitle |
| `layouts/partials/comments.html` | Giscus with `data-lang` set by `.Lang` |
| `layouts/reviews/list.html` | Reviews, top to bottom: wall of written reviews, smaller grid of finished-but-unwritten tickets, "in progress" list (all from `hugo.Data.reviews`), TMDB credit, Giscus comments |
| `layouts/reviews/single.html` | One review on its own page, same ticket already open, then TMDB credit and that review's own Giscus thread |
| `layouts/projects/list.html` | Projects: reads `hugo.Data.projects`, tag filter pills, two-column cards |

## Custom JS Reference

| File | When loaded | What it does |
|------|-------------|-------------|
| `site-preferences.js` | Every page (sync) | Language detect → redirect + localStorage binding |
| `blob-layout-geometry.js` | Home + search (deferred) | Pure math: computes blob positions from anchor rect |
| `post-entries-animation.js` | Posts list + homepage (deferred) | `post-entry--awaiting` → `post-entry--revealed` with stagger |
| `projects-showcase-filters.js` | Projects page (deferred) | Entrance stagger + tag filter via URL `?tag=` param |
| `reviews-wall.js` | Reviews page (deferred) | Opens/closes tickets in place, address bar shows the open review's page, film/book filter |
| `reviews-score-motion.js` | Reviews page + each review's page (deferred) | Score rolls in like an odometer and its holes punch in one by one, once per card; skipped with reduced motion |
| `giscus-comments.js` | Wherever `comments.html` renders: posts, reviews page, each review's page (deferred) | Loads Giscus and keeps its theme in step with the site's light/dark toggle |
| `about-entrance-animation.js` | About page (inline via shortcode) | `.about-section--awaiting` → `--revealed` with stagger |
| `toc-scrollspy.js` | Single post w/ TOC (deferred) | Adds `is-active` to the TOC link whose heading is nearest top |
| `fastsearch.js` | Search page | Fuse.js search over `index.json`; keyboard nav (↑↓→ Esc) |
| `lang-nudge.js` | EN + ZH pages (deferred) | First-visit nudge: pulses `.lang-switch a`, shows tooltip from `window.LangNudgeConfig.tooltipText`, writes `lang-nudge-seen` to localStorage immediately so it never re-triggers |

## Shortcodes

All live in `layouts/shortcodes/`. Most are for `content/resume.md` and `content/resume.zh.md`; `site-card` and `inline-svg` are for posts:

| Shortcode | Purpose |
|-----------|---------|
| `about_avatar` | Profile photo |
| `about_intro` | Intro paragraph block with `.about-page__intro` styling |
| `about_tags` | Renders skill pills; splits on `,` (EN) **and** `、` (ZH) — both separators must always work |
| `about_card` | Experience/education card with title, meta, eyebrow, body |
| `about_socials` | Social icon row |
| `motto` | Renders the personal motto line (`.about-motto`); used on both About pages. Footer motto comes from `hugo.toml` `[params.footer.text]`, not this shortcode |
| `about_entrance_js` | Injects `about-entrance-animation.js` inline |
| `site-card` | Clickable image+description card used in the "favorite personal websites" post |
| `inline-svg` | Writes an SVG from the post's own folder into the page (`src="img/x.svg"`); used in the "squeeze GitHub Actions dry" post |

## Data Schema: `data/projects.yml`

Each project entry supports:

```yaml
name: string              # EN name (also used as slug via anchorize)
name_zh: string           # ZH name (optional)
description: string       # EN description
description_zh: string    # ZH description (optional)
image: /images/...        # cover image path
tech_stack: [list]        # tags shown as pills; must match keys in tech_icons.yml (urlized)
weight: int               # sort order (ascending)
primary_btn_text/_zh:     # primary CTA label
primary_btn_url:          # if not "://", treated as internal (ZH version gets /zh prefix auto-added)
secondary_btn_text/_zh:   # secondary CTA label (also used for post backlink matching)
secondary_btn_url:        # internal path; single.html matches this against current page permalink
github_url:               # optional GitHub link
```

## Data Schema: `data/reviews.yml`

```yaml
id: string                # slug; also the page address (/reviews/<id>/) and the cover file name
kind: film | book
title / title_zh: string
by / by_zh: string        # director or author
year: int
status: next | done       # only while unwritten: next = to watch/read (also halfway), done = finished, review to come
douban: int               # optional, the number after /subject/ in the Douban address
douban_rating: number     # optional, read off the Douban page in the browser; shown as "豆瓣 9.3"
imdb: string              # optional, films only, "tt..."
imdb_rating: number       # written by `scripts/review.py ratings` from IMDb's daily dataset; shown as "IMDb 8.1"
date: "YYYY-MM-DD"        # the rest is added once the review is written
score: number             # 1-10, whole or .5 (7.5 punches 7 holes and half of the 8th); shown with one decimal (6.0), a full 10 as 10
review_zh: |              # Markdown, blank line between paragraphs
review: |                 # English version, translated from review_zh for every review; without it the EN page shows review_zh
color: "#rrggbb"          # optional stub colour, otherwise taken from the poster
```

## CSS Architecture

`assets/css/extended/custom.css` is the **only** CSS file. Never create new CSS files.

Design tokens (CSS variables) are defined in `:root` (light) and `:root[data-theme="dark"]` (dark):
- `--theme`, `--entry`, `--primary`, `--secondary`, `--tertiary`, `--content` — backgrounds and text
- `--accent` — terracotta (`rgb(180, 80, 32)` light) / warm orange (`rgb(212, 128, 74)` dark)
- `--border`, `--radius` — borders and rounding
- `--blob-opacity`, `--blob-blur` — tunable blob parameters

Dark mode selector used in the file: `html[data-theme="dark"]` and `:root[data-theme="dark"]` — both are valid and both are used in different places.

Page-scoped styles use body class selectors: `body.about-page`, `body.home`, `body.favorite-websites-page`.

Entrance animation state classes:
- `.post-entry--awaiting` / `.post-entry--revealed`
- `.project-card--awaiting` / `.project-card--revealed` / `.project-card--filtered`
- `.about-section--awaiting` / `.about-section--revealed`

The posts `--awaiting`/`--revealed` selectors are prefixed with `.posts-grid` so their 0.5s transition beats the base card rule (they'd otherwise be overridden and the fade would never play); project-card rules don't need this because base `.project-card` has equal specificity and loses on source order.

## Blob Background Animation

Only renders on homepage and search page (`extend_footer.html` guards with `if or .IsHome (eq .Layout "search")`).

**Architecture:** `.blob-shell` (outer, moved by WAAPI entrance + rAF mouse loop) → `.blob` (inner, CSS `slowDriftBloom*` keyframe animation always running).

**Rules that must not be broken:**
1. CSS drift animation starts from page load — never suppress with `animation: none` on `.blob`
2. WAAPI entrance runs only on `.blob-shell`, never `.blob`: `transform` (translate from viewport center + scale from 0.12 to 1) plus a quick `opacity` fade-in at the very start
3. After entrance `anim.finished`, cancel WAAPI, clear transform and set `opacity` to 1 (the CSS default on `.blob-shell` is 0) — CSS drift takes over seamlessly
4. Mouse rAF loop writes `translate3d` to `.blob-shell.style.transform` after entrance is done (`entranceDone[i]` flag)
5. `blob-layout-geometry.js` (`BlobLayoutGeometry.resolveBlobLayout`) computes positions from the `.profile_inner` rect on the homepage, with fallback to viewport center; the search page always uses the viewport center
6. If drift freezes or jumps, check for anything suppressing `.blob`'s CSS animation

## Bilingual Rules

Every change must stay in sync across EN and ZH:

- English pages: `/posts/foo/`, `/resume/`, `/projects/`
- Chinese pages: `/zh/posts/foo/`, `/zh/resume/`, `/zh/projects/`
- Internal links in ZH pages must have `/zh/` prefix
- `hugo.toml` menus are defined separately for `languages.en` and `languages.zh`
- `i18n/` keys must be added to **both** `en.yaml` and `zh.yaml`
- Shortcode content used in resume pages must handle both `,` and `、` separators (see `about_tags.html`)
- CSS and JS selectors must not assume a single language

## Design Preferences

The owner's taste for this site. Follow it when adding or changing anything visible.

- Minimal, but not boring: clean, with some character
- No walls of text: pages need room to breathe
- Animation is welcome, but not slow or elaborate, and never overly bouncy. Anything dizzying, flashing or rapidly switching is out
- Keep: breadcrumbs, previous/next links under posts, long Chinese dates in posts (`2026年12月15日`), the plain `X min` / `X 分钟` reading time, Recent Posts on the homepage
- Don't bring back: Tags in the navbar, the author's name on posts (one-person blog)

This is a personal blog, not a team project: no need to be overly cautious, but mind SEO and maintainability. Both languages are real content, not machine output; AI may help translate, as long as it reads naturally. Forks are fine.

## Adding New Content

**New post:**
1. `content/posts/foo/index.md` (EN) — posts are leaf bundles, one folder per post
2. `content/posts/foo/index.zh.md` (ZH)
3. Keep frontmatter aligned: `title`, `date`, `tags`, `draft`
4. Set `draft: false` before pushing

**Post cover image (optional):**
1. Canonical cover: **1680×720 (21:9), JPG, ~≤300KB** — Hugo generates 360–1500px responsive variants from it. Easiest path: `python3 scripts/make-cover.py <any-image> <slug>` (center-crops to 21:9 and installs it as `cover.jpg`); AI prompt templates live in `scripts/cover-prompts.md`
2. Add to frontmatter (both languages share the same image):
   ```toml
   [cover]
   image = 'cover.jpg'
   relative = true   # required — og:image / JSON-LD resolve the URL relative to the post
   alt = '...'       # per-language alt text
   ```
3. Covers appear on the `/posts/` card grid (CSS crops to 21:9) and the single post page automatically; the homepage Recent Posts section intentionally shows no covers
4. Abstract placeholder covers can be regenerated with `python3 scripts/generate-cover-placeholders.py`

**AI cover generation (local ComfyUI on localhost:8188):**
When writing a new post, generate its cover this way (ComfyUI must be running):
1. `python3 scripts/comfyui-generate-cover.py <slug>` → PNG in `/tmp/` (RealVisXL SDXL; the per-post subject + color palette comes from `SCENES` in the script — add an entry for new posts, with its own distinct palette so covers don't read as one series)
2. `python3 scripts/make-cover.py /tmp/comfy-cover-<slug>-sdxl.png <slug>` → crops to 21:9 and installs
3. Update the post's `alt` (EN + ZH) to describe the actual image
4. **Always view each generated image before installing** — quality-gate it
Hard-won lessons: use RealVisXL (default), not flux-schnell (its fp8 build crashes on Mac MPS, and the gguf output is bland); never ask for strict size- or gradient-ordered sequences — SDXL can't do them; keep any text out of the image (it renders as gibberish); demand concrete subjects, never pure gradients/backgrounds.

**New project:**
1. Add entry to `data/projects.yml` with all required fields
2. Add cover image to `static/images/projects/`
3. Add any new tech stack tags to `data/tech_icons.yml`
4. If it links to a post via `secondary_btn_url`, the backlink appears automatically in that post's footer

**New review (or an "in progress" entry):**
Follow `.claude/skills/add-review/SKILL.md` (`/add-review`). In short:
1. `python3 scripts/review.py find "<title>"`, then `film` or `book` adds the entry to `data/reviews.yml` and downloads a cover per language (`<id>.en.jpg`, `<id>.zh.jpg`; one shared file only when no second version exists). Look at every cover
2. `status: next | done` until it is written. Then replace `status` with `date`, `score` and `review_zh`: it moves to the wall and gets its own page by itself
3. Never invent scores or reviews: they are the author's own words. Never scrape TMDB's web pages: they refuse automated access. For a Douban rating, open the entry's page in the browser

**New i18n string:**
1. Add key to `i18n/en.yaml`
2. Add same key to `i18n/zh.yaml`
3. Use `{{ i18n "keyName" }}` in templates

**New or changed UI text**, where it lives:
- `hugo.toml`: menus and homepage profile text (separate for EN and ZH)
- `i18n/en.yaml` + `i18n/zh.yaml`: reusable strings
- `layouts/partials/`: structural or conditional UI

## Site Features

- **Analytics:** GA4, ID in `hugo.toml` (`googleAnalytics`)
- **Reading time:** theme strings, `X min` in English and `X 分钟` in Chinese
- **Page views:** Vercount (`vercount.one/js`), posts only. The element IDs start with `busuanzi_` for compatibility: keep them
- **Comments:** Giscus, `en` on English pages and `zh-CN` on Chinese ones

## Navigation & Pages

- **Navbar:** Blog | Projects | Reviews | About | Search
- Archive page exists at `/archives/` (linked from blog list header and post footer) — not in navbar
- `/tags/` index page has been deleted — do not recreate it. Individual tag pages (`/tags/hugo/`) are kept for SEO

## Known Gotchas

- After CSS changes, confirm the content hash changed in `public/` output to verify the pipeline re-processed the file
- The theme partial `themes/PaperMod/layouts/partials/templates/opengraph.html` uses the deprecated `.Language.LanguageCode`, emitting one WARN per build — safe to ignore unless you override that partial (don't edit the theme directly). Our own layouts use the current `.Language.Direction`, `.Language.Locale`, and `hugo.Data` — keep them that way.
- `tags/_index.md` and `zh/tags/_index.md` are intentionally deleted — do not recreate them

## Git

- Never commit `public/`
- Don't commit a change made in only one language

## Deployment

Push to `main` → GitHub Actions builds with Hugo 0.160.0 extended → deploys to GitHub Pages at `https://neilmin.com/`. Custom domain configured via `static/CNAME`.
