// Page renderer: turns the build model into a single static index.html.
// Server-renders everything that reads well without JavaScript (hero skyline,
// featured work, operations, stack); the project explorer is rendered by
// client.js from the embedded JSON model.

const fs = require('fs');
const path = require('path');

const { LOCALES, DEFAULT_LOCALE, fmt } = require('./i18n');

const CSS = fs.readFileSync(path.join(__dirname, 'styles.css'), 'utf-8');
const CLIENT_JS = fs.readFileSync(path.join(__dirname, 'client.js'), 'utf-8');

const CATEGORIES = ['android', 'web', 'desktop', 'game', 'tool'];
const CHANNELS = ['play', 'testing', 'release', 'live', 'ci', 'source'];
const catLabel = (t, c) => t[`cat_${c}`];
const channelLabel = (t, c) => t[`ch_${c}`];

function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const num = (t, n) => Number(n || 0).toLocaleString(t.numberLocale);
const dateDot = (t, iso) => (iso ? iso.slice(0, 10).replace(/-/g, t.dateSep) : '');

function kstTimestamp(t, iso) {
  const d = new Date(Date.parse(iso) + 9 * 3600 * 1000);
  return `${d.toISOString().slice(0, 16).replace('T', ' ').replace(/-/g, t.dateSep)} KST`;
}

