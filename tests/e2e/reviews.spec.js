// @ts-check
// Reviews: one ticket open at a time on the wall, a page of its own for every review.
// The last block checks the real site on localhost:1313.
const { test, expect } = require('@playwright/test');

const PAGES = [
  { lang: 'en', url: '/reviews/', nav: 'Reviews' },
  { lang: 'zh', url: '/zh/reviews/', nav: '书影' },
];

const open = '[data-review][data-open="true"]';

// Made-up reviews from tests/fixtures/reviews, so the real list can change freely.
test.use({ baseURL: 'http://localhost:1414' });

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => localStorage.setItem('lang-nudge-seen', '1'));
});

for (const { lang, url, nav } of PAGES) {
  test.describe(`Reviews page (${lang})`, () => {
    test('is in the menu and starts with every ticket closed', async ({ page }) => {
      await page.goto(url);
      await expect(page.locator('#menu .active')).toHaveText(nav);
      expect(await page.locator('[data-review]').count()).toBeGreaterThan(0);
      await expect(page.locator(open)).toHaveCount(0);
      await expect(page.locator('[data-review-paper]').first()).toBeHidden();
    });

    test('opening one ticket closes the other', async ({ page }) => {
      await page.goto(url);
      const first = page.locator('[data-review]').nth(0);
      const second = page.locator('[data-review]').nth(1);

      await first.locator('[data-review-toggle]').click();
      await expect(first.locator('[data-review-paper]')).toBeVisible();
      await expect(first.locator('[data-review-toggle]')).toHaveAttribute('aria-expanded', 'true');

      await second.locator('[data-review-toggle]').click();
      await expect(page.locator(open)).toHaveCount(1);
      await expect(second.locator('[data-review-paper]')).toBeVisible();
      await expect(first.locator('[data-review-paper]')).toBeHidden();

      await second.locator('[data-review-shut]').click();
      await expect(page.locator(open)).toHaveCount(0);
      await expect(second.locator('[data-review-toggle]')).toBeFocused();
    });

    test('an open ticket puts the address of its own page in the address bar', async ({ page }) => {
      await page.goto(url);
      const last = page.locator('[data-review]').filter({ has: page.locator('[data-review-toggle]') }).last();
      const id = await last.getAttribute('id');
      const toggle = last.locator('[data-review-toggle]');
      await toggle.click();
      await expect(page).toHaveURL(new RegExp(`${url}${id}/$`));
      await toggle.click();
      await expect(page).toHaveURL(new RegExp(`${url}$`));

      await toggle.click();
      const text = await last.locator('.review__text').innerText();
      await page.reload();
      await expect(page.locator('[data-review]')).toHaveCount(1);
      await expect(page.locator('main h1')).toBeVisible();
      expect(await page.locator('.review__text').innerText()).toBe(text);

      await page.locator('.review__shut').click();
      await expect(page).toHaveURL(new RegExp(`${url}#${id}$`));
      await expect(page.locator(`[id="${id}"]`)).toBeInViewport();
    });

    test('the title of an open ticket leads to its own page, Back returns to the wall', async ({ page }) => {
      await page.goto(url);
      const ticket = page.locator('[data-review]').nth(4);
      const id = await ticket.getAttribute('id');
      await ticket.locator('[data-review-toggle]').click();
      // Same ink as the paper's text, not the site's link colour (unreadable in dark mode)
      const ink = (selector) => ticket.locator(selector).evaluate((el) => getComputedStyle(el).color);
      expect(await ink('[data-review-page]')).toBe(await ink('[data-review-paper]'));
      await ticket.locator('[data-review-page]').click();
      await expect(page).toHaveURL(new RegExp(`${url}${id}/$`));
      await expect(page.locator('[data-review]')).toHaveCount(1);
      await expect(page.locator('main h1')).toBeVisible();
      await expect(page.locator('[data-review-page]')).toHaveCount(0);

      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`${url}#${id}$`));
      expect(await page.locator('[data-review]').count()).toBeGreaterThan(1);
      await expect(page.locator(`[id="${id}"]`)).toBeInViewport();
    });

    test('shared links preview the review, not the wall', async ({ page, request }) => {
      await page.goto(url);
      const href = await page.locator('[data-review-toggle]').first().getAttribute('href');
      const name = await page.locator('.review__spine-title').first().innerText();
      await page.goto(href);
      const meta = (property) => page.locator(`meta[property="${property}"]`).first().getAttribute('content');
      // Share tags are only written for production builds.
      if (await page.locator('meta[property="og:image"]').count()) {
        expect(await meta('og:title')).toContain(name);
        const image = await request.get(new URL(await meta('og:image')).pathname);
        expect(image.ok()).toBeTruthy();
      }
      await expect(page).toHaveTitle(new RegExp(name));
    });
  });
}

