const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const {
  buildModel,
  categorize,
  fromLibraryApp,
  needsIconDownload,
  parsePlayStoreHTML,
  repoDisplayName,
  repoNameFromUrl,
  validateAndroidPackages,
} = require('../build');

// Keep build warnings ("not a public repository", lockdown banners) out of the test output.
test.beforeEach(t => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
});

function repo(name, overrides = {}) {
  return {
    name,
    description: '',
    url: `https://github.com/me/${name}`,
    homepage: '',
    stars: 0,
    forks: 0,
    createdAt: '2026-01-10T00:00:00Z',
    pushedAt: '2026-11-01T00:00:00Z',
    archived: false,
    sizeKb: 1,
    license: null,
    primaryLanguage: 'Kotlin',
    languages: [{ name: 'Kotlin', color: '#A97BFF', bytes: 1000 }],
    topics: [],
    releases: 0,
    latestRelease: null,
    commits: 10,
    workflows: 0,
    images: [],
    excerpt: '',
    ...overrides,
  };
}

const DEVELOPER = {
  name: 'EL Studio',
  accountId: '123',
  githubUsername: 'me',
  description: 'Developer',
  tagline: 'tagline',
};

function config(projects, extra = {}) {
  return { developer: DEVELOPER, projects, ...extra };
}

// ─── categorize ─────────────────────────────────────
test('categorize: game signals win over the declared platform', () => {
  assert.equal(categorize({ platform: 'android', description: '로그라이트 게임' }, null), 'game');
  assert.equal(categorize(null, repo('x', { topics: ['godot'] })), 'game');
  assert.equal(categorize(null, repo('x', { primaryLanguage: 'GDScript' })), 'game');
  assert.equal(categorize(null, repo('x', { description: 'A tiny roguelike' })), 'game');
});

test('categorize: platform, repo naming and topics', () => {
  assert.equal(categorize({ platform: 'android' }, null), 'android');
  assert.equal(categorize({ platform: 'desktop' }, null), 'desktop');
  assert.equal(categorize(null, repo('notes-android')), 'android');
  assert.equal(categorize(null, repo('notes', { topics: ['android-app'] })), 'android');
  assert.equal(categorize(null, repo('clock-windows')), 'desktop');
  assert.equal(categorize(null, repo('clock', { topics: ['tauri'] })), 'desktop');
  assert.equal(categorize(null, repo('fmt', { topics: ['cli'] })), 'tool');
  assert.equal(categorize(null, repo('fmt', { description: 'A CLI for notes' })), 'tool');
});

test('categorize: web needs a declared web platform or a homepage', () => {
  assert.equal(categorize({ platform: 'web' }, repo('site')), 'web');
  assert.equal(categorize(null, repo('site', { homepage: 'https://example.com' })), 'web');
  assert.equal(categorize(null, repo('scripts')), 'tool');
});

// ─── names ──────────────────────────────────────────
test('repoDisplayName title-cases words and keeps known acronyms', () => {
  assert.equal(repoDisplayName('ai-usage_android'), 'AI Usage Android');
  assert.equal(repoDisplayName('clear-pdf-local'), 'Clear PDF Local');
  assert.equal(repoDisplayName('3d-racer'), '3D Racer');
});

test('repoNameFromUrl lower-cases and strips .git, query and fragment', () => {
  assert.equal(repoNameFromUrl('https://github.com/me/Markleaf-Android.git'), 'markleaf-android');
  assert.equal(repoNameFromUrl('https://github.com/me/app#readme'), 'app');
  assert.equal(repoNameFromUrl('https://example.com/app'), null);
  assert.equal(repoNameFromUrl(undefined), null);
});

// ─── validation ─────────────────────────────────────
test('validateAndroidPackages accepts the committed apps.json', () => {
  const apps = require(path.join(__dirname, '..', '..', 'apps.json'));
  assert.doesNotThrow(() => validateAndroidPackages(apps.projects));
});

