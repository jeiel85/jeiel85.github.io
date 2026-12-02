const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const { MAX_IMAGE_BYTES, checkImages, classify, probeImage } = require('../images');

test('classify: success, broken links, HTML pages, size limit and undecidable answers', () => {
  assert.equal(classify({ status: 200, contentType: 'image/png', contentLength: '1000' }).verdict, 'ok');
  assert.equal(classify({ status: 200, contentType: null, contentLength: null }).verdict, 'ok');
  assert.equal(classify({ status: 404 }).verdict, 'broken');
  assert.equal(classify({ status: 410 }).verdict, 'broken');
  assert.equal(classify({ status: 403 }).verdict, 'broken');
  assert.deepEqual(classify({ status: 200, contentType: 'text/html; charset=utf-8', contentLength: '70000' }), {
    verdict: 'broken', reason: 'not an image (text/html)',
  });
  assert.equal(classify({ status: 200, contentType: 'image/gif', contentLength: String(MAX_IMAGE_BYTES) }).verdict, 'ok');
  assert.deepEqual(classify({ status: 200, contentType: 'image/gif', contentLength: String(9 * 1024 * 1024) }), {
    verdict: 'oversized', reason: '9.0 MB', bytes: 9 * 1024 * 1024,
  });
  assert.equal(classify({ status: 500 }).verdict, 'unknown');
  assert.equal(classify({ status: 503 }).verdict, 'unknown');
  assert.equal(classify({ status: 429 }).verdict, 'unknown');
});

// A local server standing in for image hosts.
function startServer() {
  const server = http.createServer((req, res) => {
    const send = (status, headers) => { res.writeHead(status, headers); res.end(req.method === 'GET' ? 'x' : undefined); };
    switch (req.url) {
      case '/ok.png': return send(200, { 'content-type': 'image/png', 'content-length': '1' });
      case '/huge.gif': return send(200, { 'content-type': 'image/gif', 'content-length': String(8 * 1024 * 1024) });
      case '/missing.png': return send(404, { 'content-type': 'text/plain' });
      case '/html.png': return send(200, { 'content-type': 'text/html' });
      case '/moved.png': return send(302, { location: '/ok.png' });
      case '/flaky.png': return send(502, {});
      // Signed storage URLs often refuse HEAD but serve GET.
      case '/no-head.png':
        if (req.method === 'HEAD') return send(405, {});
        return send(200, { 'content-type': 'image/png', 'content-length': '1' });
      case '/slow.png': return setTimeout(() => send(200, { 'content-type': 'image/png' }), 2000);
      default: return send(404, {});
    }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

test('probeImage against a real HTTP server', async t => {
  const server = await startServer();
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;

  assert.equal((await probeImage(`${base}/ok.png`)).verdict, 'ok');
  assert.equal((await probeImage(`${base}/moved.png`)).verdict, 'ok');
  assert.equal((await probeImage(`${base}/no-head.png`)).verdict, 'ok');
  assert.equal((await probeImage(`${base}/missing.png`)).verdict, 'broken');
  assert.equal((await probeImage(`${base}/html.png`)).verdict, 'broken');
  assert.equal((await probeImage(`${base}/huge.gif`)).verdict, 'oversized');
  assert.equal((await probeImage(`${base}/flaky.png`)).verdict, 'unknown');
  assert.deepEqual(await probeImage(`${base}/slow.png`, { timeoutMs: 200 }), { verdict: 'unknown', reason: 'timeout' });
});

test('probeImage keeps the image when the host is unreachable', async () => {
  const server = await startServer();
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  const result = await probeImage(`http://127.0.0.1:${port}/ok.png`, { timeoutMs: 2000 });
  assert.equal(result.verdict, 'unknown');
});

test('checkImages removes broken and oversized images, probes each URL once, keeps the input intact', async () => {
  const shared = 'https://img.example/shared.png';
  const items = [
    { id: 'a', images: [{ url: shared }, { url: 'https://img.example/gone.png' }, { url: 'https://img.example/big.gif' }] },
    { id: 'b', images: [{ url: shared }, { url: 'https://img.example/flaky.png' }] },
    { id: 'c', images: [] },
  ];
  const before = structuredClone(items);
  const calls = [];
  const verdicts = {
    [shared]: { verdict: 'ok' },
    'https://img.example/gone.png': { verdict: 'broken', reason: 'HTTP 404' },
    'https://img.example/big.gif': { verdict: 'oversized', reason: '8.9 MB' },
    'https://img.example/flaky.png': { verdict: 'unknown', reason: 'timeout' },
  };
  const probe = async url => { calls.push(url); return verdicts[url]; };

  const { items: out, report } = await checkImages(items, { probe, concurrency: 2 });

  assert.deepEqual(calls.sort(), Object.keys(verdicts).sort());
  assert.deepEqual(out[0].images.map(i => i.url), [shared]);
  assert.deepEqual(out[1].images.map(i => i.url), [shared, 'https://img.example/flaky.png']);
  assert.equal(out[1], items[1], 'unchanged items are passed through as-is');
  assert.deepEqual(items, before);
  assert.deepEqual(report, {
    checked: 4,
    ok: 1,
    unknown: 1,
    broken: [{ id: 'a', url: 'https://img.example/gone.png', reason: 'HTTP 404' }],
    oversized: [{ id: 'a', url: 'https://img.example/big.gif', reason: '8.9 MB' }],
  });
});

test('checkImages with no images makes no requests', async () => {
  const probe = async () => { throw new Error('should not be called'); };
  const { report } = await checkImages([{ id: 'a', images: [] }, { id: 'b' }], { probe });
  assert.equal(report.checked, 0);
});