test('the clicked ticket keeps its height on screen while the row above collapses', async ({ page }) => {
  await page.goto('/reviews/');
  await page.locator('[data-review-toggle]').first().click();
  await page.waitForTimeout(700);

  const target = page.locator('[data-review]').nth(5);
  await target.scrollIntoViewIfNeeded();
  const top = () => target.evaluate((el) => el.getBoundingClientRect().top);
  const before = await top();
  await target.locator('[data-review-toggle]').click();
  await page.waitForTimeout(700);
  expect(Math.abs((await top()) - before)).toBeLessThan(6);
});

test('an open ticket never leaves a gap in the wall', async ({ page }) => {
  await page.goto('/reviews/');
  await page.locator('[data-review-toggle]').nth(1).click();
  await page.waitForTimeout(700);
  // The neighbours it pushed aside fill the next row from the left.
  const lefts = await page.evaluate(() => [0, 2, 3].map((i) =>
    Math.round(document.querySelectorAll('[data-review]')[i].getBoundingClientRect().left)));
  expect(new Set(lefts).size).toBe(3);
});

test('filters apply to the wall only', async ({ page }) => {
  await page.goto('/reviews/');
  await page.locator('[data-review-toggle]').first().click();
  const kind = await page.locator(open).getAttribute('data-kind');
  const other = kind === 'film' ? 'book' : 'film';

  await page.locator(`[data-review-filter="${other}"]`).click();
  await expect(page.locator(`[data-review-filter="${other}"]`)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator(`[data-review][data-kind="${kind}"]:visible`)).toHaveCount(0);
  await expect(page.locator('.next-ticket').first()).toBeVisible();
  await expect(page.locator(open)).toHaveCount(0);
  await expect(page).toHaveURL(/\/reviews\/$/);

  await page.locator('[data-review-filter="all"]').click();
  await expect(page.locator(`[data-review][data-kind="${kind}"]:visible`).first()).toBeVisible();
});

test('keyboard: Enter opens, Escape closes', async ({ page }) => {
  await page.goto('/reviews/');
  const toggle = page.locator('[data-review-toggle]').nth(2);
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(open)).toHaveCount(1);
  await expect(toggle).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator(open)).toHaveCount(0);
  await expect(toggle).toBeFocused();
});

test('title and wall share the column of the other pages', async ({ page }) => {
  const edges = (selector) => page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top) };
  });
  for (const width of [1440, 900, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/projects/');
    const title = await edges('main h1');
    const column = await edges('.projects-grid');
    await page.goto('/reviews/');
    expect(await edges('main h1')).toEqual(title);
    const wall = await edges('[data-review-grid]');
    expect([wall.left, wall.right]).toEqual([column.left, column.right]);
  }
});

test('each language shows its own cover, falling back to the shared one', async ({ page }) => {
  const covers = async (url) => {
    await page.goto(url);
    return page.locator('[data-review]').evaluateAll((els) => Object.fromEntries(
      els.map((el) => [el.id, el.querySelector('img').getAttribute('src').split('_hu')[0]])));
  };
  const en = await covers('/reviews/');
  const zh = await covers('/zh/reviews/');
  for (const id of Object.keys(en)) {
    const shared = !en[id].endsWith('.en');
    if (shared) expect(zh[id]).toBe(en[id]);
    else expect(zh[id]).toMatch(/\.zh$/);
  }
});

