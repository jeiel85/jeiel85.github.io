(function () {
  'use strict';

  var dataEl = document.getElementById('portfolio-data');
  if (!dataEl) return;
  var DATA = JSON.parse(dataEl.textContent);
  var PROJECTS = DATA.projects;
  var CAT = DATA.labels.category;
  var CHANNEL = DATA.labels.channel;
  var TESTER_GROUP = DATA.testerGroup;
  var T = DATA.locale;
  var byId = {};
  PROJECTS.forEach(function (p) { byId[p.id] = p; });

  var PAGE = 24;
  var state = { q: '', cat: 'all', channel: '', topic: '', lang: '', sort: 'pick', limit: PAGE };

  // ─── helpers ─────────────────────────────────────
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }
  // Fills {name} placeholders in a string from the language table.
  function fmt(template, vars) {
    return String(template).replace(/\{(\w+)\}/g, function (m, key) {
      return vars && Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : m;
    });
  }
  function num(n) { return Number(n || 0).toLocaleString(T.numberLocale); }
  function dateDot(iso) { return iso ? iso.slice(0, 10).replace(/-/g, T.dateSep) : ''; }
  var relFormat = typeof Intl !== 'undefined' && Intl.RelativeTimeFormat
    ? new Intl.RelativeTimeFormat(T.htmlLang, { numeric: 'always' })
    : null;
  function rel(iso) {
    var diff = (Date.now() - Date.parse(iso)) / 1000;
    if (!isFinite(diff)) return '';
    if (!relFormat) return dateDot(iso);
    if (diff < 3600) return relFormat.format(-Math.max(1, Math.round(diff / 60)), 'minute');
    if (diff < 86400) return relFormat.format(-Math.round(diff / 3600), 'hour');
    var days = Math.round(diff / 86400);
    if (days < 31) return relFormat.format(-days, 'day');
    var months = Math.round(days / 30.4);
    if (months < 12) return relFormat.format(-months, 'month');
    return relFormat.format(-Math.round(months / 12), 'year');
  }
  function hydrateTimes(root) {
    (root || document).querySelectorAll('time[data-rel]').forEach(function (t) {
      var r = rel(t.getAttribute('datetime'));
      if (r) { t.title = dateDot(t.getAttribute('datetime')); t.textContent = r; }
    });
  }

  function badge(p) {
    if (p.channels.indexOf('play') >= 0) return '<span class="cover-badge b-play">Google Play</span>';
    if (p.channels.indexOf('testing') >= 0) return '<span class="cover-badge b-testing">' + esc(T.badgeTesting) + '</span>';
    if (p.latestRelease) return '<span class="cover-badge">' + esc(p.latestRelease.tag) + '</span>';
    if (p.links.live) return '<span class="cover-badge">Live</span>';
    return '';
  }

  function fallbackHTML(p) {
    return '<div class="cover-fallback">' + (p.icon
      ? '<img src="' + esc(p.icon) + '" alt="" loading="lazy" />'
      : '<span>' + esc(p.title.charAt(0).toUpperCase()) + '</span>') + '</div>';
  }

  function pickCover(p) {
    var land = p.images.filter(function (i) { return !i.portrait; });
    // Animated GIFs are often several MB; keep them for the detail view only.
    var still = land.filter(function (i) { return !/\.gif(\?|$)/i.test(i.url); });
    return still[0] || null;
  }

  function coverHTML(p) {
    var portrait = p.images.filter(function (i) { return i.portrait; });
    var shots = p.images.length > 1 ? '<span class="cover-shots">' + esc(fmt(T.cardShots, { n: num(p.images.length) })) + '</span>' : '';
    if (portrait.length >= 2) {
      return '<div class="cover cover--phones">' + badge(p) + portrait.slice(0, 3).map(function (i) {
        return '<img src="' + esc(i.url) + '" alt="" loading="lazy" />';
      }).join('') + shots + '</div>';
    }
    var img = pickCover(p);
    if (img) return '<div class="cover">' + badge(p) + '<img src="' + esc(img.url) + '" alt="" loading="lazy" />' + shots + '</div>';
    return '<div class="cover">' + badge(p) + fallbackHTML(p) + '</div>';
  }

  function langDot(p) {
    var l = p.languages[0];
    if (!l) return '';
    return '<span><i style="background:' + esc(l.color || '#8b93b5') + '"></i>' + esc(l.name) + '</span>';
  }

  function cardHTML(p) {
    var meta = [langDot(p)];
    if (p.stars) meta.push('<span>★ ' + num(p.stars) + '</span>');
    if (p.commits) meta.push('<span>' + esc(fmt(T.cardCommits, { n: num(p.commits) })) + '</span>');
    if (p.pushedAt) meta.push('<span title="' + dateDot(p.pushedAt) + '">' + rel(p.pushedAt) + '</span>');
    return '<a class="card cat-' + p.category + '" href="#project/' + esc(p.id) + '" data-open="' + esc(p.id) + '">'
      + coverHTML(p)
      + '<div class="card-body">'
      + '<p class="card-kicker"><i class="cat-dot"></i>' + esc(CAT[p.category]) + (p.archived ? ' · ' + esc(T.archived) : '') + '</p>'
      + '<h3 class="card-title">' + esc(p.title) + '</h3>'
      + (p.description ? '<p class="card-desc">' + esc(p.description) + '</p>' : '')
      + '<p class="card-meta">' + meta.join('') + '</p>'
      + '</div></a>';
  }

  // ─── filtering ───────────────────────────────────
  function haystack(p) {
    if (!p._hay) {
      p._hay = [p.title, p.description, p.repo, CAT[p.category], p.topics.join(' '),
        p.languages.map(function (l) { return l.name; }).join(' ')].join(' ').toLowerCase();
    }
    return p._hay;
  }
  function matches(p) {
    if (state.cat !== 'all' && p.category !== state.cat) return false;
    if (state.channel && p.channels.indexOf(state.channel) < 0) return false;
    if (state.topic && p.topics.indexOf(state.topic) < 0) return false;
    if (state.lang && !p.languages.some(function (l) { return l.name === state.lang; })) return false;
    if (state.q) {
      var words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
      var hay = haystack(p);
      if (!words.every(function (w) { return hay.indexOf(w) >= 0; })) return false;
    }
    return true;
  }
  function time(iso) { return iso ? Date.parse(iso) : 0; }
  function pickRank(p) {
    if (p.featured) return 0;
    if (p.curated) return 1;
    if (p.images.length) return 2;
    return 3;
  }
  var SORTS = {
    pick: function (a, b) { return pickRank(a) - pickRank(b) || time(b.pushedAt) - time(a.pushedAt); },
    recent: function (a, b) { return time(b.pushedAt) - time(a.pushedAt); },
    'new': function (a, b) { return time(b.createdAt) - time(a.createdAt); },
    stars: function (a, b) { return b.stars - a.stars || time(b.pushedAt) - time(a.pushedAt); },
    commits: function (a, b) { return b.commits - a.commits; },
  };

  var grid = document.getElementById('grid');
  var moreBtn = document.getElementById('more');
  var countEl = document.getElementById('result-count');
  var activeEl = document.getElementById('active-filters');
  var qInput = document.getElementById('q');
  var channelSel = document.getElementById('channel');
  var sortSel = document.getElementById('sort');

  function renderActive() {
    var chips = [];
    if (state.topic) chips.push('<button type="button" class="chip-x" data-clear="topic">' + esc(fmt(T.chipTopic, { v: state.topic })) + '</button>');
    if (state.lang) chips.push('<button type="button" class="chip-x" data-clear="lang">' + esc(fmt(T.chipLang, { v: state.lang })) + '</button>');
    activeEl.innerHTML = chips.join('');
    activeEl.hidden = !chips.length;
  }

  function render() {
    if (!grid) return;
    var list = PROJECTS.filter(matches).sort(SORTS[state.sort] || SORTS.pick);
    var shown = list.slice(0, state.limit);
    grid.innerHTML = shown.length
      ? shown.map(cardHTML).join('')
      : '<p class="empty">' + esc(T.empty) + '</p>';
    countEl.textContent = list.length === PROJECTS.length
      ? fmt(T.countAll, { n: num(list.length) })
      : fmt(T.countSome, { n: num(list.length), total: num(PROJECTS.length) });
    var left = list.length - shown.length;
    moreBtn.hidden = left <= 0;
    moreBtn.textContent = fmt(T.moreLeft, { n: num(left) });
    renderActive();
  }

  function setCat(cat) {
    state.cat = cat;
    document.querySelectorAll('.seg').forEach(function (b) {
      var on = b.getAttribute('data-cat') === cat;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function resetFilters() {
    state.q = ''; state.topic = ''; state.lang = ''; state.channel = ''; state.limit = PAGE;
    if (qInput) qInput.value = '';
    if (channelSel) channelSel.value = '';
    setCat('all');
  }

  function jumpToExplorer() {
    render();
    var target = document.getElementById('projects');
    if (target) target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }

  if (grid) {
    var debounce;
    qInput.addEventListener('input', function () {
      clearTimeout(debounce);
      debounce = setTimeout(function () { state.q = qInput.value.trim(); state.limit = PAGE; render(); }, 120);
    });
    channelSel.addEventListener('change', function () { state.channel = channelSel.value; state.limit = PAGE; render(); });
    sortSel.addEventListener('change', function () { state.sort = sortSel.value; render(); });
    document.querySelectorAll('.seg').forEach(function (b) {
      b.addEventListener('click', function () { setCat(b.getAttribute('data-cat')); state.limit = PAGE; render(); });
    });
    moreBtn.addEventListener('click', function () { state.limit += PAGE; render(); });
    activeEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-clear]');
      if (!b) return;
      state[b.getAttribute('data-clear')] = '';
      render();
    });
  }

  // Ops tiles, language rows and topic chips filter the explorer.
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-filter-channel],[data-filter-lang],[data-filter-topic]');
    if (!el || !grid) return;
    resetFilters();
    if (el.hasAttribute('data-filter-channel')) { state.channel = el.getAttribute('data-filter-channel'); channelSel.value = state.channel; }
    if (el.hasAttribute('data-filter-lang')) state.lang = el.getAttribute('data-filter-lang');
    if (el.hasAttribute('data-filter-topic')) state.topic = el.getAttribute('data-filter-topic');
    if (dialog && dialog.open) dialog.close();
    jumpToExplorer();
  });

  // ─── detail dialog ───────────────────────────────
  var dialog = document.getElementById('detail');
  var dialogInner = document.getElementById('detail-inner');

  function metricsHTML(p) {
    var rows = [];
    if (p.play && p.play.installs) rows.push([T.mInstalls, esc(p.play.installs)]);
    if (p.play && p.play.score) rows.push([T.mRating, p.play.score.toFixed(1) + ' / 5']);
    if (p.stars) rows.push([T.mStars, num(p.stars)]);
    if (p.commits) rows.push([T.mCommits, num(p.commits)]);
    if (p.releases) rows.push([T.mReleases, esc(fmt(T.mReleasesValue, { n: num(p.releases) }))]);
    if (p.latestRelease) rows.push([T.mLatest, esc(p.latestRelease.tag)]);
    else if (p.play && p.play.version) rows.push([T.mLatest, esc(p.play.version)]);
    if (p.workflows) rows.push([T.mWorkflows, esc(fmt(T.mWorkflowsValue, { n: num(p.workflows) }))]);
    if (p.createdAt) rows.push([T.mStarted, dateDot(p.createdAt)]);
    if (p.pushedAt) rows.push([T.mLastCommit, rel(p.pushedAt)]);
    if (p.license) rows.push([T.mLicense, esc(p.license)]);
    if (!rows.length) return '';
    return '<dl class="metrics">' + rows.map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + r[1] + '</dd></div>'; }).join('') + '</dl>';
  }

  function langBarHTML(p) {
    if (!p.languages.length) return '';
    var total = p.languages.reduce(function (s, l) { return s + l.bytes; }, 0) || 1;
    var top = p.languages.slice(0, 5);
    return '<div class="langbar" aria-hidden="true">' + top.map(function (l) {
      return '<span style="flex:' + (l.bytes / total).toFixed(4) + ';background:' + esc(l.color || '#8b93b5') + '"></span>';
    }).join('') + '</div><ul class="langbar-legend">' + top.map(function (l) {
      return '<li><i style="background:' + esc(l.color || '#8b93b5') + '"></i>' + esc(l.name) + ' <span>' + Math.round(l.bytes / total * 100) + '%</span></li>';
    }).join('') + '</ul>';
  }

  function linksHTML(p) {
    var out = [];
    var android = p.platform === 'android' || p.category === 'android';
    if (p.links.optIn) {
      out.push('<a class="btn btn-lamp" href="' + esc(p.links.optIn) + '" target="_blank" rel="noopener">' + esc(T.joinTest) + '</a>');
      out.push('<a class="btn btn-ghost" href="' + esc(p.links.play) + '" target="_blank" rel="noopener">' + esc(T.installPlay) + '</a>');
    } else if (p.links.play) {
      out.push('<a class="btn btn-lamp" href="' + esc(p.links.play) + '" target="_blank" rel="noopener">' + esc(T.installGooglePlay) + '</a>');
    }
    if (p.links.live) {
      var label = android ? T.liveAndroid : p.category === 'game' ? T.liveGame : p.category === 'desktop' ? T.liveDesktop : T.liveWeb;
      out.push('<a class="btn ' + (out.length ? 'btn-ghost' : 'btn-lamp') + '" href="' + esc(p.links.live) + '" target="_blank" rel="noopener">' + esc(label) + '</a>');
    }
    if (p.links.releases) out.push('<a class="btn btn-ghost" href="' + esc(p.links.releases) + '" target="_blank" rel="noopener">' + esc(p.latestRelease ? fmt(T.download, { tag: p.latestRelease.tag }) : T.releasesLink) + '</a>');
    if (p.links.github) out.push('<a class="btn btn-ghost" href="' + esc(p.links.github) + '" target="_blank" rel="noopener">' + esc(T.githubRepo) + '</a>');
    return out.length ? testingNote(p) + '<div class="actions">' + out.join('') + '</div>' : '';
  }

  // Closed testing installs need the tester group first; say so next to the buttons.
  function testingNote(p) {
    if (!p.links.optIn) return '';
    if (!TESTER_GROUP) return '<p class="testing-note">' + esc(T.testingNote) + '</p>';
    var link = '<a href="' + esc(TESTER_GROUP.joinUrl) + '" target="_blank" rel="noopener">' + esc(T.testerGroup) + '</a>';
    return '<p class="testing-note">' + fmt(esc(T.testingNoteGroup), { group: link }) + '</p>';
  }

  function galleryHTML(p) {
    if (!p.images.length) return '';
    var first = p.images[0];
    var thumbs = p.images.length > 1 ? '<div class="detail-thumbs">' + p.images.map(function (img, i) {
      return '<button type="button" class="thumb' + (i === 0 ? ' is-active' : '') + '" data-i="' + i + '" aria-label="' + esc(fmt(T.showImage, { n: i + 1 })) + '"><img src="' + esc(img.url) + '" alt="" loading="lazy" /></button>';
    }).join('') + '</div>' : '';
    return '<div class="detail-gallery"><div class="detail-stage' + (first.portrait ? ' detail-stage--phone' : '') + '">'
      + '<img src="' + esc(first.url) + '" alt="' + esc(first.alt) + '" /></div>' + thumbs + '</div>';
  }

  function openDetail(id, push) {
    var p = byId[id];
    if (!p || !dialog) return;
    var channels = p.channels.map(function (c) { return '<span>' + esc(CHANNEL[c]) + '</span>'; }).join('');
    var excerpt = p.excerpt && p.excerpt !== p.description ? '<p class="detail-excerpt">' + esc(p.excerpt) + '</p>' : '';
    var topics = p.topics.length ? '<div class="detail-topics">' + p.topics.map(function (t) {
      return '<button type="button" class="topic" data-filter-topic="' + esc(t) + '">' + esc(t) + '</button>';
    }).join('') + '</div>' : '';
    dialogInner.innerHTML = '<button type="button" class="detail-close" aria-label="' + esc(T.close) + '">✕</button>'
      + galleryHTML(p)
      + '<div class="detail-body cat-' + p.category + '">'
      + '<p class="kicker"><i class="cat-dot"></i>' + esc(CAT[p.category]) + (p.repo ? ' · ' + esc(p.repo) : '') + '</p>'
      + '<h2 class="detail-title" id="detail-title">' + (p.icon ? '<img class="title-icon" src="' + esc(p.icon) + '" alt="" />' : '') + '<span>' + esc(p.title) + '</span></h2>'
      + '<div class="detail-channels">' + channels + '</div>'
      + (p.description ? '<p class="detail-desc">' + esc(p.description) + '</p>' : '')
      + excerpt + metricsHTML(p) + langBarHTML(p) + topics + linksHTML(p)
      + '</div>';
    if (!dialog.open) dialog.showModal();
    dialogInner.scrollTop = 0;
    if (push && location.hash !== '#project/' + id) history.pushState(null, '', '#project/' + id);
  }

  function closeDetail() {
    if (dialog && dialog.open) dialog.close();
  }

  if (dialog) {
    dialog.addEventListener('close', function () {
      if (/^#project\//.test(location.hash)) history.pushState(null, '', location.pathname + location.search);
    });
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog || e.target.closest('.detail-close')) { closeDetail(); return; }
      var t = e.target.closest('.detail-thumbs .thumb');
      if (t) {
        var p = byId[(location.hash.match(/^#project\/(.+)$/) || [])[1]];
        var img = p && p.images[Number(t.getAttribute('data-i'))];
        if (!img) return;
        var stage = dialog.querySelector('.detail-stage');
        stage.classList.toggle('detail-stage--phone', Boolean(img.portrait));
        stage.innerHTML = '<img src="' + esc(img.url) + '" alt="' + esc(img.alt) + '" />';
        dialog.querySelectorAll('.detail-thumbs .thumb').forEach(function (b) { b.classList.toggle('is-active', b === t); });
      }
    });
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-open]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    openDetail(a.getAttribute('data-open'), true);
  });

  function syncHash() {
    var m = location.hash.match(/^#project\/(.+)$/);
    if (m && byId[decodeURIComponent(m[1])]) openDetail(decodeURIComponent(m[1]), false);
    else closeDetail();
  }
  window.addEventListener('popstate', syncHash);

  // Broken README image URLs fall back to the icon tile instead of a hole.
  document.addEventListener('error', function (e) {
    var img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    var cover = img.closest('.cover');
    var card = img.closest('.card');
    if (cover && card && !img.closest('.cover-fallback')) {
      var p = byId[card.getAttribute('data-open')];
      img.remove();
      if (p && !cover.querySelector('img') && !cover.querySelector('.cover-fallback')) cover.insertAdjacentHTML('beforeend', fallbackHTML(p));
      return;
    }
    var thumb = img.closest('.thumb');
    if (thumb) { thumb.remove(); return; }
    var phone = img.closest('.phones');
    if (phone) img.remove();
  }, true);

  // ─── featured galleries ──────────────────────────
  document.querySelectorAll('[data-gallery]').forEach(function (g) {
    g.addEventListener('click', function (e) {
      var t = e.target.closest('.thumb');
      if (!t) return;
      var stageImg = g.querySelector('.feature-stage img');
      stageImg.src = t.getAttribute('data-src');
      stageImg.alt = t.getAttribute('data-alt') || '';
      g.querySelectorAll('.thumb').forEach(function (b) { b.classList.toggle('is-active', b === t); });
    });
  });

  // ─── skyline ─────────────────────────────────────
  var sky = document.querySelector('.skyline');
  if (sky) {
    var scroller = sky.querySelector('.skyline-scroll');
    var tip = sky.querySelector('.skyline-tip');
    // The newest weeks are on the right; start there on narrow screens.
    scroller.scrollLeft = scroller.scrollWidth;
    var hot = null;
    sky.addEventListener('pointermove', function (e) {
      var w = e.target.closest && e.target.closest('.win');
      if (hot && hot !== w) hot.classList.remove('is-hot');
      if (!w) { tip.hidden = true; hot = null; return; }
      hot = w;
      w.classList.add('is-hot');
      var d = w.getAttribute('data-d');
      var n = Number(w.getAttribute('data-n'));
      var wd = new Date(d + 'T00:00:00Z').toLocaleDateString(T.htmlLang, { weekday: 'short', timeZone: 'UTC' });
      tip.textContent = fmt(n ? T.tip : T.tipOff, { date: dateDot(d), weekday: wd, n: num(n) });
      var box = sky.getBoundingClientRect();
      var r = w.getBoundingClientRect();
      tip.style.left = (r.left + r.width / 2 - box.left) + 'px';
      tip.style.top = (r.top - box.top) + 'px';
      tip.hidden = false;
    });
    sky.addEventListener('pointerleave', function () {
      tip.hidden = true;
      if (hot) hot.classList.remove('is-hot');
      hot = null;
    });
  }

  // ─── nav: highlight the section in view ───────────
  var navLinks = document.getElementById('nav-links');
  if (navLinks && 'IntersectionObserver' in window) {
    var linkFor = {};
    navLinks.querySelectorAll('a[href^="#"]').forEach(function (a) { linkFor[a.getAttribute('href').slice(1)] = a; });
    var current = null;
    var onIntersect = function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var a = linkFor[en.target.id];
        if (!a || a === current) return;
        if (current) current.removeAttribute('aria-current');
        current = a;
        a.setAttribute('aria-current', 'true');
        // On phones the links scroll sideways; keep the active one visible.
        if (navLinks.scrollWidth > navLinks.clientWidth) {
          navLinks.scrollTo({ left: a.offsetLeft - navLinks.clientWidth / 2 + a.offsetWidth / 2, behavior: 'smooth' });
        }
      });
    };
    // Watch a thin band just above mid-screen. Margins are in pixels because
    // percentage root margins are not resolved against the height everywhere.
    var spy = null;
    var watch = function () {
      if (spy) spy.disconnect();
      var h = window.innerHeight;
      spy = new IntersectionObserver(onIntersect, { rootMargin: -Math.round(h * 0.45) + 'px 0px ' + -Math.round(h * 0.5) + 'px 0px' });
      Object.keys(linkFor).forEach(function (id) {
        var el = document.getElementById(id);
        if (el) spy.observe(el);
      });
    };
    watch();
    var resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(watch, 200);
    });
  }

  // ─── build freshness ─────────────────────────────
  // A scheduled workflow rebuilds the page daily, but GitHub can stop running
  // schedules without notice. Say so when the data is older than STALE_DAYS.
  var STALE_DAYS = 3;
  var staleEl = document.getElementById('build-stale');
  var ageDays = (Date.now() - Date.parse(DATA.generatedAt)) / 86400000;
  if (staleEl && ageDays > STALE_DAYS) {
    staleEl.textContent = fmt(T.stale, { n: num(Math.floor(ageDays)) });
    staleEl.hidden = false;
  }

  // ─── language switch: keep an open project open ───
  document.querySelectorAll('[data-lang-switch]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      if (!/^#project\//.test(location.hash) || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      location.href = a.getAttribute('href') + location.hash;
    });
  });

  hydrateTimes();
  render();
  syncHash();
})();