// Site-relative assets (icons/, brand/) need a prefix on pages in a subfolder.
const asset = (t, url) => (url && !/^[a-z][a-z0-9+.-]*:|^\//i.test(url) ? t.assetBase + url : url);
const imageAlt = (t, p, img) => img.alt || fmt(img.portrait ? t.shotAlt : t.previewAlt, { title: p.title });

// ─── Skyline: one window per day, one building per month ──────────
function quartileLevels(days) {
  const counts = days.map(d => d.count).filter(c => c > 0).sort((a, b) => a - b);
  if (!counts.length) return () => 0;
  const q = p => counts[Math.min(counts.length - 1, Math.floor(p * counts.length))];
  const [q1, q2, q3] = [q(0.25), q(0.5), q(0.75)];
  return c => (c <= 0 ? 0 : c <= q1 ? 1 : c <= q2 ? 2 : c <= q3 ? 3 : 4);
}

function renderSkyline(calendar, t = LOCALES[DEFAULT_LOCALE]) {
  if (!calendar || !calendar.days || !calendar.days.length) return '';

  const level = quartileLevels(calendar.days);
  const columns = [];
  for (const day of calendar.days) {
    const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay();
    if (!columns.length || weekday === 0) columns.push([]);
    columns[columns.length - 1].push({ ...day, weekday });
  }

  const buildings = [];
  for (const col of columns) {
    const key = col[0].date.slice(0, 7);
    const last = buildings[buildings.length - 1];
    if (last && last.key === key) last.cols.push(col);
    else buildings.push({ key, cols: [col] });
  }
  buildings.forEach(b => { b.total = b.cols.flat().reduce((s, d) => s + d.count, 0); });
  const maxTotal = Math.max(1, ...buildings.map(b => b.total));
  const busiestKey = buildings.reduce((a, b) => (b.total > a.total ? b : a)).key;

  const WIN_W = 10, WIN_H = 8, GX = 4, GY = 5, PADX = 7, PADTOP = 10, PADBOT = 9, GAP = 6;
  const SIGN = 36, ROOF_MAX = 84, ROOF_MIN = 10;
  const floors = 7 * WIN_H + 6 * GY;
  const bodyH = PADTOP + floors + PADBOT;
  const groundY = SIGN + ROOF_MAX + bodyH;
  const height = groundY + 8;

  let x = 4;
  let colIndex = 0;
  const parts = [];
  buildings.forEach((b, bi) => {
    const width = b.cols.length * WIN_W + (b.cols.length - 1) * GX + PADX * 2;
    const roof = ROOF_MIN + Math.round((ROOF_MAX - ROOF_MIN) * (b.total / maxTotal));
    const top = groundY - bodyH - roof;
    const [year, month] = b.key.split('-');
    const showYear = bi === 0 || month === '01';
    const isBusiest = b.key === busiestKey;

    parts.push(`<g class="bldg${isBusiest ? ' is-busiest' : ''}">`);
    parts.push(`<rect class="bldg-body tone-${bi % 3}" x="${x}" y="${top}" width="${width}" height="${groundY - top}" rx="2" />`);
    parts.push(`<text class="bldg-sign" x="${x + width / 2}" y="${top - 20}" text-anchor="middle">${showYear ? `’${year.slice(2)} ` : ''}${t.months[Number(month) - 1]}</text>`);
    parts.push(`<text class="bldg-count" x="${x + width / 2}" y="${top - 7}" text-anchor="middle">${num(t, b.total)}</text>`);

    b.cols.forEach((col, ci) => {
      const wx = x + PADX + ci * (WIN_W + GX);
      for (const d of col) {
        const wy = groundY - PADBOT - floors + d.weekday * (WIN_H + GY);
        parts.push(`<rect class="win w${level(d.count)}" x="${wx}" y="${wy}" width="${WIN_W}" height="${WIN_H}" rx="1" style="--c:${colIndex}" data-d="${d.date}" data-n="${d.count}" />`);
      }
      colIndex++;
    });
    parts.push('</g>');
    x += width + GAP;
  });

  const width = x - GAP + 4;
  const busiest = buildings.find(b => b.key === busiestKey);
  const [by, bm] = busiest.key.split('-');
  const label = fmt(t.skylineLabel, { year: by, month: t.months[Number(bm) - 1], total: num(t, busiest.total) });

  return `
    <figure class="skyline" aria-label="${esc(label)}">
      <div class="skyline-scroll" tabindex="0" role="region" aria-label="${esc(t.skylineRegion)}">
        <svg class="skyline-svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(label)}">
          <line class="ground" x1="0" y1="${groundY + 0.5}" x2="${width}" y2="${groundY + 0.5}" />
          ${parts.join('\n          ')}
        </svg>
      </div>
      <div class="skyline-tip" role="status" aria-live="polite" hidden></div>
    </figure>`;
}

// ─── Shared fragments ───────────────────────────────
function langBar(languages, { legend = true } = {}) {
  if (!languages || !languages.length) return '';
  const total = languages.reduce((s, l) => s + l.bytes, 0) || 1;
  const top = languages.slice(0, 5);
  const segs = top.map(l => `<span style="flex:${(l.bytes / total).toFixed(4)};background:${esc(l.color || '#8b93b5')}" title="${esc(l.name)} ${((l.bytes / total) * 100).toFixed(1)}%"></span>`).join('');
  const leg = legend
    ? `<ul class="langbar-legend">${top.map(l => `<li><i style="background:${esc(l.color || '#8b93b5')}"></i>${esc(l.name)} <span>${((l.bytes / total) * 100).toFixed(0)}%</span></li>`).join('')}</ul>`
    : '';
  return `<div class="langbar" aria-hidden="true">${segs}</div>${leg}`;
}

function linkButtons(t, p, { primaryClass = 'btn btn-lamp' } = {}) {
  const out = [];
  const isAndroid = p.platform === 'android' || p.category === 'android';
  if (p.links.optIn) {
    out.push(`<a class="${primaryClass}" href="${esc(p.links.optIn)}" target="_blank" rel="noopener">${esc(t.joinTest)}</a>`);
    out.push(`<a class="btn btn-ghost" href="${esc(p.links.play)}" target="_blank" rel="noopener">${esc(t.installPlay)}</a>`);
  } else if (p.links.play) {
    out.push(`<a class="${primaryClass}" href="${esc(p.links.play)}" target="_blank" rel="noopener">${esc(t.installGooglePlay)}</a>`);
  }
  if (p.links.live) {
    const label = isAndroid ? t.liveAndroid : p.category === 'game' ? t.liveGame : p.category === 'desktop' ? t.liveDesktop : t.liveWeb;
    out.push(`<a class="${out.length ? 'btn btn-ghost' : primaryClass}" href="${esc(p.links.live)}" target="_blank" rel="noopener">${esc(label)}</a>`);
  }
  if (p.links.releases) out.push(`<a class="btn btn-ghost" href="${esc(p.links.releases)}" target="_blank" rel="noopener">${esc(p.latestRelease ? fmt(t.download, { tag: p.latestRelease.tag }) : t.releasesLink)}</a>`);
  if (p.links.github) out.push(`<a class="btn btn-ghost" href="${esc(p.links.github)}" target="_blank" rel="noopener">${esc(t.githubRepo)}</a>`);
  return out.join('');
}

function metricsList(t, p) {
  const rows = [];
  if (p.play && p.play.installs) rows.push([t.mInstalls, esc(p.play.installs)]);
  if (p.play && p.play.score) rows.push([t.mRating, `${p.play.score.toFixed(1)} / 5`]);
  if (p.stars) rows.push([t.mStars, num(t, p.stars)]);
  if (p.commits) rows.push([t.mCommits, num(t, p.commits)]);
  if (p.releases) rows.push([t.mReleases, fmt(t.mReleasesValue, { n: num(t, p.releases) })]);
  if (p.latestRelease) rows.push([t.mLatest, esc(p.latestRelease.tag)]);
  else if (p.play && p.play.version) rows.push([t.mLatest, esc(p.play.version)]);
  if (p.createdAt) rows.push([t.mStarted, dateDot(t, p.createdAt)]);
  if (p.pushedAt) rows.push([t.mLastCommit, `<time datetime="${esc(p.pushedAt)}" data-rel>${dateDot(t, p.pushedAt)}</time>`]);
  if (!rows.length) return '';
  return `<dl class="metrics">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}

// ─── Featured ───────────────────────────────────────
function renderFeaturedMedia(t, p) {
  if (!p.images.length) {
    return `<div class="feature-media feature-media--empty">${p.icon ? `<img class="feature-icon-lg" src="${esc(asset(t, p.icon))}" alt="" loading="lazy" />` : ''}</div>`;
  }
  const portrait = p.images.filter(i => i.portrait);
  const imgs = p.images.filter(i => !i.portrait);
  // Store screenshots render as a phone strip; a single one is used only when
  // there is no landscape image to put on the stage.
  if (portrait.length >= 2 || (portrait.length && !imgs.length)) {
    return `
        <div class="feature-media feature-media--phones">
          <div class="phones">${portrait.slice(0, 6).map(img => `<img src="${esc(img.url)}" alt="${esc(imageAlt(t, p, img))}" loading="lazy" />`).join('')}</div>
        </div>`;
  }
  const thumbs = imgs.length > 1
    ? `<div class="feature-thumbs">${imgs.slice(0, 6).map((img, i) => `<button type="button" class="thumb${i === 0 ? ' is-active' : ''}" data-src="${esc(img.url)}" data-alt="${esc(imageAlt(t, p, img))}" aria-label="${esc(fmt(t.showImage, { n: i + 1 }))}"><img src="${esc(img.url)}" alt="" loading="lazy" /></button>`).join('')}</div>`
    : '';
  return `
        <div class="feature-media" data-gallery>
          <div class="feature-stage"><img src="${esc(imgs[0].url)}" alt="${esc(imageAlt(t, p, imgs[0]))}" loading="lazy" /></div>
          ${thumbs}
        </div>`;
}

function renderFeatured(t, projects) {
  const featured = projects.filter(p => p.featured);
  if (!featured.length) return '';
  const cards = featured.map(p => {
    const channelText = p.channels.filter(c => c !== 'ci').slice(0, 2).map(c => channelLabel(t, c)).join(' · ');
    const excerpt = p.excerpt && p.excerpt !== p.description && !p.description.includes(p.excerpt.slice(0, 40))
      ? `<p class="feature-excerpt">${esc(p.excerpt)}</p>` : '';
    return `
      <article class="feature cat-${p.category}" id="feature-${esc(p.id)}">
        ${renderFeaturedMedia(t, p)}
        <div class="feature-body">
          <p class="kicker"><i class="cat-dot"></i>${esc(catLabel(t, p.category))}${channelText ? ` · ${esc(channelText)}` : ''}</p>
          <h3 class="feature-title">${p.icon ? `<img class="title-icon" src="${esc(asset(t, p.icon))}" alt="" width="40" height="40" loading="lazy" />` : ''}<span>${esc(p.title)}</span></h3>
          <p class="feature-desc">${esc(p.description)}</p>
          ${excerpt}
          ${metricsList(t, p)}
          ${langBar(p.languages)}
          <div class="actions">${linkButtons(t, p)}</div>
        </div>
      </article>`;
  }).join('\n');

  return `
  <section class="section" id="featured" aria-labelledby="featured-title">
    <div class="container">
      <header class="section-head">
        <p class="eyebrow">${esc(t.featuredEyebrow)}</p>
        <h2 class="section-title" id="featured-title">${esc(t.featuredTitle)}</h2>
        <p class="section-sub">${esc(t.featuredSub)}</p>
      </header>
      <div class="features">${cards}</div>
    </div>
  </section>`;
}

// ─── Google Play ────────────────────────────────────
function playRow(t, p) {
  const testing = Boolean(p.links.optIn);
  const icon = p.icon
    ? `<img src="${esc(asset(t, p.icon))}" alt="" width="48" height="48" loading="lazy" />`
    : esc(p.title.charAt(0));
  const install = `<a class="btn btn-sm ${testing ? 'btn-ghost' : 'btn-lamp'}" href="${esc(p.links.play)}" target="_blank" rel="noopener" aria-label="${esc(fmt(t.rowInstallAria, { title: p.title }))}">${esc(testing ? t.installPlay : t.installGooglePlay)}</a>`;
  const optIn = testing
    ? `<a class="btn btn-sm btn-lamp" href="${esc(p.links.optIn)}" target="_blank" rel="noopener" aria-label="${esc(fmt(t.rowJoinAria, { title: p.title }))}">${esc(t.rowJoin)}</a>`
    : '';
  return `
          <li class="play-app">
            <a class="play-app-main" href="#project/${esc(p.id)}" data-open="${esc(p.id)}">
              <span class="play-app-icon">${icon}</span>
              <span class="play-app-text"><b>${esc(p.title)}</b><span>${esc(p.description)}</span></span>
            </a>
            <div class="play-app-actions">${optIn}${install}</div>
          </li>`;
}

function renderPlay(t, model) {
  const apps = model.projects.filter(p => p.links.play);
  if (!apps.length) return '';
  const byRecent = (a, b) => (Date.parse(b.pushedAt || 0) || 0) - (Date.parse(a.pushedAt || 0) || 0);
  const live = apps.filter(p => !p.links.optIn).sort(byRecent);
  const testing = apps.filter(p => p.links.optIn).sort(byRecent);
  const group = model.developer.testerGroup;

  const liveBlock = live.length ? `
      <div class="play-block">
        <h3 class="play-heading">${esc(t.playLive)} <span>${num(t, live.length)}</span></h3>
        <p class="play-note">${esc(t.playLiveNote)}</p>
        <ul class="play-list">${live.map(p => playRow(t, p)).join('')}</ul>
      </div>` : '';

  const steps = group ? `
        <ol class="play-steps">
          <li>
            <b>${esc(t.step1)}</b>
            <span>${fmt(t.step1Text, { group: `<a href="${esc(group.joinUrl)}" target="_blank" rel="noopener">${esc(group.email)}</a>` })}</span>
            <a class="btn btn-sm btn-lamp" href="${esc(group.joinUrl)}" target="_blank" rel="noopener">${esc(t.step1Button)}</a>
          </li>
          <li>
            <b>${esc(t.step2)}</b>
            <span>${t.step2Text}</span>
          </li>
          <li>
            <b>${esc(t.step3)}</b>
            <span>${t.step3Text}</span>
          </li>
        </ol>` : `
        <p class="play-note">${esc(t.inviteOnly)}</p>`;

  const testingBlock = testing.length ? `
      <div class="play-block">
        <h3 class="play-heading">${esc(t.playTesting)} <span>${num(t, testing.length)}</span></h3>
        <p class="play-note">${esc(t.playTestingNote)}</p>
        ${steps}
        <ul class="play-list">${testing.map(p => playRow(t, p)).join('')}</ul>
      </div>` : '';

  return `
  <section class="section" id="play" aria-labelledby="play-title">
    <div class="container">
      <header class="section-head">
        <p class="eyebrow">${esc(t.playEyebrow)}</p>
        <h2 class="section-title" id="play-title">${esc(t.playTitle)}</h2>
        <p class="section-sub">${esc(fmt(t.playSub, { live: num(t, live.length), testing: num(t, testing.length) }))}</p>
      </header>
      ${liveBlock}
      ${testingBlock}
    </div>
  </section>`;
}

// ─── Operations ─────────────────────────────────────
function renderOps(t, model) {
  const { stats, months, projects } = model;
  if (!stats.publicRepos && !stats.androidApps) return '';
  const byId = new Map(projects.map(p => [p.id, p]));

  const tiles = [
    { channel: 'play', value: stats.playLive, unit: t.tilePlayUnit, title: channelLabel(t, 'play'), text: t.tilePlayText },
    { channel: 'testing', value: stats.playTesting, unit: t.tileTestingUnit, title: channelLabel(t, 'testing'), text: model.developer.testerGroup ? t.tileTestingTextGroup : t.tileTestingText },
    { channel: 'release', value: stats.releases, unit: t.tileReleaseUnit, title: channelLabel(t, 'release'), text: fmt(t.tileReleaseText, { n: num(t, stats.releasedRepos) }) },
    { channel: 'live', value: stats.liveSites, unit: t.tileLiveUnit, title: channelLabel(t, 'live'), text: t.tileLiveText },
    { channel: 'ci', value: stats.workflows, unit: t.tileCiUnit, title: t.tileCiTitle, text: fmt(t.tileCiText, { n: num(t, stats.ciRepos) }) },
  ];
  const tileHTML = tiles.map(tile => `
        <button type="button" class="channel" data-filter-channel="${tile.channel}">
          <span class="channel-title">${esc(tile.title)}</span>
          <span class="channel-value"><b>${num(t, tile.value)}</b>${esc(tile.unit)}</span>
          <span class="channel-text">${esc(tile.text)}</span>
          <span class="channel-go">${esc(t.tileGo)}</span>
        </button>`).join('');

  const maxCreated = Math.max(1, ...months.map(m => m.created));
  const bars = months.map(m => `
          <li style="--h:${(m.created / maxCreated).toFixed(3)}">
            <span class="bar-value">${m.created || ''}</span>
            <span class="bar" aria-hidden="true"></span>
            <span class="bar-label">${t.months[m.month - 1]}<small>${m.month === 1 || m === months[0] ? m.year : '&nbsp;'}</small></span>
            <span class="sr-only">${esc(fmt(t.barsSr, { year: m.year, month: t.months[m.month - 1], n: m.created }))}</span>
          </li>`).join('');

  const recent = model.recent.map(id => byId.get(id)).filter(Boolean).map(p => `
          <li>
            <a href="#project/${esc(p.id)}" class="recent-row" data-open="${esc(p.id)}">
              <span class="recent-icon">${p.icon ? `<img src="${esc(asset(t, p.icon))}" alt="" loading="lazy" />` : esc(p.title.charAt(0))}</span>
              <span class="recent-main"><b>${esc(p.title)}</b><span>${p.latestRelease ? `${esc(p.latestRelease.tag)} · ` : ''}${esc(p.primaryLanguage || catLabel(t, p.category))}</span></span>
              <time datetime="${esc(p.pushedAt)}" data-rel>${dateDot(t, p.pushedAt)}</time>
            </a>
          </li>`).join('');

  return `
  <section class="section" id="ops" aria-labelledby="ops-title">
    <div class="container">
      <header class="section-head">
        <p class="eyebrow">${esc(t.opsEyebrow)}</p>
        <h2 class="section-title" id="ops-title">${esc(t.opsTitle)}</h2>
        <p class="section-sub">${esc(fmt(t.opsSub, { n: num(t, stats.activeLastMonth) }))}</p>
      </header>
      <div class="channels">${tileHTML}</div>
      <div class="ops-grid">
        <div class="panel">
          <h3 class="panel-title">${esc(t.barsTitle)}</h3>
          <ol class="bars">${bars}</ol>
        </div>
        <div class="panel">
          <h3 class="panel-title">${esc(t.recentTitle)}</h3>
          <ol class="recent">${recent}</ol>
        </div>
      </div>
    </div>
  </section>`;
}

// ─── Stack ──────────────────────────────────────────
function renderStack(t, model) {
  const { languages, topics, stats } = model;
  if (!languages.length) return '';
  const top = languages.slice(0, 9);
  const restShare = languages.slice(9).reduce((s, l) => s + l.share, 0);
  const segs = top.map(l => `<span style="flex:${l.share.toFixed(4)};background:${esc(l.color || '#8b93b5')}" title="${esc(l.name)} ${(l.share * 100).toFixed(1)}%"></span>`).join('')
    + (restShare > 0 ? `<span style="flex:${restShare.toFixed(4)};background:#3a4366" title="${esc(t.stackOther)} ${(restShare * 100).toFixed(1)}%"></span>` : '');
  const rows = top.map(l => `
          <li>
            <button type="button" class="lang-row" data-filter-lang="${esc(l.name)}">
              <i style="background:${esc(l.color || '#8b93b5')}"></i>
              <span class="lang-name">${esc(l.name)}</span>
              <span class="lang-share">${(l.share * 100).toFixed(1)}%</span>
              <span class="lang-repos">${l.repos ? esc(fmt(t.stackRepos, { n: num(t, l.repos) })) : ''}</span>
            </button>
          </li>`).join('');

  const maxCount = Math.max(1, ...topics.map(t => t.count));
  const chips = topics.map(t => `<button type="button" class="topic" data-filter-topic="${esc(t.name)}" style="--w:${(t.count / maxCount).toFixed(2)}">${esc(t.name)}<span>${t.count}</span></button>`).join('');

  return `
  <section class="section" id="stack" aria-labelledby="stack-title">
    <div class="container">
      <header class="section-head">
        <p class="eyebrow">${esc(t.stackEyebrow)}</p>
        <h2 class="section-title" id="stack-title">${esc(t.stackTitle)}</h2>
        <p class="section-sub">${esc(fmt(t.stackSub, { n: num(t, stats.publicRepos) }))}</p>
      </header>
      <div class="stack-grid">
        <div class="panel">
          <h3 class="panel-title">${esc(t.stackLangs)}</h3>
          <div class="langbar langbar--big" aria-hidden="true">${segs}</div>
          <ul class="lang-list">${rows}</ul>
        </div>
        <div class="panel">
          <h3 class="panel-title">${esc(t.stackTopics)}</h3>
          <div class="topics">${chips}</div>
        </div>
      </div>
    </div>
  </section>`;
}

// ─── Explorer shell (filled by client.js) ───────────
function renderExplorer(t, model) {
  const counts = { all: model.projects.length };
  for (const p of model.projects) counts[p.category] = (counts[p.category] || 0) + 1;
  const cats = ['all', 'android', 'web', 'desktop', 'game', 'tool']
    .filter(c => c === 'all' || counts[c])
    .map(c => `<button type="button" class="seg${c === 'all' ? ' is-on' : ''}" data-cat="${c}" aria-pressed="${c === 'all'}">${esc(c === 'all' ? t.exAll : catLabel(t, c))}<span>${num(t, counts[c])}</span></button>`)
    .join('');
  const channelOptions = CHANNELS
    .map(c => `<option value="${c}">${esc(channelLabel(t, c))}</option>`).join('');

  return `
  <section class="section" id="projects" aria-labelledby="projects-title">
    <div class="container">
      <header class="section-head">
        <p class="eyebrow">${esc(t.exEyebrow)}</p>
        <h2 class="section-title" id="projects-title">${esc(fmt(t.exTitle, { n: num(t, model.projects.length) }))}</h2>
        <p class="section-sub">${esc(t.exSub)}</p>
      </header>
      <div class="explorer-controls">
        <label class="search">
          <span class="sr-only">${esc(t.exSearch)}</span>
          <input type="search" id="q" placeholder="${esc(t.exPlaceholder)}" autocomplete="off" />
        </label>
        <div class="segs" role="group" aria-label="${esc(t.exCategory)}">${cats}</div>
        <div class="selects">
          <label><span class="sr-only">${esc(t.exChannel)}</span>
            <select id="channel"><option value="">${esc(t.exAllChannels)}</option>${channelOptions}</select>
          </label>
          <label><span class="sr-only">${esc(t.exSort)}</span>
            <select id="sort">
              <option value="pick">${esc(t.sortPick)}</option>
              <option value="recent">${esc(t.sortRecent)}</option>
              <option value="new">${esc(t.sortNew)}</option>
              <option value="stars">${esc(t.sortStars)}</option>
              <option value="commits">${esc(t.sortCommits)}</option>
            </select>
          </label>
        </div>
      </div>
      <div class="active-filters" id="active-filters" hidden></div>
      <p class="result-count" id="result-count" aria-live="polite"></p>
      <div class="grid" id="grid">
        <noscript><p class="empty">${fmt(t.exNoscript, { url: `https://github.com/${esc(model.developer.githubUsername)}?tab=repositories` })}</p></noscript>
      </div>
      <div class="more-wrap"><button type="button" class="btn btn-ghost" id="more" hidden>${esc(t.exMore)}</button></div>
    </div>
  </section>

  <dialog class="detail" id="detail" aria-labelledby="detail-title">
    <div class="detail-inner" id="detail-inner"></div>
  </dialog>`;
}

// ─── Page ───────────────────────────────────────────
function renderHero(t, model) {
  const { developer, calendarStats: cs, stats } = model;
  const caption = cs
    ? fmt(t.heroCaption, { span: num(t, cs.span), active: num(t, cs.activeDays), total: num(t, cs.total), streak: num(t, cs.longestStreak) })
    : '';
  const tagline = (t.code === 'en' && developer.taglineEn) || developer.tagline;

  const kpis = [
    stats.publicRepos && [t.kpiRepos, num(t, stats.publicRepos)],
    stats.commits && [t.kpiCommits, num(t, stats.commits)],
    stats.releases && [t.kpiReleases, num(t, stats.releases)],
    stats.androidApps && [t.kpiAndroid, num(t, stats.androidApps), fmt(t.kpiAndroidSub, { live: num(t, stats.playLive), testing: num(t, stats.playTesting) })],
    stats.stars && [t.kpiStars, num(t, stats.stars)],
  ].filter(Boolean);

  return `
  <header class="hero" id="top">
    <div class="container hero-grid">
      <div class="hero-copy">
        <p class="eyebrow eyebrow--persona">${esc(t.persona)}</p>
        <h1 class="hero-title">${t.heroTitle}</h1>
      </div>
      <div class="hero-side">
        <img class="avatar" src="https://github.com/${esc(developer.githubUsername)}.png?size=160" alt="${esc(fmt(t.avatarAlt, { name: developer.name }))}" width="72" height="72" />
        <p class="hero-name">${esc(developer.name)} <span>${esc(developer.role)}</span></p>
        <p class="hero-tagline">${esc(tagline)}</p>
      </div>
    </div>
    ${renderSkyline(model.calendar, t)}
    <div class="container">
      ${caption ? `<p class="skyline-caption">${caption}</p>` : ''}
      <dl class="kpis">${kpis.map(([k, v, sub]) => `<div><dt>${esc(k)}</dt><dd>${v}${sub ? `<small>${esc(sub)}</small>` : ''}</dd></div>`).join('')}</dl>
    </div>
  </header>`;
}

function serializeModel(model, t = LOCALES[DEFAULT_LOCALE]) {
  const data = {
    generatedAt: model.generatedAt,
    testerGroup: model.developer.testerGroup || null,
    projects: model.projects.map(p => ({
      ...p,
      icon: asset(t, p.icon),
      images: p.images.map(img => ({ ...img, alt: imageAlt(t, p, img) })),
    })),
    labels: {
      category: Object.fromEntries(CATEGORIES.map(c => [c, catLabel(t, c)])),
      channel: Object.fromEntries(CHANNELS.map(c => [c, channelLabel(t, c)])),
    },
    locale: t,
  };
  // Prevent "</script>" and HTML comment openers from breaking out of the JSON block.
  // Escape '<' and U+2028/9 as JSON unicode escapes (source kept ASCII-only).
  const backslash = String.fromCharCode(92);
  return JSON.stringify(data)
    .replace(/</g, `${backslash}u003c`)
    .split(String.fromCharCode(0x2028)).join(`${backslash}u2028`)
    .split(String.fromCharCode(0x2029)).join(`${backslash}u2029`);
}

// URL of a language's page relative to another language's page, so the
// switch works on GitHub Pages and on a local static server alike.
function pageHref(from, to) {
  const up = from.dir ? '../' : '';
  return up + (to.dir ? `${to.dir}/` : '') || './';
}

function renderPage(model, locale = DEFAULT_LOCALE) {
  const t = LOCALES[locale];
  if (!t) throw new Error(`Unknown locale: ${locale}`);
  const { developer } = model;
  const other = LOCALES[t.switchLang];
  const siteUrl = `https://${developer.githubUsername}.github.io/`;
  const pageUrl = lc => siteUrl + (LOCALES[lc].dir ? `${LOCALES[lc].dir}/` : '');
  const title = fmt(t.pageTitle, { name: developer.name });
  const description = fmt(t.pageDescription, {
    name: developer.name,
    repos: num(t, model.stats.publicRepos),
    apps: num(t, model.stats.androidApps),
    releases: num(t, model.stats.releases),
  });
  const alternates = Object.keys(LOCALES)
    .map(lc => `<link rel="alternate" hreflang="${LOCALES[lc].htmlLang}" href="${esc(pageUrl(lc))}" />`)
    .concat(`<link rel="alternate" hreflang="x-default" href="${esc(pageUrl(DEFAULT_LOCALE))}" />`)
    .join('\n  ');
  const switchLink = cls => `<a class="${cls}" href="${esc(pageHref(t, other))}" hreflang="${other.htmlLang}" lang="${other.htmlLang}" data-lang-switch>${esc(t.switchLabel)}</a>`;

  return `<!DOCTYPE html>
<html lang="${t.htmlLang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="author" content="${esc(developer.name)}" />
  <meta name="theme-color" content="#0b1022" />
  <link rel="canonical" href="${esc(pageUrl(locale))}" />
  ${alternates}
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:type" content="website" />
  <meta property="og:locale" content="${t.ogLocale}" />
  <meta property="og:url" content="${esc(pageUrl(locale))}" />
  <meta property="og:image" content="${esc(siteUrl)}brand/el-studio-mark-512.png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Hahmlet:wght@500;700;800&family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans+KR:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <link rel="icon" href="${t.assetBase}brand/el-studio-mark.svg" type="image/svg+xml" />
  <link rel="icon" href="${t.assetBase}favicon.png" type="image/png" sizes="64x64" />
  <link rel="apple-touch-icon" href="${t.assetBase}brand/apple-touch-icon.png" />
  <style>${CSS}</style>
</head>
<body>
  <a class="skip" href="#projects">${esc(t.skip)}</a>
  <nav class="nav" aria-label="${esc(t.navLabel)}">
    <div class="container nav-inner">
      <a class="nav-brand" href="#top" aria-label="${esc(fmt(t.brandAria, { name: developer.name }))}"><img src="${t.assetBase}brand/el-studio-mark.svg" alt="" width="24" height="24" /><span class="nav-brand-name">${esc(developer.name)}</span></a>
      <div class="nav-links" id="nav-links">
        <a href="#featured">${esc(t.navFeatured)}</a>
        <a href="#play">${esc(t.navPlay)}</a>
        <a href="#ops">${esc(t.navOps)}</a>
        <a href="#stack">${esc(t.navStack)}</a>
        <a href="#projects">${esc(t.navProjects)}</a>
        <a class="nav-gh" href="${esc(developer.github)}" target="_blank" rel="noopener">GitHub ↗</a>
      </div>
      ${switchLink('nav-lang')}
    </div>
  </nav>

  ${renderHero(t, model)}

  <main>
    ${renderFeatured(t, model.projects)}
    ${renderPlay(t, model)}
    ${renderOps(t, model)}
    ${renderStack(t, model)}
    ${renderExplorer(t, model)}
  </main>

  <footer class="footer">
    <div class="container footer-inner">
      <p>${esc(t.footerNote)}</p>
      <p class="footer-meta">${esc(fmt(t.footerBuilt, { time: kstTimestamp(t, model.generatedAt) }))}${model.snapshotAt ? ` · ${esc(fmt(t.footerSnapshot, { time: kstTimestamp(t, model.snapshotAt) }))}` : ''}</p>
      <p class="footer-stale" id="build-stale" role="status" hidden></p>
      <p class="footer-links">
        <a href="${esc(developer.github)}" target="_blank" rel="noopener">GitHub</a>
        <a href="${esc(developer.play)}" target="_blank" rel="noopener">${esc(t.footerPlay)}</a>
        <a href="${esc(developer.github)}/${esc(developer.githubUsername)}.github.io" target="_blank" rel="noopener">${esc(t.footerSource)}</a>
        ${switchLink('footer-lang')}
      </p>
    </div>
  </footer>

  <script type="application/json" id="portfolio-data">${serializeModel(model, t)}</script>
  <script>${CLIENT_JS}</script>
</body>
</html>`;
}

module.exports = { renderPage, renderSkyline, serializeModel, pageHref, esc };