test('open reviews link to Douban and, for films, IMDb', async ({ page }) => {
  await page.goto('/reviews/');
  const film = page.locator('[data-review][data-kind="film"]').first();
  await film.locator('[data-review-toggle]').click();
  await expect(film.locator('a[href^="https://www.imdb.com/title/tt"]')).toBeVisible();
  await expect(film.locator('a[href^="https://movie.douban.com/subject/"]')).toBeVisible();
  const book = page.locator('[data-review][data-kind="book"]').first();
  await expect(book.locator('a[href*="imdb.com"]')).toHaveCount(0);
  await expect(book.locator('a[href^="https://book.douban.com/subject/"]')).toHaveCount(1);
});

test('each link carries its site\'s rating, when there is one', async ({ page }) => {
  await page.goto('/reviews/');
  const rated = page.locator('[id="lighthouse"]');
  await rated.locator('[data-review-toggle]').click();
  await expect(rated.locator('a[href="https://www.imdb.com/title/tt0000001/"]')).toHaveText(/^IMDb\s*8\.0$/);
  await expect(rated.locator('a[href="https://movie.douban.com/subject/1000001/"]')).toHaveText(/^Douban\s*7\.6$/);
  await expect(rated.locator('a[href*="imdb.com"]')).toHaveAttribute('aria-label', /^IMDb 8\.0/);
  await expect(page.locator('.reviews__credit')).toContainText('Information courtesy of IMDb');

  // no rating: just the site's name, and no IMDb credit on that review's page
  await page.goto('/reviews/harbour/');
  await expect(page.locator('.review__links a').first()).toHaveText(/^IMDb$/);
  await expect(page.locator('.reviews__credit')).not.toContainText('IMDb');
});

test('phones: no sideways scrolling, open or closed', async ({ page }) => {
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/zh/reviews/');
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBe(0);
    await page.locator('[data-review-toggle]').first().click();
    await page.waitForTimeout(600);
    expect(await overflow()).toBe(0);
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('a ticket leads to its own page', async ({ page }) => {
    await page.goto('/zh/reviews/');
    await expect(page.locator('[data-review-filters]')).toBeHidden();
    // force: Playwright cannot wait for the entrance to settle when scripts are off
    await page.locator('[data-review-toggle]').first().click({ force: true });
    await expect(page).toHaveURL(/\/zh\/reviews\/[a-z0-9-]+\/$/);
    await expect(page.locator('[data-review-paper]')).toBeVisible();
  });
});

test('search finds reviews by title, other-language title and director', async ({ page }) => {
  for (const { search, wall } of [
    { search: '/search/', wall: '/reviews/' },
    { search: '/zh/search/', wall: '/zh/reviews/' },
  ]) {
    await page.goto(wall);
    const film = page.locator('[data-review][data-kind="film"]').first();
    const href = await film.locator('[data-review-toggle]').getAttribute('href');
    const [title, meta] = await film.evaluate((el) => [
      el.querySelector('.review__title').textContent, el.querySelector('.review__meta').innerHTML]);
    const [other, byline] = meta.split('<br>');
    const by = byline.replace(/[,，]\s*\d{4}$/, '');

    await page.goto(search);
    await page.waitForLoadState('networkidle');
    for (const query of [title, other, by]) {
      await page.locator('#searchInput').fill('');
      await page.locator('#searchInput').pressSequentially(query);
      await expect(page.locator(`#searchResults a[href$="${href}"]`)).toHaveCount(1);
    }
  }
});

test('reviews stay out of the blog list, the archive and the blog feed', async ({ page, request }) => {
  for (const url of ['/', '/posts/', '/archives/']) {
    await page.goto(url);
    await expect(page.locator('main a[href*="/reviews/"]')).toHaveCount(0);
  }
  expect(await (await request.get('/index.xml')).text()).not.toContain('/reviews/');
  expect(await (await request.get('/zh/reviews/index.xml')).text()).toContain('/zh/reviews/');
});

