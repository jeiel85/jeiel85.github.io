// Image check, run at build time on every image the page will show.
//
// README images are hot-linked, so a moved file or a multi-megabyte GIF used
// to reach visitors as an empty frame or a large download. Each image gets one
// HEAD request: images that are gone (4xx, or an HTML page instead of an image)
// or larger than MAX_IMAGE_BYTES are left out of the page. When the check
// itself fails (network error, timeout, 5xx, rate limit) the image is kept, so
// an offline or flaky build never strips the gallery.

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const CONCURRENCY = 8;
const TIMEOUT_MS = 15000;

// Some hosts (signed storage URLs) answer HEAD with these; retry with GET.
const HEAD_UNSUPPORTED = new Set([403, 405, 501]);

// verdict: 'ok' | 'broken' | 'oversized' | 'unknown' (kept, could not decide)
function classify({ status, contentType, contentLength }, maxBytes = MAX_IMAGE_BYTES) {
  if (status === 429 || status >= 500) return { verdict: 'unknown', reason: `HTTP ${status}` };
  if (status >= 400) return { verdict: 'broken', reason: `HTTP ${status}` };
  if (status < 200 || status >= 300) return { verdict: 'unknown', reason: `HTTP ${status}` };
  const type = (contentType || '').toLowerCase();
  if (/^text\/html|^application\/json/.test(type)) return { verdict: 'broken', reason: `not an image (${type.split(';')[0]})` };
  const bytes = Number(contentLength);
  if (Number.isFinite(bytes) && bytes > maxBytes) {
    return { verdict: 'oversized', reason: `${(bytes / 1024 / 1024).toFixed(1)} MB`, bytes };
  }
  return { verdict: 'ok' };
}

async function request(url, method, timeoutMs) {
  const res = await fetch(url, {
    method,
    redirect: 'follow',
    headers: { 'User-Agent': 'el-studio-portfolio-builder' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  // Only the headers matter; do not download the body of a GET.
  if (res.body) await res.body.cancel().catch(() => {});
  return {
    status: res.status,
    contentType: res.headers.get('content-type'),
    contentLength: res.headers.get('content-length'),
  };
}

async function probeImage(url, { timeoutMs = TIMEOUT_MS, maxBytes = MAX_IMAGE_BYTES } = {}) {
  try {
    let res = await request(url, 'HEAD', timeoutMs);
    if (HEAD_UNSUPPORTED.has(res.status)) res = await request(url, 'GET', timeoutMs);
    return classify(res, maxBytes);
  } catch (err) {
    return { verdict: 'unknown', reason: err.name === 'TimeoutError' ? 'timeout' : err.message };
  }
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

// Takes items with an id and images (the model's projects). Returns
// { items, report }: items with failing images removed (input is not mutated)
// and a report listing what was removed and why.
async function checkImages(items, options = {}) {
  const { concurrency = CONCURRENCY, probe = url => probeImage(url, options) } = options;
  const urls = [...new Set(items.flatMap(item => (item.images || []).map(img => img.url)))];
  const verdicts = new Map();
  const results = await mapLimit(urls, concurrency, probe);
  urls.forEach((url, i) => verdicts.set(url, results[i]));

  const report = { checked: urls.length, ok: 0, unknown: 0, broken: [], oversized: [] };
  for (const v of verdicts.values()) {
    if (v.verdict === 'ok') report.ok++;
    if (v.verdict === 'unknown') report.unknown++;
  }

  const filtered = items.map(item => {
    const images = (item.images || []).filter(img => {
      const v = verdicts.get(img.url);
      if (v.verdict === 'broken' || v.verdict === 'oversized') {
        report[v.verdict].push({ id: item.id, url: img.url, reason: v.reason });
        return false;
      }
      return true;
    });
    return images.length === (item.images || []).length ? item : { ...item, images };
  });
  return { items: filtered, report };
}

module.exports = { MAX_IMAGE_BYTES, checkImages, classify, probeImage };