test('validateAndroidPackages rejects a renamed or removed locked package', () => {
  const apps = structuredClone(require(path.join(__dirname, '..', '..', 'apps.json')));
  const markleaf = apps.projects.find(p => p.package === 'com.markleaf.notes');
  markleaf.package = 'com.markleaf.notes2';
  assert.throws(() => validateAndroidPackages(apps.projects), /has been modified from "com\.markleaf\.notes"/);

  const removed = apps.projects.filter(p => p !== markleaf);
  assert.throws(() => validateAndroidPackages(removed), /has been removed/);
});

test('validateAndroidPackages checks format, missing package and optInUrl', () => {
  const apps = structuredClone(require(path.join(__dirname, '..', '..', 'apps.json')));
  const withExtra = extra => validateAndroidPackages([...apps.projects, extra]);
  assert.throws(() => withExtra({ name: 'No Package', platform: 'android' }), /missing a "package"/);
  assert.throws(() => withExtra({ name: 'Bad', platform: 'android', package: 'nodots' }), /invalid package name/);
  assert.throws(
    () => withExtra({ name: 'Opt', platform: 'android', package: 'com.me.opt', optInUrl: 'https://play.google.com/apps/testing/com.me.other' }),
    /optInUrl/,
  );
  assert.doesNotThrow(() => withExtra({ name: 'Web', platform: 'web' }));
});

// ─── model ──────────────────────────────────────────
test('buildModel: hidden projects and their repositories stay out of the explorer', () => {
  const cfg = config([
    { name: 'Shown', platform: 'web', status: 'production', githubUrl: 'https://github.com/me/shown' },
    { name: 'Secret', platform: 'web', status: 'production', githubUrl: 'https://github.com/me/secret', hidden: true },
  ], { hiddenRepos: ['Muted'] });
  const snapshot = { repos: [repo('shown'), repo('secret'), repo('muted'), repo('loose'), repo('app-designguide'), repo('jeiel85.github.io')] };
  const ids = buildModel(cfg, {}, snapshot).projects.map(p => p.id).sort();
  assert.deepEqual(ids, ['loose', 'shown']);
});

test('buildModel: Play screenshots come first as portrait images at phone height', () => {
  const cfg = config([
    { name: 'Notes', package: 'com.me.notes', platform: 'android', status: 'production', githubUrl: 'https://github.com/me/notes-android' },
  ]);
  const cache = {
    'com.me.notes': {
      summary: 'Store summary',
      screenshots: ['https://play-lh.googleusercontent.com/a=w526-h296-rw', 'https://play-lh.googleusercontent.com/b', 'http://insecure/c'],
      installs: '100+',
      version: '1.2.3',
      score: 4.5,
    },
  };
  const snapshot = { repos: [repo('notes-android', { images: [{ url: 'https://raw.githubusercontent.com/me/notes-android/main/a.png', alt: '' }] })] };
  const [p] = buildModel(cfg, cache, snapshot).projects;
  assert.equal(p.description, 'Store summary');
  assert.deepEqual(p.images.map(i => [i.url, Boolean(i.portrait)]), [
    ['https://play-lh.googleusercontent.com/a=h720', true],
    ['https://play-lh.googleusercontent.com/b=h720', true],
    ['https://raw.githubusercontent.com/me/notes-android/main/a.png', false],
  ]);
  assert.deepEqual(p.play, { score: 4.5, installs: '100+', version: '1.2.3', genre: null });
  assert.deepEqual(p.channels, ['play']);
  assert.equal(p.links.play, 'https://play.google.com/store/apps/details?id=com.me.notes');
  assert.equal(p.links.optIn, '');
});

