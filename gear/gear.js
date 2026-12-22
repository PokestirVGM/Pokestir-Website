(function () {
  'use strict';

  const CATEGORY_SUBTAGS = {
    "Sample Library": ["Bass", "Brass", "Choir/Voices", "Guitar", "Harp", "Keys/Pianos", "Multi-instrument", "Orchestral", "Percussion/Drums", "Strings", "Textures/Atmospheres", "Woodwinds", "World/Ethnic"],
    "Effect Plugin": ["Amp Suite", "Channel Strip", "Compressor", "Delay", "EQ", "Immersive Reverb", "Limiter", "Mastering Suite", "Metering/Analysis", "Modulation", "Multiband", "Other Effects", "Reverb", "Saturation/Distortion", "Tape", "Vocal Processing"],
    "Synth": ["Analog/VA", "Bass", "Drums", "Modular/Builder", "Organ/Keys", "Other Synth", "Sampler/Workstation", "Wavetable/Hybrid"],
    "Gear": ["Accessories", "Audio Interface", "DAW", "Headphones", "Microphone", "MIDI Keyboard", "Studio Monitors", "Workstation"]
  };

  const CSV_URL = "./gear-software.csv";
  const PAGE_SIZE = 40;

  const collator = new Intl.Collator(undefined, { sensitivity: "base" });
  const compareText = (a, b) => collator.compare(a || "", b || "");

  const state = { q: "", category: "", vendor: "", sort: "recent", subtags: new Set(), favOnly: false };

  const qEl = document.getElementById("q");
  const vendorSel = document.getElementById("vendor");
  const sortTop = document.getElementById("sortTop");
  const favOnlyEl = document.getElementById("favOnly");
  const subtagsEl = document.getElementById("subtags");
  const catpillsEl = document.getElementById("catpills");
  const grid = document.getElementById("grid");
  const countEl = document.getElementById("count");
  const subtagsWrapEl = document.getElementById("subtagsWrap");

  const options = document.getElementById("options");
  options.addEventListener("click", () => {
    options.setAttribute("aria-expanded", String(options.getAttribute("aria-expanded") !== "true"));
  });

  let DB = [];
  let catalogLoaded = false;
  const cardCache = new Map();
  const sortedLists = new Map();

  /* Web Animations are outside CSS's reduced-motion reach, so every scripted
     list change consults this guard. Durations and curves resolve from the
     shared motion tokens rather than being duplicated here. */
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
  const MAX_MOTION_CARDS = 20;
  const activeGridMotions = new Set();
  /* First-paint guard: initial cards do not get a load entrance. */
  let hasRendered = false;

  // Snapshot every token before writing animation styles. Reading them for
  // each card otherwise flushes the preceding card's pending style changes.
  function gridTiming() {
    const style = getComputedStyle(document.documentElement);
    const token = (name) => style.getPropertyValue(name).trim();
    const duration = token('--mo-base');
    return {
      duration: parseFloat(duration) * (duration.endsWith('ms') ? 1 : 1000),
      travel: parseFloat(token('--mo-travel')) || 0,
      snap: token('--mo-snap'),
      out: token('--mo-out'),
      exit: token('--mo-in')
    };
  }

  function trackGridMotion(animation, cleanup) {
    const motion = { animation, cleanup };
    activeGridMotions.add(motion);
    animation.finished.then(cleanup, cleanup).finally(() => activeGridMotions.delete(motion));
  }

  function clearGridMotions() {
    for (const motion of activeGridMotions) {
      motion.animation.cancel();
      motion.cleanup();
    }
    activeGridMotions.clear();
  }

  REDUCED.addEventListener('change', () => {
    if (REDUCED.matches) clearGridMotions();
  });

  function nearViewport(rect, margin) {
    return rect.bottom >= -margin && rect.top <= window.innerHeight + margin;
  }

  /* ── Grid motion ──────────────────────────────────────────────────────────
     Cards are dealt onto the grid rather than faded onto it: each one arrives
     from slightly above and slightly larger than final and settles, and they
     are dealt in reading order instead of all landing on the same frame.

     Ordering is the part that matters. The old version animated every card
     inside one flat 200ms window with nothing staggered, and forty cards on a
     single clock is what read as one crossfade of the whole grid rather than as
     a list rearranging. The window is capped so a long page still resolves
     quickly: past the cap the remaining cards arrive together.

     Durations here are tuned literals rather than tokens, the same as the nav
     icon's: 260ms sits between --mo-base and --mo-comp because the settle needs
     room the plain enter does not. The curves are tokens. */
  const DEAL_STEP = 22;     // ms between consecutive arrivals
  const DEAL_WINDOW = 240;  // ms; every arrival has begun by here

  function dealDelay(index) {
    return Math.min(index * DEAL_STEP, DEAL_WINDOW);
  }

  function dealIn(el, index, timing) {
    const travel = timing.travel;
    return el.animate([
      { opacity: 0, transform: `translateY(${-6 * travel}px) scale(1.04)` },
      { opacity: 1, transform: 'translateY(0) scale(1)' }
    ], {
      duration: 260,
      easing: timing.snap,
      delay: dealDelay(index),
      fill: 'backwards'
    });
  }

  /* Cards that survive a filter change move on `travelPath`, the same law the
     nav pill and the About/Commissions tabs use: the duration scales with the
     distance and the arrival commits, overshoots, answers with a smaller
     counter-swing and rests. A card crossing the grid and a card nudging one
     column over should not share a number. Falls back to the old flat timing
     when nav.js has not defined the primitive. */
  function moveSurvivor(el, dx, dy, fromOpacity, timing) {
    const MO = window.PokestirMotion;
    const move = MO && MO.travelPath({ x: dx, y: dy }, { x: 0, y: 0 });
    if (!move) {
      return el.animate([
        { opacity: fromOpacity, transform: `translate(${dx}px, ${dy}px)` },
        { opacity: 1, transform: 'translate(0, 0)' }
      ], { duration: timing.duration, easing: timing.out });
    }
    const over = move.over;
    return el.animate([
      { opacity: fromOpacity, transform: `translate(${dx}px, ${dy}px)`, easing: 'cubic-bezier(.7,0,.35,1)' },
      { transform: `translate(${move.ux * over}px, ${move.uy * over}px)`, offset: .6, easing: 'cubic-bezier(.4,0,.3,1)' },
      { transform: `translate(${-move.ux * over * .32}px, ${-move.uy * over * .32}px)`, offset: .82, easing: 'cubic-bezier(.4,0,.3,1)' },
      { opacity: 1, transform: 'translate(0, 0)' }
    ], { duration: move.duration, fill: 'backwards' });
  }

  function escapeHTML(s) {
    return (s == null ? '' : String(s)).replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  function gridMessage(text) {
    grid.replaceChildren();
    const p = document.createElement("p");
    p.className = "grid-msg";
    p.textContent = text;
    grid.appendChild(p);
  }

  function toMs(dateText) {
    if (!dateText) return 0;
    const s = String(dateText).trim();
    const parts = s.split("/");
    if (parts.length === 3) {
      const mm = parseInt(parts[0], 10);
      const dd = parseInt(parts[1], 10);
      const yy = parseInt(parts[2], 10);
      if (!Number.isNaN(mm) && !Number.isNaN(dd) && !Number.isNaN(yy)) {
        const y = yy < 100 ? (2000 + yy) : yy;
        return new Date(y, mm - 1, dd).getTime() || 0;
      }
    }
    const t = Date.parse(s);
    return Number.isNaN(t) ? 0 : t;
  }

  /* Spelled-out dates, matching the releases page ("June 1, 2026"). Falls
     back to the raw CSV text if the date doesn't parse. */
  const MONTHS = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];
  function formatDate(dateText) {
    const ms = toMs(dateText);
    if (!ms) return dateText;
    const d = new Date(ms);
    return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  }

  function parseCSVRows(text) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];

      if (ch === "\"") {
        if (inQuotes && text[i + 1] === "\"") {
          field += "\"";
          i++;
        } else {
          inQuotes = !inQuotes;
        }
        continue;
      }

      if (ch === "," && !inQuotes) {
        row.push(field);
        field = "";
        continue;
      }

      if ((ch === "\n" || ch === "\r") && !inQuotes) {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(field);
        if (row.some((cell) => String(cell).trim() !== "")) rows.push(row);
        row = [];
        field = "";
        continue;
      }

      field += ch;
    }

    if (field.length || row.length) {
      row.push(field);
      if (row.some((cell) => String(cell).trim() !== "")) rows.push(row);
    }

    return rows;
  }

  // Accept the current "Vendor: Name" format and separators in older exports.
  function splitVendorAndName(product) {
    const match = String(product).match(/^(.*?)(?::\s+|\s[—–â-]\s)(.+)$/);
    if (!match) return { vendor: "", name: String(product).trim() };
    return { vendor: match[1].trim(), name: match[2].trim() };
  }

  function buildDerived(item) {
    const loweredSubtags = item.subtags.map((s) => s.toLowerCase());
    return {
      ...item,
      dateMs: toMs(item.date),
      sortedSubtags: item.subtags.slice().sort(compareText),
      subtagsLowerSet: new Set(loweredSubtags),
      searchHaystack: (item.product + " " + item.vendor + " " + item.name + " " + item.description + " " + item.subtags.join(" ")).toLowerCase()
    };
  }

  function parseCSV(text) {
    const rows = parseCSVRows(text);
    if (!rows.length) return [];

    const header = rows[0].map((h) => String(h).trim());
    const idx = {
      product: header.findIndex((h) => /product/i.test(h)),
      tag: header.findIndex((h) => /^tag$/i.test(h)),
      desc: header.findIndex((h) => /description/i.test(h)),
      subs: header.findIndex((h) => /^subtags$/i.test(h)),
      date: header.findIndex((h) => /^date$/i.test(h)),
      favorite: header.findIndex((h) => /^favorite$/i.test(h)),
      link: header.findIndex((h) => /^link$/i.test(h))
    };

    const items = [];
    for (let i = 1; i < rows.length; i++) {
      const cols = rows[i];
      const first = String(cols[0] || "").trim().toLowerCase();
      const second = String(cols[1] || "").trim().toLowerCase();
      if (first === "product" && second === "tag") continue;

      const product = String(cols[idx.product] || "").trim();
      if (!product) continue;

      const tag = String(cols[idx.tag] || "").trim();
      const description = String(cols[idx.desc] || "").trim();
      const subsRaw = idx.subs >= 0 ? String(cols[idx.subs] || "").trim() : "";
      const date = idx.date >= 0 ? String(cols[idx.date] || "").trim() : "";
      const favorite = idx.favorite >= 0 ? /^(true|yes|1)$/i.test(String(cols[idx.favorite] || "").trim()) : false;
      // Exact product pages only (never a vendor homepage); https or it's dropped.
      const linkRaw = idx.link >= 0 ? String(cols[idx.link] || "").trim() : "";
      const link = /^https:\/\//.test(linkRaw) ? linkRaw : "";
      const pair = splitVendorAndName(product);

      const subtags = subsRaw ? subsRaw.split(/[;|,]/).map((s) => s.trim()).filter(Boolean) : [];

      items.push(buildDerived({ product, vendor: pair.vendor, name: pair.name, tag, description, subtags, date, favorite, link }));
    }
    return items;
  }

  async function loadCSVText() {
    const res = await fetch(CSV_URL);
    if (!res.ok) throw new Error(`Failed to load gear data: ${res.status}`);
    return res.text();
  }

  function debounce(fn, waitMs) {
    let timerId = 0;
    return (...args) => {
      clearTimeout(timerId);
      timerId = setTimeout(() => fn(...args), waitMs);
    };
  }

  function buildVendorOptions() {
    const vendorSet = new Set();
    DB.forEach((item) => { if (item.vendor) vendorSet.add(item.vendor); });
    const vendors = Array.from(vendorSet).sort(compareText);

    const frag = document.createDocumentFragment();
    const defaultOpt = document.createElement("option");
    defaultOpt.value = "";
    defaultOpt.textContent = "All Vendors";
    frag.appendChild(defaultOpt);

    for (const vendor of vendors) {
      const opt = document.createElement("option");
      opt.value = vendor;
      opt.textContent = vendor;
      frag.appendChild(opt);
    }

    vendorSel.replaceChildren(frag);
    vendorSel.value = state.vendor;
  }

  function setPillState(btn, active) {
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  }

  /* Categories are single-select, so the selection is marked by the shared
     travelling pill rather than one chip turning blue while another turns off:
     the same element and the same commit-and-settle curve as the site nav and
     the home tabs. Deselecting leaves no category, and the pill fades out. */
  let catPills = [];
  let categoryPill = null;

  function syncCategoryPills(rebuild = false) {
    for (const btn of catPills) setPillState(btn, state.category === btn.dataset.category);
    if (rebuild) categoryPill?.rebuild();
    else categoryPill?.update();
  }

  function buildCategoryPills() {
    const frag = document.createDocumentFragment();
    catPills = [];
    for (const category of Object.keys(CATEGORY_SUBTAGS)) {
      const btn = document.createElement("button");
      btn.className = "pill";
      btn.type = "button";
      btn.textContent = category;
      btn.dataset.category = category;
      setPillState(btn, state.category === category);
      // Restyle the existing chips rather than rebuilding the row: the pill
      // travels between live elements, and replacing them mid-journey would
      // leave it animating towards a node that no longer exists.
      btn.addEventListener("click", () => {
        state.category = state.category === category ? "" : category;
        state.subtags.clear();
        syncCategoryPills();
        buildSubtags();
        render();
      });
      frag.appendChild(btn);
      catPills.push(btn);
    }
    catpillsEl.replaceChildren(frag);

    if (!window.PokestirMotion) return;
    if (!categoryPill) {
      categoryPill = window.PokestirMotion.travellingPill(catpillsEl, {
        items: () => catPills,
        active: () => catPills.findIndex((b) => b.classList.contains("active")),
        pillClass: "mo-pill--round"
      });
      new ResizeObserver(() => categoryPill.update({ travel: false })).observe(catpillsEl);
    }
    // The copy inside the pill is a snapshot of the row, so it is retaken
    // whenever the row itself is rebuilt.
    categoryPill.rebuild();
  }

  function buildSubtags() {
    const list = CATEGORY_SUBTAGS[state.category] || [];
    const frag = document.createDocumentFragment();

    for (const tag of list) {
      const btn = document.createElement("button");
      btn.className = "pill";
      btn.type = "button";
      btn.textContent = tag;
      setPillState(btn, state.subtags.has(tag));
      btn.addEventListener("click", () => {
        if (state.subtags.has(tag)) state.subtags.delete(tag);
        else state.subtags.add(tag);
        setPillState(btn, state.subtags.has(tag));
        render();
      });
      frag.appendChild(btn);
    }

    subtagsEl.replaceChildren(frag);
    const open = Boolean(list.length);
    subtagsWrapEl.classList.toggle("is-open", open);
    subtagsWrapEl.setAttribute("aria-hidden", String(!open));
  }

  function compareByName(a, b) {
    return compareText(a.name, b.name) || compareText(a.vendor, b.vendor) || compareText(a.product, b.product);
  }

  const SORTERS = {
    recent: (a, b) => (b.dateMs - a.dateMs) || compareByName(a, b),
    oldest: (a, b) => (a.dateMs - b.dateMs) || compareByName(a, b),
    name: (a, b) => compareByName(a, b)
  };

  function match(item) {
    if (state.favOnly && !item.favorite) return false;
    if (state.category && item.tag !== state.category) return false;
    if (state.vendor && item.vendor !== state.vendor) return false;

    if (state.subtags.size) {
      for (const selected of state.subtags) {
        if (!item.subtagsLowerSet.has(selected.toLowerCase())) return false;
      }
    }

    if (state.q && !item.searchHaystack.includes(state.q)) return false;
    return true;
  }

  function card(item) {
    if (cardCache.has(item.product)) return cardCache.get(item.product);
    const el = document.createElement("article");
    el.className = item.favorite ? "card is-favorite" : "card";
    el.setAttribute("role", "listitem");
    el.dataset.motionKey = item.product;

    const source = [item.vendor, item.tag].filter(Boolean).map(escapeHTML).join(" &bull; ");
    const dateHTML = item.date ? `<span class="date-added">Added ${escapeHTML(formatDate(item.date))}</span>` : "";

    const star = item.favorite
      ? '<svg class="fav-star" width="13" height="13" viewBox="0 0 24 24" fill="currentColor" role="img" aria-label="Favorite"><path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>'
      : '';
    // A product link makes the name an external link to that exact product page.
    const name = escapeHTML(item.name);
    const titleInner = item.link
      ? `<a class="title-link" href="${escapeHTML(item.link)}" target="_blank" rel="noopener noreferrer" aria-label="${name} (product page, opens in a new tab)">${name}<svg class="ext-ic" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg></a>`
      : name;

    el.innerHTML = `
      <div class="card-head">
        <div class="title">${star}${titleInner}</div>
        <div class="vendor">${source}</div>
      </div>
      ${item.description ? `<div class="desc">${escapeHTML(item.description)}</div>` : ""}
      <div class="card-foot">
        ${item.sortedSubtags.map((s) => `<span class="tag">${escapeHTML(s)}</span>`).join("")}
        ${dateHTML}
      </div>`;

    cardCache.set(item.product, el);
    return el;
  }

  /* ── Infinite-scroll pagination ── */
  let currentList = [];
  let currentPage = 0;
  let ioObserver = null;
  const sentinel = document.createElement('div');
  sentinel.id = 'gs-sentinel';
  sentinel.style.cssText = 'height:1px;';

  function animateAppended(cards) {
    if (REDUCED.matches) return;
    const timing = gridTiming();
    const visible = [];
    for (const el of cards) {
      const rect = el.getBoundingClientRect();
      if (rect.top > window.innerHeight + 320) break;
      if (nearViewport(rect, 320)) visible.push({ el, rect });
      if (visible.length === MAX_MOTION_CARDS) break;
    }
    // The next page of results is dealt exactly like a filter change, so
    // scrolling for more and filtering feel like the same grid.
    visible.forEach(({ el }, i) => trackGridMotion(dealIn(el, i, timing), () => {}));
  }

  function appendPage() {
    const start = currentPage * PAGE_SIZE;
    const slice = currentList.slice(start, start + PAGE_SIZE);

    if (!slice.length) {
      if (currentPage === 0) gridMessage('No items match the selected filters.');
      return;
    }

    const isPagination = currentPage > 0;
    const cards = slice.map(card);
    const frag = document.createDocumentFragment();
    for (const el of cards) frag.appendChild(el);
    grid.appendChild(frag);
    currentPage++;
    if (isPagination) animateAppended(cards);

    if (currentPage * PAGE_SIZE < currentList.length) {
      grid.after(sentinel);
      ioObserver = new IntersectionObserver((entries, observer) => {
        if (entries[0].isIntersecting && ioObserver === observer) {
          ioObserver.disconnect();
          ioObserver = null;
          sentinel.remove();
          appendPage();
        }
      }, { rootMargin: '300px' });
      ioObserver.observe(sentinel);
    }
    return cards;
  }

  function addExitClone(el, rect, opacity, index, timing) {
    const clone = el.cloneNode(true);
    clone.classList.add('mo-grid-clone', 'gear-card-clone');
    clone.setAttribute('aria-hidden', 'true');
    clone.inert = true;
    Object.assign(clone.style, {
      position: 'fixed',
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      margin: '0',
      pointerEvents: 'none',
      zIndex: '90'
    });
    document.body.appendChild(clone);

    /* Departures shrink slightly and go, with no travel. A card that is leaving
       is not the thing being looked at, so it should clear the way rather than
       take a journey of its own: it is out before the arrivals have finished
       being dealt. Same ordering as the arrivals, so the two read as one move. */
    const animation = clone.animate([
      { opacity, transform: 'scale(1)' },
      { opacity: 0, transform: 'scale(.98)' }
    ], {
      duration: 110,
      easing: timing.exit,
      delay: dealDelay(index),
      fill: 'both'
    });
    trackGridMotion(animation, () => clone.remove());
  }

  function captureGridMotion(nextKeys) {
    const oldRects = new Map();
    if (!hasRendered || REDUCED.matches) {
      clearGridMotions();
      return oldRects;
    }
    const visible = visibleCards().map(({ el, rect }) => ({ el, rect, opacity: getComputedStyle(el).opacity }));
    clearGridMotions();
    const timing = gridTiming();
    let leaving = 0;
    for (const { el, rect, opacity } of visible) {
      const key = el.dataset.motionKey;
      oldRects.set(key, { rect, opacity });
      if (!nextKeys.has(key)) addExitClone(el, rect, opacity, leaving++, timing);
    }
    return oldRects;
  }

  function animateFilteredGrid(oldRects) {
    if (!hasRendered || REDUCED.matches) return;
    const timing = gridTiming();
    const visible = visibleCards();
    // Arrivals are counted separately from survivors, so the deal stays evenly
    // spaced however many cards happened to stay put between them. DOM order is
    // reading order, which is the order they land in.
    let arriving = 0;
    for (const { el, rect } of visible) {
      const old = oldRects.get(el.dataset.motionKey);
      if (!old) {
        trackGridMotion(dealIn(el, arriving++, timing), () => {});
        continue;
      }
      if (old.opacity === '1' && old.rect.left === rect.left && old.rect.top === rect.top) continue;
      trackGridMotion(
        moveSurvivor(el, old.rect.left - rect.left, old.rect.top - rect.top, old.opacity, timing),
        () => {}
      );
    }
  }

  function visibleCards() {
    const visible = [];
    for (const el of grid.children) {
      if (!el.classList.contains('card')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.top > window.innerHeight) break;
      if (nearViewport(rect, 0)) visible.push({ el, rect });
      if (visible.length === MAX_MOTION_CARDS) break;
    }
    return visible;
  }

  function render() {
    // Keep early filter choices, but wait for data before caching sorted lists.
    if (!catalogLoaded) return;
    const n = Number(!!state.vendor) + Number(!!state.category) + Number(state.favOnly) + state.subtags.size;
    options.textContent = n ? "Filters (" + n + ")" : "Filters";
    const sorter = SORTERS[state.sort] || SORTERS.recent;
    if (!sortedLists.has(state.sort)) sortedLists.set(state.sort, DB.slice().sort(sorter));
    const nextList = sortedLists.get(state.sort).filter(match);
    const nextKeys = new Set(nextList.slice(0, PAGE_SIZE).map((item) => item.product));
    const oldRects = captureGridMotion(nextKeys);
    currentList = nextList;
    currentPage = 0;

    countEl.textContent = currentList.length === 1 ? "1 item" : `${currentList.length} items`;
    grid.removeAttribute('aria-busy');

    grid.replaceChildren();
    sentinel.remove();
    if (ioObserver) { ioObserver.disconnect(); ioObserver = null; }

    appendPage();
    animateFilteredGrid(oldRects);
    hasRendered = true;
  }

  const onSearchInput = debounce(() => {
    const query = qEl.value.trim().toLowerCase();
    if (query === state.q) return;
    state.q = query;
    render();
  }, 200);

  qEl.addEventListener("input", onSearchInput);
  vendorSel.addEventListener("change", () => {
    state.vendor = vendorSel.value;
    render();
  });
  sortTop.addEventListener("change", () => {
    state.sort = sortTop.value;
    render();
  });
  favOnlyEl.addEventListener("click", () => {
    state.favOnly = !state.favOnly;
    favOnlyEl.setAttribute("aria-pressed", String(state.favOnly));
    render();
  });

  document.getElementById("clear").addEventListener("click", () => {
    state.q = "";
    state.category = "";
    state.vendor = "";
    state.favOnly = false;
    state.subtags.clear();
    qEl.value = "";
    vendorSel.value = "";
    favOnlyEl.setAttribute("aria-pressed", "false");
    syncCategoryPills(true);
    buildSubtags();
    render();
  });

  async function init() {
    // Category pills come from CATEGORY_SUBTAGS, not the CSV, so paint them
    // before the fetch instead of leaving the filter bar empty until it lands.
    buildCategoryPills();
    buildSubtags();
    gridMessage('Loading…');
    let csvText;
    try {
      csvText = await loadCSVText();
    } catch {
      grid.removeAttribute('aria-busy');
      gridMessage('Unable to load gear data. Please check your connection and refresh the page.');
      countEl.textContent = '';
      return;
    }

    const seen = new Set();
    DB = parseCSV(csvText).filter((item) => {
      if (seen.has(item.product)) return false;
      seen.add(item.product);
      return true;
    });

    if (DB.length === 0) {
      grid.removeAttribute('aria-busy');
      gridMessage('Unable to load gear data. Please check your connection and refresh the page.');
      countEl.textContent = '';
      return;
    }
    buildVendorOptions();
    catalogLoaded = true;
    render();
  }

  init();
}());
