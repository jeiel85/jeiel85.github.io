const test = require('node:test');
const assert = require('node:assert/strict');

const { buildModel } = require('../build');
const { renderPage, renderSkyline, serializeModel, pageHref } = require('../render');
const { LOCALES } = require('../i18n');

test.beforeEach(t => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
});

const DEVELOPER = { name: 'EL Studio', accountId: '123', githubUsername: 'me', description: 'Developer', tagline: 'tagline' };

function repo(name, overrides = {}) {
  return {
    name, description: '', url: `https://github.com/me/${name}`, homepage: '', stars: 0, forks: 0,
    createdAt: '2026-01-10T00:00:00Z', pushedAt: '2026-11-01T00:00:00Z', archived: false, sizeKb: 1, license: null,
    primaryLanguage: 'Kotlin', languages: [{ name: 'Kotlin', color: '#A97BFF', bytes: 1000 }], topics: [],
    releases: 0, latestRelease: null, commits: 10, workflows: 0, images: [], excerpt: '', ...overrides,
  };
}

const shot = n => `https://play-lh.googleusercontent.com/${n}`;
const readmeImg = n => ({ url: `https://raw.githubusercontent.com/me/app/main/${n}.png`, alt: n });

function render(projects, { cache = {}, repos = [repo('app')], calendar = null, locale = 'en', developer = DEVELOPER } = {}) {
  const model = buildModel({ developer, projects }, cache, { repos, calendar, fetchedAt: '2026-12-01T00:00:00Z' });
  return { model, html: renderPage(model, locale) };
}

function featuredSection(html) {
  const m = html.match(/<section class="section" id="featured"[\s\S]*?<\/section>/);
  return m ? m[0] : '';
}

const featuredApp = { name: 'App', package: 'com.me.app', platform: 'android', status: 'production', featured: true, githubUrl: 'https://github.com/me/app' };