test('buildModel: closed testing apps show the store screenshots listed in apps.json', () => {
  const cfg = config([
    { name: 'Game', package: 'com.me.game', platform: 'android', status: 'closed_testing', screenshots: ['https://lh3.googleusercontent.com/a'] },
  ]);
  const shots = cache => buildModel(cfg, cache, null).projects[0].images.map(i => i.url);
  assert.deepEqual(shots({}), ['https://lh3.googleusercontent.com/a=h720']);
  assert.deepEqual(shots({ 'com.me.game': { screenshots: ['https://play-lh.googleusercontent.com/live'] } }), ['https://play-lh.googleusercontent.com/live=h720']);
});

test('needsIconDownload: missing icons and changed store icons only', () => {
  const a = 'https://play-lh.googleusercontent.com/a';
  assert.equal(needsIconDownload(false, undefined, a), true);
  assert.equal(needsIconDownload(true, undefined, a), false);
  assert.equal(needsIconDownload(true, `${a}=w240-h240-rw`, a), false);
  assert.equal(needsIconDownload(true, a, 'https://play-lh.googleusercontent.com/b'), true);
});

test('buildModel: closed testing apps get an opt-in link and no Play metrics', () => {
  const cfg = config([
    { name: 'Beta', package: 'com.me.beta', platform: 'android', status: 'closed_testing' },
    { name: 'Custom', package: 'com.me.custom', platform: 'android', status: 'closed_testing', optInUrl: 'https://play.google.com/apps/testing/com.me.custom?x=1' },
  ]);
  const model = buildModel(cfg, { 'com.me.beta': { score: 5, installs: '1+' } }, { repos: [] });
  const [beta, custom] = model.projects;
  assert.equal(beta.links.optIn, 'https://play.google.com/apps/testing/com.me.beta');
  assert.equal(custom.links.optIn, 'https://play.google.com/apps/testing/com.me.custom?x=1');
  assert.equal(beta.play, null);
  assert.deepEqual(beta.channels, ['testing']);
  assert.equal(model.stats.playTesting, 2);
  assert.equal(model.stats.playLive, 0);
});

test('buildModel: a repo shared by a desktop app and its Android companion keeps distinct ids', () => {
  const cfg = config([
    { name: 'Clock', platform: 'desktop', status: 'production', githubUrl: 'https://github.com/me/clock' },
    { name: 'Clock Android', package: 'com.me.clock', platform: 'android', status: 'closed_testing', githubUrl: 'https://github.com/me/clock' },
  ]);
  const ids = buildModel(cfg, {}, { repos: [repo('clock')] }).projects.map(p => p.id);
  assert.deepEqual(ids, ['clock', 'com-me-clock']);
});

test('buildModel: homepage on github.com is not a live link; releases and CI become channels', () => {
  const cfg = config([]);
  const snapshot = {
    repos: [
      repo('tool', { homepage: 'https://github.com/me/tool', releases: 3, latestRelease: { tag: 'v1.0.0' }, workflows: 2 }),
      repo('site', { homepage: 'https://site.example' }),
      repo('plain'),
    ],
  };
  const byId = Object.fromEntries(buildModel(cfg, {}, snapshot).projects.map(p => [p.id, p]));
  assert.equal(byId.tool.links.live, '');
  assert.deepEqual(byId.tool.channels, ['release', 'ci']);
  assert.equal(byId.tool.links.releases, 'https://github.com/me/tool/releases');
  assert.deepEqual(byId.site.channels, ['live']);
  assert.deepEqual(byId.plain.channels, ['source']);
});

test('buildModel: works without a GitHub snapshot', () => {
  const cfg = config([{ name: 'Beta', package: 'com.me.beta', platform: 'android', status: 'closed_testing' }]);
  const model = buildModel(cfg, {}, null);
  assert.equal(model.projects.length, 1);
  assert.equal(model.calendar, null);
  assert.equal(model.calendarStats, null);
  assert.equal(model.stats.publicRepos, 0);
});