test('finished but not reviewed: below the reviews, smaller, nothing to open', async ({ page }) => {
  await page.goto('/zh/reviews/');
  const ticket = page.locator('[id="unpunched"]');
  await expect(ticket).toContainText('待评');
  await expect(page.locator('[data-review-grid] [id="unpunched"]')).toHaveCount(0);
  const below = await page.evaluate(() => document.querySelector('.reviews-pending').getBoundingClientRect().top -
    document.querySelector('[data-review-grid]').getBoundingClientRect().bottom);
  expect(below).toBeGreaterThan(0);
  const columns = () => page.locator('.reviews-grid--pending').evaluate((el) =>
    getComputedStyle(el).gridTemplateColumns.split(' ').length);
  expect(await columns()).toBe(4);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await columns()).toBe(2);
  await page.setViewportSize({ width: 1280, height: 900 });
  const order = await page.locator('.reviews > section').evaluateAll((sections) => sections.map((el) => el.className));
  expect(order).toEqual(['reviews-done', 'reviews-pending', 'reviews-next']);
  await expect(ticket.locator('.is-punched')).toHaveCount(0);
  await expect(ticket.locator('a, button')).toHaveCount(0);
  await ticket.click();
  await expect(page.locator(open)).toHaveCount(0);
  await expect(page).toHaveURL(/\/zh\/reviews\/$/);
  expect((await page.request.get('/zh/reviews/unpunched/')).status()).toBe(404);
  await expect(page.locator('.next-ticket')).toHaveCount(2);
});

test('half points: the score shows .5 and half a hole is punched', async ({ page }) => {
  await page.goto('/zh/reviews/');
  const ticket = page.locator('[data-review]').filter({ hasText: '4.5' });
  await expect(ticket).toHaveCount(1);
  await expect(ticket.locator('.review-holes .is-punched')).toHaveCount(5);
  await expect(ticket.locator('.review-holes .is-half')).toHaveCount(1);
  await expect(ticket.locator('.review-holes')).toHaveAttribute('aria-label', /4\.5/);
});

test('scores show one decimal, a full 10 stays 10, and labels keep the plain number', async ({ page }) => {
  for (const { lang, url } of PAGES) {
    await page.goto(url);
    const unit = lang === 'zh' ? '分' : '/10';
    const shown = (id) => page.locator(`#${id}`).locator('.review__num, .review__stamp');
    await expect(shown('harbour')).toHaveText('7.0'); // film
    await expect(shown('granite')).toHaveText('4.5');
    await expect(shown('velvet')).toHaveText(`6.0${unit}`); // book
    await expect(shown('orchard')).toHaveText(`10${unit}`);
    await expect(page.locator('#harbour .review-holes')).toHaveAttribute('aria-label', /(^|\D)7(?![.\d])/);
  }
});

test('the score reel stops exactly on the digits that stay, at any size', async ({ page }) => {
  await page.goto('/zh/reviews/');
  const ticket = page.locator('[data-review]').filter({ has: page.locator('.is-half') });
  await ticket.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(ticket.locator('.review-reel')).toHaveCount(2);

  // Hold everything at the moment the last reel stops, before the digits take over
  await ticket.evaluate((el) => {
    const running = el.getAnimations({ subtree: true }).filter((a) => a.effect.target !== el);
    const stops = running.filter((a) => a.effect.target.matches('.review-reel__strip'))
      .map((a) => a.effect.getComputedTiming().delay + a.effect.getComputedTiming().duration);
    running.forEach((a) => { a.pause(); a.currentTime = Math.max(...stops); });
    window.heldAnimations = running;
  });

  const furthestOff = await ticket.locator('.review__score').evaluate((score) => {
    const box = (text) => {
      const range = document.createRange();
      range.selectNodeContents(text);
      const { x, y, width, height } = range.getBoundingClientRect();
      return [x, y, width, height];
    };
    let worst = 0;
    for (let size = 30; size < 75; size += 0.7) {
      score.style.fontSize = `${size}px`;
      score.querySelectorAll('.review-reel__cell.is-rolling').forEach((cell) => {
        const digit = box(cell.firstChild);
        const row = box(cell.querySelector('.review-reel__strip').lastElementChild.firstChild);
        digit.forEach((value, i) => { worst = Math.max(worst, Math.abs(value - row[i])); });
      });
    }
    score.style.fontSize = '';
    return worst;
  });
  // Not quite 0: the reel is turned by 0.02deg, see UNSNAP in reviews-score-motion.js
  expect(furthestOff).toBeLessThan(0.05);

  // Then the reels go and nothing moves
  const parts = () => ticket.locator('.review__num, .review-reel__cell, .review__score small').evaluateAll((els) =>
    els.map((el) => { const { x, y, width, height } = el.getBoundingClientRect(); return [x, y, width, height]; }));
  const lastFrame = await parts();
  await page.evaluate(() => window.heldAnimations.forEach((a) => a.finish()));
  await expect(ticket.locator('.review-reel')).toHaveCount(0);
  await expect(ticket.locator('.is-punching')).toHaveCount(0);
  await expect(ticket.locator('.review__num')).toHaveText('4.5');
  expect(await parts()).toEqual(lastFrame);
});

