// Brings apps.json and icons/ in line with Google Play, including closed
// testing apps that have no public store page.
//
// Runs on the developer's PC only: it needs the Play service account key, which
// stays outside this repository and must never be added to GitHub. Read-only on
// the Play side (each temporary edit is deleted, never committed).
//
//   node sync-play.js           update the files, leave them uncommitted
//   node sync-play.js --check   only list what would change
//   node sync-play.js --push    update, commit and push (CI then deploys)

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APPS_JSON = path.join(ROOT, 'apps.json');
const BUILD_JS = path.join(__dirname, 'build.js');
const STATE_JSON = path.join(__dirname, 'play-sync.json');
const GITHUB_CACHE = path.join(__dirname, 'github-cache.json');
const KEY_FILE = process.env.PLAY_SERVICE_ACCOUNT_FILE
  || path.join(os.homedir(), '.play', 'play-service-account.json');
// The play-publish skill records every app on the Play account here, with the
// local repository folder it is built from. New apps are found through it.
const REGISTRY = path.join(os.homedir(), '.claude', 'skills', 'play-publish', 'store-icons.json');

const API = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications';
const TOKEN_URI = 'https://oauth2.googleapis.com/token';
const SYNCED_PATHS = ['apps.json', 'icons', 'scripts/build.js', 'scripts/play-sync.json'];

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf-8'));
const writeJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf-8');
const git = (...args) => execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf-8' }).trim();

// Play answers bursts of requests with 429 or 503 for a while; wait and retry.
async function withRetry(request, delaysMs = [2000, 5000, 12000]) {
  for (const delay of delaysMs) {
    const res = await request();
    if (res.status !== 429 && res.status < 500) return res;
    await new Promise(resolve => setTimeout(resolve, delay));
  }
  return request();
}