test('buildModel: rejects a tester group that is not a Google Group', () => {
  const cfg = config([]);
  cfg.developer = { ...DEVELOPER, testerGroup: 'me@gmail.com' };
  assert.throws(() => buildModel(cfg, {}, null), /testerGroup/);
  cfg.developer.testerGroup = 'testers@googlegroups.com';
  assert.deepEqual(buildModel(cfg, {}, null).developer.testerGroup, {
    email: 'testers@googlegroups.com',
    joinUrl: 'https://groups.google.com/g/testers',
  });
});

test('buildModel: calendar stats count streaks, allowing today to be empty', () => {
  const counts = [1, 2, 0, 3, 4, 5, 0, 2, 2, 0];
  const days = counts.map((count, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, count }));
  const model = buildModel(config([]), {}, { repos: [], calendar: { total: 19, days } });
  assert.equal(model.calendarStats.longestStreak, 3);
  assert.equal(model.calendarStats.currentStreak, 2);
  assert.equal(model.calendarStats.activeDays, 7);
  assert.equal(model.calendarStats.busiest.count, 5);
});

// ─── Play data ──────────────────────────────────────
test('fromLibraryApp keeps page fields and drops duplicate screenshots', () => {
  const data = fromLibraryApp({
    title: 'Lumina', summary: null, icon: 'https://play-lh.googleusercontent.com/i', score: 4.2, installs: '10+', version: '1.4.4',
    genre: '라이프스타일', screenshots: ['s1', 's2', 's1', 's3', 's2', 's4', 's5', 's6', 's7', 's8', 's9'],
    description: 'long text that is not needed',
  });
  assert.equal(data.summary, '');
  assert.equal(data.version, '1.4.4');
  assert.deepEqual(data.screenshots, ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8']);
  assert.equal('description' in data, false);
});

const STORE_HTML = `<!doctype html><html><head>
<meta property="og:title" content="Markleaf — 마크다운 노트앱 - Google Play 앱">
<meta name="description" property="og:description" content="조용한 노트 &amp; &quot;광고&quot; 없음 &#39;OK&#39;">
<meta property="og:image" content="https://play-lh.googleusercontent.com/ICON=s0-br30">
</head><body>
<img src="https://play-lh.googleusercontent.com/BANNER=w100" alt="">
<div class="wVqUob"><div class="ClM7O">1천+</div><div class="g1rdde">다운로드</div></div>
<div aria-label="별표 5개 만점에 4.6개를 받았습니다."></div>
<img src="https://play-lh.googleusercontent.com/S1=w526-h296-rw" srcset="x 2x" alt="스크린샷 1/2" data-screenshot-index="0" />
<img src="https://play-lh.googleusercontent.com/S2=w526-h296-rw" alt="스크린샷 2/2" data-screenshot-index="1" />
<img src="https://play-lh.googleusercontent.com/S1=w1052-h592-rw" alt="" data-screenshot-index="0" />
</body></html>`;

test('parsePlayStoreHTML reads title, summary, icon, screenshots, installs and rating', () => {
  assert.deepEqual(parsePlayStoreHTML(STORE_HTML), {
    icon: 'https://play-lh.googleusercontent.com/ICON=w240-h240-rw',
    title: 'Markleaf — 마크다운 노트앱',
    summary: '조용한 노트 & "광고" 없음 \'OK\'',
    screenshots: ['https://play-lh.googleusercontent.com/S1', 'https://play-lh.googleusercontent.com/S2'],
    installs: '1천+',
    score: 4.6,
  });
});

test('parsePlayStoreHTML falls back to the first store image and returns null for unrelated pages', () => {
  const noOgImage = STORE_HTML.replace(/<meta property="og:image"[^>]*>/, '');
  assert.equal(parsePlayStoreHTML(noOgImage).icon, 'https://play-lh.googleusercontent.com/BANNER=w240-h240-rw');
  assert.equal(parsePlayStoreHTML('<html><body>요청한 URL을 찾을 수 없습니다.</body></html>'), null);
});