test('TMDB is credited on the wall and on every review page', async ({ page }) => {
  const notice = 'This product uses the TMDB API but is not endorsed or certified by TMDB.';
  for (const url of ['/reviews/', '/zh/reviews/']) {
    await page.goto(url);
    await expect(page.locator('.reviews__tmdb')).toContainText(notice);
    await expect.poll(() => page.locator('.reviews__tmdb img').evaluate((el) => el.naturalWidth)).toBeGreaterThan(0);
    const href = await page.locator('[data-review-page]').first().getAttribute('href');
    await page.goto(href);
    await expect(page.locator('.reviews__tmdb')).toContainText(notice);
  }
});

test('comments share threads across languages, follow site theme, and link from open tickets', async ({ page }) => {
  for (const { lang, url } of PAGES) {
    await page.goto(url);
    const mount = page.locator('#comments [data-giscus-mount]');
    await expect(mount).toHaveAttribute('data-mapping', 'specific');
    await expect(mount).toHaveAttribute('data-term', 'reviews');
    await expect(mount).toHaveAttribute('data-strict', '1');
    await expect(mount).toHaveAttribute('data-lang', lang === 'zh' ? 'zh-CN' : 'en');
    const script = mount.locator('script[src="https://giscus.app/client.js"]');
    await expect(script).toHaveAttribute('data-theme', 'transparent_dark');

    const ticket = page.locator('[data-review][data-kind="film"]').first();
    const id = await ticket.getAttribute('id');
    await ticket.locator('[data-review-toggle]').click();
    const commentLink = ticket.locator('[data-review-comments-link]');
    await expect(commentLink).toHaveAttribute('href', `${url}${id}/#comments`);
    await commentLink.click();
    await expect(page).toHaveURL(new RegExp(`${url}${id}/#comments$`));

    const itemMount = page.locator('#comments [data-giscus-mount]');
    await expect(itemMount).toHaveAttribute('data-mapping', 'specific');
    await expect(itemMount).toHaveAttribute('data-term', `review-${id}`);
    await expect(itemMount).toHaveAttribute('data-strict', '1');

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${url}#${id}$`));
  }

  await page.evaluate(() => localStorage.setItem('pref-theme', 'light'));
  await page.goto('/zh/reviews/');
  await expect(page.locator('#comments [data-giscus-mount] script[src="https://giscus.app/client.js"]'))
    .toHaveAttribute('data-theme', 'light');
});

test.describe('the real list', () => {
  test.use({ baseURL: 'http://localhost:1313' });
  for (const { lang, url } of PAGES) {
    test(`renders with every cover (${lang})`, async ({ page }) => {
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(url);
      const images = page.locator('.reviews img');
      expect(await images.count()).toBeGreaterThan(0);
      for (const image of await images.all()) {
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate((el) => el.naturalWidth)).toBeGreaterThan(0);
      }
      expect(errors).toEqual([]);
    });
  }
});