// ─── Play API ────────────────────────────────────────
async function getToken() {
  if (!fs.existsSync(KEY_FILE)) throw new Error(`Play service account key not found: ${KEY_FILE}`);
  const key = readJson(KEY_FILE);
  const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: key.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: TOKEN_URI, iat: now, exp: now + 3600,
  })}`;
  const assertion = `${unsigned}.${crypto.sign('RSA-SHA256', Buffer.from(unsigned), key.private_key).toString('base64url')}`;
  const res = await fetch(TOKEN_URI, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!res.ok) throw new Error(`Play sign-in failed (HTTP ${res.status})`);
  return (await res.json()).access_token;
}

// Returns null when the account has no such app (404) or no access to it (403).
async function readPlayApp(pkg, token) {
  const call = async (method, url, body) => {
    const res = await withRetry(() => fetch(`${API}/${pkg}/edits${url}`, {
      method, body, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30000),
    }));
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
    const text = await res.text();
    return text ? JSON.parse(text) : {};
  };
  let edit;
  try {
    edit = (await call('POST', '', '{}')).id;
  } catch (err) {
    if (err.status === 404 || err.status === 403) return null;
    throw err;
  }
  try {
    const { tracks = [] } = await call('GET', `/${edit}/tracks`);
    const { listings = [] } = await call('GET', `/${edit}/listings`);
    const listing = listings.find(l => l.language === 'ko-KR') || listings[0];
    if (!listing) return null;
    const images = async (language, type) => (await call('GET', `/${edit}/listings/${language}/${type}`)).images || [];
    let icon;
    // The icon is often set for the default language only.
    for (const l of [listing, ...listings.filter(other => other !== listing)]) {
      [icon] = await images(l.language, 'icon');
      if (icon) break;
    }
    return {
      title: listing.title,
      summary: listing.shortDescription || '',
      icon: icon ? { url: icon.url, sha: icon.sha256 } : null,
      screenshots: (await images(listing.language, 'phoneScreenshots')).map(i => i.url),
      tracks: tracks.filter(t => (t.releases || []).some(r => r.status !== 'draft' && (r.versionCodes || []).length)).map(t => t.track),
    };
  } finally {
    await call('DELETE', `/${edit}`).catch(() => {});
  }
}

// ─── Merge ───────────────────────────────────────────
// Applies one app's store data to apps.json (in memory) and returns the changes.
// `seen` holds the store texts of the last sync: a name or description edited by
// hand stays until the text on Play itself changes.
function applyStoreData(config, state, pkg, store, repoUrl) {
  const changes = [];
  const seen = state[pkg];
  let project = config.projects.find(p => p.package === pkg);
  const isNew = !project;
  if (isNew) {
    // Apps only on the internal track cannot be joined by visitors.
    if (!store.tracks.some(t => t !== 'internal')) return { changes, project: null, iconChanged: false, isNew: false };
    project = { name: store.title, package: pkg, platform: 'android', status: 'closed_testing' };
    if (repoUrl) project.githubUrl = repoUrl;
    project.iconUrl = `icons/${pkg}.png`;
    const last = config.projects.reduce((at, p, i) => (p.status === 'closed_testing' ? i : at), config.projects.length - 1);
    config.projects.splice(last + 1, 0, project);
    changes.push('new app');
  } else if (project.status === 'github_only' && store.tracks.some(t => t !== 'internal')) {
    project.status = 'closed_testing';
    changes.push('status → closed_testing');
  }

  if (seen && seen.title !== store.title && project.name !== store.title) {
    changes.push(`name: ${project.name} → ${store.title}`);
    project.name = store.title;
  }
  // build.js reads the rest from the public store page once an app is released.
  let iconChanged = false;
  if (project.status === 'closed_testing') {
    if ((isNew || !project.description || (seen && seen.summary !== store.summary)) && project.description !== store.summary) {
      project.description = store.summary;
      if (!isNew) changes.push('description');
    }
    if (store.screenshots.length && JSON.stringify(project.screenshots) !== JSON.stringify(store.screenshots)) {
      project.screenshots = store.screenshots;
      if (!isNew) changes.push('screenshots');
    }
    iconChanged = Boolean(store.icon && project.iconUrl && (isNew || (seen && seen.icon !== store.icon.sha)));
    if (iconChanged && !isNew) changes.push('icon');
  }
  state[pkg] = { title: store.title, summary: store.summary, icon: store.icon ? store.icon.sha : null };
  return { changes, project, iconChanged, isNew };
}

// Registers a package in LOCKED_ANDROID_PACKAGES, or renames its entry.
function lockPackage(source, pkg, name) {
  const m = /const LOCKED_ANDROID_PACKAGES = (\{[\s\S]*?\n?\});/.exec(source);
  if (!m) throw new Error('LOCKED_ANDROID_PACKAGES not found in build.js');
  const locked = JSON.parse(m[1]);
  if (locked[pkg] === name) return source;
  locked[pkg] = name;
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const block = JSON.stringify(locked, null, 2).replace(/\n/g, eol);
  return source.slice(0, m.index) + `const LOCKED_ANDROID_PACKAGES = ${block};` + source.slice(m.index + m[0].length);
}

// Only repositories in the public snapshot are linked, so that a private
// repository's name never ends up in this public one.
function publicRepoUrl(source, publicRepos) {
  if (!source) return '';
  const folder = path.join(ROOT, '..', source.split('/')[0]);
  let remote;
  try {
    remote = execFileSync('git', ['-C', folder, 'remote', 'get-url', 'origin'], { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
  const name = remote.trim().replace(/\.git$/, '').split(/[/:]/).pop().toLowerCase();
  const repo = publicRepos.find(r => r.name.toLowerCase() === name);
  return repo ? repo.url : '';
}

async function downloadIcon(url) {
  const res = await fetch(`${url.split('=')[0]}=s512`, { signal: AbortSignal.timeout(30000) });
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!res.ok || !/^image\//.test(res.headers.get('content-type') || '')) throw new Error(`icon download failed (HTTP ${res.status})`);
  return bytes;
}

// ─── Main ────────────────────────────────────────────
async function main(args) {
  const unknown = args.filter(a => !['--check', '--push'].includes(a));
  if (unknown.length || args.length > 1) throw new Error(`Usage: node sync-play.js [--check | --push]`);
  const check = args[0] === '--check';
  const push = args[0] === '--push';

  if (push) {
    if (git('branch', '--show-current') !== 'main') throw new Error('--push works on the main branch only.');
    if (git('status', '--porcelain', '--untracked-files=no')) throw new Error('There are uncommitted changes. Commit or remove them before --push.');
    git('pull', '--ff-only', '--quiet');
  }

  const config = readJson(APPS_JSON);
  const state = fs.existsSync(STATE_JSON) ? readJson(STATE_JSON) : {};
  const registry = fs.existsSync(REGISTRY) ? readJson(REGISTRY) : {};
  if (!Object.keys(registry).length) console.warn(`⚠ ${REGISTRY} not found: new apps cannot be discovered.`);
  const publicRepos = fs.existsSync(GITHUB_CACHE) ? readJson(GITHUB_CACHE).repos || [] : [];
  const packages = [...new Set([...config.projects.map(p => p.package).filter(Boolean), ...Object.keys(registry)])];

  console.log(`Reading ${packages.length} app(s) from Google Play...`);
  const token = await getToken();
  const results = new Map();
  const queue = [...packages];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let pkg; (pkg = queue.shift());) {
      results.set(pkg, await readPlayApp(pkg, token).catch(error => ({ error })));
    }
  }));

  let failed = 0;
  let changed = 0;
  let source = fs.readFileSync(BUILD_JS, 'utf-8');
  const icons = [];
  for (const pkg of packages) {
    const store = results.get(pkg);
    const known = config.projects.find(p => p.package === pkg);
    if (known && known.hidden) continue;
    if (!store) {
      if (!known || known.status !== 'github_only') console.warn(`⚠ ${pkg}: not readable on Play (no app, or the service account has no access)`);
      continue;
    }
    if (store.error) {
      failed++;
      console.warn(`✗ ${pkg}: ${store.error.message} (left as is)`);
      continue;
    }
    const repoUrl = known ? '' : publicRepoUrl((registry[pkg] || {}).source, publicRepos);
    const previous = state[pkg];
    const { changes, project, iconChanged, isNew } = applyStoreData(config, state, pkg, store, repoUrl);
    if (!project) continue;
    if (iconChanged) {
      try {
        icons.push([project.iconUrl, check ? null : await downloadIcon(store.icon.url)]);
      } catch (err) {
        // Keep the old fingerprint so that the next run tries again.
        failed++;
        state[pkg].icon = previous ? previous.icon : null;
        console.warn(`✗ ${pkg}: ${err.message}`);
      }
    }
    source = lockPackage(source, pkg, project.name);
    if (!changes.length) continue;
    changed++;
    console.log(`• ${project.name} (${pkg}): ${changes.join(', ')}`);
    if (isNew && !repoUrl) console.log('    no public repository found; set githubUrl in apps.json if there is one');
  }

  console.log(changed ? `${changed} app(s) ${check ? 'would change' : 'updated'}.` : 'Everything already matches Google Play.');
  if (!check) {
    for (const [file, bytes] of icons) fs.writeFileSync(path.join(ROOT, file), bytes);
    writeJson(APPS_JSON, config);
    writeJson(STATE_JSON, Object.fromEntries(Object.entries(state).sort(([a], [b]) => (a < b ? -1 : 1))));
    fs.writeFileSync(BUILD_JS, source, 'utf-8');
  }
  if (push) {
    git('add', '--', ...SYNCED_PATHS);
    if (git('diff', '--cached', '--name-only')) {
      git('commit', '--quiet', '-m', 'chore: sync apps with Google Play');
      git('push', '--quiet', 'origin', 'main');
      console.log('Pushed. GitHub Actions builds and deploys the site in a few minutes.');
    }
  }
  if (failed) process.exitCode = 1;
}

if (require.main === module) {
  main(process.argv.slice(2)).catch(err => {
    console.error(`❌ ${err.message}`);
    process.exit(1);
  });
}

module.exports = { applyStoreData, lockPackage, withRetry };
