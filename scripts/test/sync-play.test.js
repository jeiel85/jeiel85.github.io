const test = require('node:test');
const assert = require('node:assert/strict');

const { applyStoreData, lockPackage, withRetry } = require('../sync-play');

const PKG = 'com.me.game';
const store = (overrides = {}) => ({
  title: 'Game', summary: 'Play it', icon: { url: 'https://x/i', sha: 'aa' }, screenshots: ['https://x/1'], tracks: ['alpha'], ...overrides,
});
const config = (overrides = {}) => ({
  projects: [
    { name: 'Game — by hand', package: PKG, platform: 'android', status: 'closed_testing', description: 'By hand', iconUrl: 'icons/g.png', screenshots: ['https://x/1'], ...overrides },
    { name: 'Site', platform: 'web', status: 'production' },
  ],
});
const seen = () => ({ [PKG]: { title: 'Game', summary: 'Play it', icon: 'aa' } });

test('hand-edited name and description stay while the store texts are unchanged', () => {
  for (const state of [{}, seen()]) {
    const cfg = config();
    const result = applyStoreData(cfg, state, PKG, store());
    assert.deepEqual(result.changes, []);
    assert.equal(result.iconChanged, false);
    assert.deepEqual(cfg, config());
    assert.deepEqual(state, seen());
  }
});

test('changed store texts, screenshots and icon are taken over', () => {
  const cfg = config();
  const result = applyStoreData(cfg, seen(), PKG, store({ title: 'New', summary: 'Newer', icon: { url: 'u', sha: 'bb' }, screenshots: ['https://x/2'] }));
  const [p] = cfg.projects;
  assert.deepEqual([p.name, p.description, p.screenshots, result.iconChanged], ['New', 'Newer', ['https://x/2'], true]);
  assert.equal(result.changes.length, 4);
});

test('released apps only take a new name; build.js reads the rest from the store page', () => {
  const cfg = config({ status: 'production' });
  const result = applyStoreData(cfg, seen(), PKG, store({ title: 'New', summary: 'Newer', screenshots: ['https://x/2'], icon: { url: 'u', sha: 'bb' } }));
  assert.equal(result.changes.length, 1);
  assert.equal(result.iconChanged, false);
  assert.equal(cfg.projects[0].description, 'By hand');
});

test('a new testing app is added after the other testing apps, with its public repository', () => {
  const cfg = config();
  const result = applyStoreData(cfg, {}, 'com.me.next', store({ title: 'Next' }), 'https://github.com/me/next');
  assert.equal(result.isNew && result.iconChanged, true);
  assert.deepEqual(cfg.projects[1], {
    name: 'Next', package: 'com.me.next', platform: 'android', status: 'closed_testing', githubUrl: 'https://github.com/me/next',
    iconUrl: 'icons/com.me.next.png', description: 'Play it', screenshots: ['https://x/1'],
  });
});

test('apps without a track open to testers are not added or promoted', () => {
  const cfg = config({ status: 'github_only' });
  assert.equal(applyStoreData(cfg, {}, 'com.me.next', store({ tracks: ['internal'] })).project, null);
  applyStoreData(cfg, {}, PKG, store({ tracks: [] }));
  assert.equal(cfg.projects.length, 2);
  assert.equal(cfg.projects[0].status, 'github_only');
  applyStoreData(cfg, {}, PKG, store());
  assert.equal(cfg.projects[0].status, 'closed_testing');
});

test('withRetry waits out busy answers, returns other answers at once and gives up in the end', async () => {
  const run = async (statuses, delays) => {
    let calls = 0;
    const res = await withRetry(async () => ({ status: statuses[calls++] }), delays);
    return [res.status, calls];
  };
  assert.deepEqual(await run([503, 429, 200], [0, 0, 0]), [200, 3]);
  assert.deepEqual(await run([404], [0]), [404, 1]);
  assert.deepEqual(await run([503, 503], [0]), [503, 2]);
});

test('lockPackage adds and renames entries and leaves the rest of build.js alone', () => {
  const source = 'a;\nconst LOCKED_ANDROID_PACKAGES = {\n  "com.me.a": "A"\n};\nb;\n';
  assert.equal(lockPackage(source, 'com.me.a', 'A'), source);
  assert.equal(lockPackage(source, 'com.me.b', 'B — "b"'), 'a;\nconst LOCKED_ANDROID_PACKAGES = {\n  "com.me.a": "A",\n  "com.me.b": "B — \\"b\\""\n};\nb;\n');
});