test('featured: a single portrait screenshot does not replace landscape README images', () => {
  const { html } = render([featuredApp], {
    cache: { 'com.me.app': { screenshots: [shot('one')] } },
    repos: [repo('app', { images: [readmeImg('wide1'), readmeImg('wide2')] })],
  });
  const section = featuredSection(html);
  assert.match(section, /class="feature-stage"><img src="https:\/\/raw\.githubusercontent\.com\/me\/app\/main\/wide1\.png"/);
  assert.doesNotMatch(section, /feature-media--phones/);
  assert.equal((section.match(/class="thumb/g) || []).length, 2);
});

test('featured: a single portrait screenshot is shown as a phone when it is the only image', () => {
  const { html } = render([featuredApp], { cache: { 'com.me.app': { screenshots: [shot('one')] } } });
  const section = featuredSection(html);
  assert.match(section, /feature-media--phones/);
  assert.equal((section.match(/<img src="https:\/\/play-lh/g) || []).length, 1);
});

test('featured: two or more store screenshots render as a phone strip capped at six', () => {
  const screenshots = Array.from({ length: 8 }, (_, i) => shot(`s${i}`));
  const { html } = render([featuredApp], {
    cache: { 'com.me.app': { screenshots } },
    repos: [repo('app', { images: [readmeImg('wide1')] })],
  });
  const section = featuredSection(html);
  assert.match(section, /feature-media--phones/);
  assert.equal((section.match(/<img src="https:\/\/play-lh/g) || []).length, 6);
});

test('featured: no images falls back to the icon tile, and no featured projects omits the section', () => {
  const { html } = render([featuredApp]);
  assert.match(featuredSection(html), /feature-media--empty/);
  const { html: none } = render([{ ...featuredApp, featured: false }]);
  assert.equal(featuredSection(none), '');
});

test('hidden projects do not appear anywhere in the page', () => {
  const { html } = render([
    featuredApp,
    { name: 'Top Secret Thing', package: 'com.me.secret', platform: 'android', status: 'closed_testing', hidden: true, githubUrl: 'https://github.com/me/secret' },
  ], { repos: [repo('app'), repo('secret', { description: 'secret repo description' })] });
  assert.doesNotMatch(html, /Top Secret Thing|com\.me\.secret|secret repo description|github\.com\/me\/secret/);
});

test('embedded JSON cannot close its script tag', () => {
  const { model, html } = render([{ ...featuredApp, description: '</script><script>alert(1)</script>\u2028' }]);
  const json = serializeModel(model);
  assert.doesNotMatch(json, /<\/script/i);
  assert.equal(json.includes(String.fromCharCode(0x2028)), false);
  assert.equal(JSON.parse(json).projects[0].description, '</script><script>alert(1)</script>\u2028');
  // The only </script> tags are the two real closers.
  assert.equal((html.match(/<\/script>/g) || []).length, 2);
});

test('text from apps.json and READMEs is HTML-escaped in server-rendered sections', () => {
  const { html } = render([{ ...featuredApp, name: '<b>App</b>', description: 'a "quote" & <tag>' }]);
  const section = featuredSection(html);
  assert.match(section, /&lt;b&gt;App&lt;\/b&gt;/);
  assert.match(section, /a &quot;quote&quot; &amp; &lt;tag&gt;/);
});

test('skyline: empty calendar renders nothing; a calendar renders one window per day', () => {
  assert.equal(renderSkyline(null), '');
  assert.equal(renderSkyline({ days: [] }), '');
  const days = Array.from({ length: 40 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 9, 25 + i));
    return { date: d.toISOString().slice(0, 10), count: i % 3 };
  });
  // 2026-10-25 is a Sunday. A week column belongs to the month of its Sunday,
  // so the week of Nov 29 (holding Dec 1-3) is part of the November building.
  const svg = renderSkyline({ total: 40, days });
  assert.equal((svg.match(/class="win /g) || []).length, 40);
  assert.equal((svg.match(/<g class="bldg/g) || []).length, 2);
  assert.match(svg, /’26 Oct/);
  assert.match(svg, />Nov</);
  const ko = renderSkyline({ total: 40, days }, LOCALES.ko);
  assert.match(ko, /’26 10월/);
  assert.match(ko, />11월</);
});

test('footer carries the build time and a hidden staleness notice for client.js', () => {
  const { html } = render([featuredApp]);
  assert.match(html, /<p class="footer-stale" id="build-stale" role="status" hidden><\/p>/);
  assert.match(html, /Last build \d{4}-\d{2}-\d{2} \d{2}:\d{2} KST/);
  const { html: ko } = render([featuredApp], { locale: 'ko' });
  assert.match(ko, /마지막 빌드 \d{4}\.\d{2}\.\d{2} \d{2}:\d{2} KST/);
});

// ─── Languages ─────────────────────────────────────
const HANGUL = /[가-힣]/;

test('locales: every language defines the same keys', () => {
  const keys = Object.keys(LOCALES.en).sort();
  for (const [code, table] of Object.entries(LOCALES)) {
    assert.deepEqual(Object.keys(table).sort(), keys, `${code} keys differ from en`);
  }
});

test('english page: lang="en", no Korean wording outside project data, links to the Korean page', () => {
  const { html } = render([featuredApp], { cache: { 'com.me.app': { screenshots: [shot('a'), shot('b')] } } });
  assert.match(html, /<html lang="en">/);
  // Strip the embedded JSON's Korean switch label and the Korean link text; nothing else may be Korean.
  const visible = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/>한국어</g, '><');
  assert.doesNotMatch(visible, HANGUL);
  assert.match(html, /<a class="nav-lang" href="ko\/" hreflang="ko" lang="ko" data-lang-switch>한국어<\/a>/);
  assert.match(html, /<link rel="alternate" hreflang="ko" href="https:\/\/me\.github\.io\/ko\/" \/>/);
  assert.match(html, /<link rel="alternate" hreflang="x-default" href="https:\/\/me\.github\.io\/" \/>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/me\.github\.io\/" \/>/);
  assert.match(html, /alt="App screenshot"/);
});

test('korean page: lang="ko", Korean wording, assets one folder up, links back to English', () => {
  const app = { ...featuredApp, iconUrl: 'icons/com.me.app.png' };
  const { model, html } = render([app], { locale: 'ko' });
  assert.match(html, /<html lang="ko">/);
  assert.match(html, /먼저 보여드리고 싶은 것들/);
  assert.match(html, /<a class="nav-lang" href="\.\.\/" hreflang="en" lang="en" data-lang-switch>English<\/a>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/me\.github\.io\/ko\/" \/>/);
  assert.match(html, /href="\.\.\/brand\/el-studio-mark\.svg"/);
  assert.doesNotMatch(html, /src="brand\//);
  // Remote icons are left alone; site-relative ones get the prefix (also in the client JSON).
  const remote = { ...model, projects: model.projects.map(p => ({ ...p, icon: 'https://example.com/i.png' })) };
  assert.equal(JSON.parse(serializeModel(remote, LOCALES.ko)).projects[0].icon, 'https://example.com/i.png');
  const local = { ...model, projects: model.projects.map(p => ({ ...p, icon: 'icons/com.me.app.png' })) };
  assert.equal(JSON.parse(serializeModel(local, LOCALES.ko)).projects[0].icon, '../icons/com.me.app.png');
  assert.equal(JSON.parse(serializeModel(local, LOCALES.en)).projects[0].icon, 'icons/com.me.app.png');
});

test('hero tagline: English page uses taglineEn when given, Korean page keeps tagline', () => {
  const developer = { ...DEVELOPER, tagline: '한국어 소개', taglineEn: 'English intro' };
  assert.match(render([featuredApp], { developer }).html, /<p class="hero-tagline">English intro<\/p>/);
  assert.match(render([featuredApp], { developer, locale: 'ko' }).html, /<p class="hero-tagline">한국어 소개<\/p>/);
  const noEn = { ...DEVELOPER, tagline: 'only one' };
  assert.match(render([featuredApp], { developer: noEn }).html, /<p class="hero-tagline">only one<\/p>/);
});

test('pageHref: relative links between the language pages', () => {
  assert.equal(pageHref(LOCALES.en, LOCALES.ko), 'ko/');
  assert.equal(pageHref(LOCALES.ko, LOCALES.en), '../');
});

test('renderPage rejects an unknown locale', () => {
  const { model } = render([featuredApp]);
  assert.throws(() => renderPage(model, 'fr'), /Unknown locale: fr/);
});
