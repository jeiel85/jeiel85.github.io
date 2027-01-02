const test = require('node:test');
const assert = require('node:assert/strict');

const { extractImages, extractExcerpt } = require('../github');

const RAW = 'https://raw.githubusercontent.com/me/app/main';
const urls = md => extractImages(md, 'app', 'main', 'me').map(i => i.url);

test('extractImages resolves relative markdown and HTML images in document order', () => {
  const md = [
    '<img src="docs/first.png" alt="First">',
    '![Second](./media/second.jpg)',
    '![Third](/shots/third.webp "title")',
  ].join('\n');
  assert.deepEqual(extractImages(md, 'app', 'main', 'me'), [
    { url: `${RAW}/docs/first.png`, alt: 'First' },
    { url: `${RAW}/media/second.jpg`, alt: 'Second' },
    { url: `${RAW}/shots/third.webp`, alt: 'Third' },
  ]);
});

test('extractImages encodes paths once, even when the README already percent-encodes them', () => {
  // A raw space is only allowed inside <...> (CommonMark), so "docs/My Shot.png" bare is not an image.
  assert.deepEqual(urls('![b](<docs/Other Shot.png>) ![c](docs/Night%20Seed.png) <img src="docs/한글 화면.png">'), [
    `${RAW}/docs/Other%20Shot.png`,
    `${RAW}/docs/Night%20Seed.png`,
    `${RAW}/docs/${encodeURIComponent('한글 화면.png')}`,
  ]);
});

test('extractImages ignores a bare destination with a space, as GitHub does', () => {
  assert.deepEqual(urls('![a](docs/My Shot.png)'), []);
});

test('extractExcerpt keeps a plain blockquote as prose', () => {
  assert.equal(extractExcerpt('> A quoted introduction that is long enough to be the excerpt.'), 'A quoted introduction that is long enough to be the excerpt.');
});

test('extractImages turns github.com blob links into raw URLs', () => {
  assert.deepEqual(urls('![x](https://github.com/me/app/blob/dev/img/x.png?raw=true)'), [
    'https://raw.githubusercontent.com/me/app/dev/img/x.png',
  ]);
});

test('extractImages skips badges, SVGs, logos, data URIs and non-image links', () => {
  const md = [
    '![ci](https://img.shields.io/badge/build-passing-green.png)',
    '![wf](https://github.com/me/app/actions/workflows/ci.yml/badge.svg)',
    '![diagram](docs/arch.svg)',
    '![logo](assets/logo.png)',
    '![icon](assets/app-icon.png)',
    '![inline](data:image/png;base64,AAAA)',
    '![doc](docs/guide.pdf)',
    '![shot](docs/screen.png)',
  ].join('\n');
  assert.deepEqual(urls(md), [`${RAW}/docs/screen.png`]);
});

test('extractImages keeps GitHub attachment URLs without an extension and drops duplicates', () => {
  const att = 'https://github.com/user-attachments/assets/0b7c5f9e-1111-2222-3333-444455556666';
  assert.deepEqual(urls(`![a](${att})\n<img src="${att}">\n![b](docs/a.png)\n![c](./docs/a.png)`), [att, `${RAW}/docs/a.png`]);
});

test('extractImages stops at eight images', () => {
  const md = Array.from({ length: 12 }, (_, i) => `![s${i}](docs/s${i}.png)`).join('\n');
  assert.equal(urls(md).length, 8);
});

test('extractImages returns [] for an empty README', () => {
  assert.deepEqual(extractImages('', 'app', 'main', 'me'), []);
  assert.deepEqual(extractImages(null, 'app', 'main', 'me'), []);
});

test('extractExcerpt takes the first prose paragraph and strips markdown', () => {
  const md = [
    '# App',
    '[![ci](https://img.shields.io/x.svg)](https://example.com)',
    '',
    '> [!NOTE]',
    '> This admonition is not the excerpt.',
    '',
    'Short.',
    '',
    'A **quiet** markdown notes app for [Android](https://android.com), with `no` ads at all.',
    '',
    'Second paragraph that is long enough to qualify as an excerpt too.',
  ].join('\n');
  assert.equal(extractExcerpt(md), 'A quiet markdown notes app for Android, with no ads at all.');
});

test('extractExcerpt skips a row that only holds links', () => {
  const md = '[홈페이지](https://a.example) · [Google Play](https://b.example) · [APK 다운로드](https://c.example) · [개인정보처리방침](https://d.example)\n\n'
    + 'Write a sentence and it lands at its hour on [the day ruler](https://e.example).';
  assert.equal(extractExcerpt(md), 'Write a sentence and it lands at its hour on the day ruler.');
});

test('extractExcerpt ignores code blocks, comments and lists, and truncates long text', () => {
  const long = 'word '.repeat(100).trim();
  const md = ['<!-- hidden -->', '```', 'code block that should be ignored entirely', '```', '- list item that is long enough to count', '', long].join('\n');
  const excerpt = extractExcerpt(md);
  assert.equal(excerpt.length, 320);
  assert.ok(excerpt.endsWith('…'));
  assert.ok(excerpt.startsWith('word word'));
});

test('extractExcerpt returns empty string when no paragraph qualifies', () => {
  assert.equal(extractExcerpt('# Title\n\n![x](a.png)\n\nToo short.'), '');
  assert.equal(extractExcerpt(''), '');
});
