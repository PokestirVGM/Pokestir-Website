(function () {
  'use strict';

  function escapeHTML(s) {
    return (s == null ? '' : String(s)).replace(/[&<>"']/g, (m) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  /* The reduced-motion rules in style.css can only reach CSS transitions, so
     motion driven from script has to ask for itself. Queried live rather than
     cached at load, because the setting can change mid-session. Duplicated in
     releases.js and gear.js by choice: a one-line matchMedia is cheaper to copy
     than to share. */
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const scrollBehavior = () => (reducedMotion.matches ? 'auto' : 'smooth');

  /* =========================
     ABOUT ME, COMMISSIONS, LATEST RELEASES
     ========================= */
  const byId = id => document.getElementById(id);
  const about = byId('aboutToggle');
  const commissions = byId('commJump');
  const buttons = [about, commissions];
  const panels = document.querySelector('.hero-panels');
  const portraitVisible = matchMedia('(min-width: 641px)');
  let active, resize;

  function loadPortrait() {
    if (active !== about || !portraitVisible.matches) return;
    for (const attr of ['srcset', 'src']) {
      const el = panels.querySelector('[data-' + attr + ']');
      if (el) {
        el[attr] = el.dataset[attr];
        delete el.dataset[attr];
      }
    }
  }
  portraitVisible.addEventListener('change', loadPortrait);
  const panelHeight = () => panels.getBoundingClientRect().height;
  const stopResize = () => resize?.cancel();
  reducedMotion.addEventListener('change', stopResize);
  addEventListener('resize', stopResize);

  function showPanel(next) {
    if (active === next) return;
    // Start from the displayed height, even during an interrupted switch.
    const from = !reducedMotion.matches && panelHeight();
    stopResize();
    panels.classList.toggle('is-switching', !!(active && next));
    active = next;
    for (const button of buttons) {
      const panel = byId(button.getAttribute('aria-controls'));
      const open = button === next;
      button.setAttribute('aria-expanded', open);
      panel.classList.toggle('is-open', open);
      panel.inert = !open;
    }
    loadPortrait();
    if (!reducedMotion.matches) {
      const to = panelHeight();
      if (from !== to) {
        const style = getComputedStyle(panels);
        resize = panels.animate({ height: [from + 'px', to + 'px'] }, {
          duration: parseFloat(style.getPropertyValue('--mo-view')),
          easing: style.getPropertyValue('--mo-inout').trim()
        });
      }
    }
    if (next === commissions || location.hash === '#commissions') {
      history.replaceState(null, '', next === commissions ? '#commissions' : location.pathname + location.search);
    }
  }
  for (const button of buttons) {
    button.addEventListener('click', () => showPanel(active === button ? undefined : button));
  }
  function checkHash() {
    if (location.hash === '#commissions') showPanel(commissions);
    else if (active === commissions) showPanel();
  }
  checkHash();
  addEventListener('hashchange', checkHash);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && active) {
      active.focus();
      showPanel();
    }
  });

  const covers = document.querySelector('.lt-grid');
  if (covers && !reducedMotion.matches) {
    covers.classList.add('fade-in');
    covers.querySelectorAll('.lt-cover img').forEach((img) => {
      const done = () => img.classList.add('is-loaded');
      if (img.complete) done();
      else {
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      }
    });
  }

  /* =========================
     PORTFOLIO PLAYER
     ========================= */
  (function () {
    if (!TRACKS.length) return;

    const audio = byId('mwAudio');
    const titleEl = byId('mwTitle');
    const ptagsEl = byId('mwPtags');
    const infoEl = titleEl.closest('.mw-info');
    const seekEl = byId('mwSeek');
    const curEl = byId('mwCur');
    const durEl = byId('mwDur');
    const playBtn = byId('mwPlay');
    const prevBtn = byId('mwPrev');
    const nextBtn = byId('mwNext');
    const chipsEl = byId('mwChips');
    const listEl = byId('mwList');

    let currentIdx = 0;
    const wave = seekEl.parentElement;
    let pendingCopy = null;
    let playbackFailed = false;
    const selectedTags = new Set();
    const trackIndexes = TRACKS.map((_, index) => index);
    const trackRows = [];
    let filtered = trackIndexes;

    const allTags = [...new Set(TRACKS.flatMap((t) => t.tags))].sort();

    function fmt(s) {
      if (!isFinite(s) || s < 0) return '0:00';
      const m = Math.floor(s / 60);
      const sec = Math.floor(s % 60);
      return m + ':' + String(sec).padStart(2, '0');
    }

    // Position of the current track within the filtered list (-1 if filtered out).
    function filteredPos() {
      return filtered.indexOf(currentIdx);
    }

    function showPlayIcon() {
      playBtn.classList.remove('is-playing');
      playBtn.setAttribute('aria-label', 'Play');
    }

    function renderChips() {
      // Updating the existing buttons preserves keyboard focus and their fade.
      if (chipsEl.children.length) {
        for (const btn of chipsEl.children) {
          const active = btn.dataset.tag ? selectedTags.has(btn.dataset.tag) : selectedTags.size === 0;
          btn.classList.toggle('active', active);
          btn.setAttribute('aria-pressed', String(active));
        }
        return;
      }
      chipsEl.innerHTML = '';
      const allBtn = document.createElement('button');
      allBtn.className = 'pill' + (selectedTags.size === 0 ? ' active' : '');
      allBtn.textContent = 'All';
      allBtn.setAttribute('aria-pressed', 'true');
      allBtn.addEventListener('click', () => {
        if (!selectedTags.size) return;
        selectedTags.clear();
        applyFilter();
      });
      chipsEl.appendChild(allBtn);
      allTags.forEach((tag) => {
        const btn = document.createElement('button');
        btn.className = 'pill' + (selectedTags.has(tag) ? ' active' : '');
        btn.textContent = tag;
        btn.dataset.tag = tag;
        btn.setAttribute('aria-pressed', 'false');
        btn.addEventListener('click', () => {
          if (selectedTags.has(tag)) selectedTags.delete(tag);
          else selectedTags.add(tag);
          applyFilter();
        });
        chipsEl.appendChild(btn);
      });
    }

    function applyFilter() {
      const tags = [...selectedTags];
      filtered = tags.length === 0
        ? trackIndexes
        : trackIndexes.filter((index) => tags.every((tag) => TRACKS[index].tags.includes(tag)));
      renderChips();
      renderList();
    }

    function trackRow(index) {
      if (trackRows[index]) return trackRows[index];
      const track = TRACKS[index];
      const row = document.createElement('li');
      row.setAttribute('role', 'option');
      row.dataset.idx = String(index);
      row.innerHTML = `
        <div class="mw-item-info">
          <div class="mw-item-title">${escapeHTML(track.title)}</div>
          <div class="mw-item-meta">${escapeHTML(track.tags.join(' · '))}</div>
        </div>
        ${track.duration ? `<span class="mw-item-dur">${escapeHTML(track.duration)}</span>` : ''}
      `;
      trackRows[index] = row;
      return row;
    }

    function renderList() {
      if (!filtered.length) {
        const li = document.createElement('li');
        li.className = 'mw-empty';
        li.textContent = 'No tracks match the selected tags.';
        listEl.replaceChildren(li);
        return;
      }
      const tabStop = filtered.includes(currentIdx) ? currentIdx : filtered[0];
      const rows = document.createDocumentFragment();
      filtered.forEach((idx) => {
        const row = trackRow(idx);
        row.setAttribute('aria-selected', String(idx === currentIdx));
        row.tabIndex = idx === tabStop ? 0 : -1;
        rows.appendChild(row);
      });
      listEl.replaceChildren(rows);
    }

    listEl.addEventListener('click', (e) => {
      const row = e.target.closest('[data-idx]');
      if (row) play(Number(row.dataset.idx));
    });

    listEl.addEventListener('keydown', (e) => {
      const row = e.target.closest('[data-idx]');
      if (!row) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        play(Number(row.dataset.idx));
        return;
      }
      const target = e.key === 'ArrowDown' ? row.nextElementSibling || row
        : e.key === 'ArrowUp' ? row.previousElementSibling || row
        : e.key === 'Home' ? listEl.firstElementChild
        : e.key === 'End' ? listEl.lastElementChild : null;
      if (!target) return;
      e.preventDefault();
      row.tabIndex = -1;
      target.tabIndex = 0;
      target.focus();
    });

    /* Selecting a track used to call renderList(), which rebuilt every row from
       scratch. That destroyed and recreated the element whose highlight was
       meant to move, so the `background` transition on it could never run: the
       selection blinked from one row to another. Moving the attribute on the
       existing rows is both cheaper and the only way it can animate. */
    function syncSelection() {
      const focused = document.activeElement;
      const tabStop = focused?.parentElement === listEl ? Number(focused.dataset.idx) : currentIdx;
      let activeRow = null;
      for (const li of listEl.children) {
        if (li.dataset.idx === undefined) continue;   // the .mw-empty placeholder
        const idx = Number(li.dataset.idx);
        const selected = String(idx === currentIdx);
        if (li.getAttribute('aria-selected') !== selected) li.setAttribute('aria-selected', selected);
        const nextTabIndex = idx === tabStop ? 0 : -1;
        if (li.tabIndex !== nextTabIndex) li.tabIndex = nextTabIndex;
        if (idx === currentIdx) activeRow = li;
      }
      return activeRow;
    }

    function revealTrack(row) {
      const listTop = listEl.getBoundingClientRect().top + listEl.clientTop;
      const listBottom = listTop + listEl.clientHeight;
      const { top, bottom } = row.getBoundingClientRect();
      if (top < listTop) listEl.scrollBy({ top: top - listTop, behavior: scrollBehavior() });
      else if (bottom > listBottom) listEl.scrollBy({ top: bottom - listBottom, behavior: scrollBehavior() });
    }

    function paintTrackCopy(track) {
      titleEl.textContent = track.title;
      ptagsEl.innerHTML = track.tags.map((t) => `<span class="mw-ptag">${escapeHTML(t)}</span>`).join('');
    }

    /* Title and tags share one exit beat, swap while hidden, then fade back in.
       transitionend supplies the handoff instead of a timer, and repeated track
       changes only replace pendingCopy so the in-flight fade stays reversible. */
    function swapTrackCopy(track) {
      pendingCopy = track;
      // A skip just as the old fade ends can arrive while the copy is still
      // transparent. Swap immediately if there's no opacity left to animate.
      if (document.hidden || getComputedStyle(titleEl).opacity === '0') finishTrackCopy();
      else infoEl.classList.add('is-copy-swapping');
    }

    function finishTrackCopy() {
      const next = pendingCopy;
      pendingCopy = null;
      if (next) paintTrackCopy(next);
      infoEl.classList.remove('is-copy-swapping');
    }

    function settleTrackCopy(e) {
      if (e.propertyName === 'opacity' && pendingCopy) finishTrackCopy();
    }
    titleEl.addEventListener('transitionend', settleTrackCopy);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (pendingCopy) finishTrackCopy();
      } else {
        syncPosition(false);
      }
    });

    function showPlaybackError() {
      playbackFailed = true;
      finishTrackCopy();
      titleEl.textContent = 'Unable to play this track';
      showPlayIcon();
    }

    function startPlayback() {
      const source = audio.src;
      audio.play().catch((error) => {
        if (error.name !== 'AbortError' && audio.src === source) showPlaybackError();
      });
    }

    function play(idx) {
      const track = TRACKS[idx];
      if (!track) return;
      const changed = idx !== currentIdx;
      currentIdx = idx;
      setWave();
      audio.src = track.src;
      if (playbackFailed) paintTrackCopy(track);
      else if (changed) swapTrackCopy(track);
      playbackFailed = false;
      startPlayback();
      seekEl.value = 0;
      seekEl.setAttribute('aria-valuetext', '0:00');
      /* Drop the previous track's scale with it. `max` used to survive the
         change and only be replaced once the new metadata arrived, so a drag in
         that window mapped the thumb against the wrong song's length: measured
         switching tracks, `max` stayed on the first loaded duration for every
         track after it. A zero range simply cannot be dragged, which is the
         truth until the media reports a length. */
      seekEl.max = 0;
      setPct('0%', false);   // a new track restarts the fill, it doesn't rewind it
      curEl.textContent = '0:00';
      durEl.textContent = track.duration || '0:00';
      const active = syncSelection();
      // Auto-advance can reveal the next row without moving the whole page.
      if (active) revealTrack(active);
    }

    /* `timeupdate` only fires about four times a second, so writing --pct
       straight from it steps the fill in quarter-second jumps. The CSS glides
       between values instead (see .mw-seek); this suppresses that glide for
       jumps that aren't playback progress, where interpolating would just look
       like lag: track changes, and the user dragging the scrubber. */
    let scrubbing = false;

    function setPct(pct, glide) {
      // Dragging already disables the transition for the whole gesture, so
      // each pointer event can write directly without a synchronous reflow.
      if (!scrubbing && !glide) {
        seekEl.classList.add('mw-seek--jump');
        wave.style.setProperty('--time', pct);
        void seekEl.offsetWidth;   // land the value before the transition returns
        seekEl.classList.remove('mw-seek--jump');
        return;
      }
      wave.style.setProperty('--time', pct);
    }

    /* The scrubber's scale is the media's duration, and the media is allowed to
       revise it. An MP3's length is derived from its header and refined as the
       file decodes, so the browser reports one number at `loadedmetadata` and
       may correct it later through `durationchange`. Listening only to the
       first event left the bar scaled to a stale value on exactly the tracks
       where it got corrected: the fill reached the end before the song did, or
       never arrived at all. Both events run the same sync now. */
    function syncDuration() {
      const total = audio.duration;
      if (!isFinite(total) || total <= 0 || Number(seekEl.max) === total) return;
      seekEl.max = total;
      durEl.textContent = fmt(total);
      if (!scrubbing) setPct(Math.min(100, audio.currentTime / total * 100) + '%', false);
    }
    audio.addEventListener('loadedmetadata', syncDuration);
    audio.addEventListener('durationchange', syncDuration);

    function syncPosition(glide) {
      const total = audio.duration;
      if (!isFinite(total) || total <= 0) return;
      if (!scrubbing) {
        seekEl.value = audio.currentTime;
        // A revised duration can leave currentTime slightly past the end.
        setPct(Math.min(100, audio.currentTime / total * 100) + '%', glide);
      }
      const time = fmt(audio.currentTime);
      if (curEl.textContent !== time) {
        curEl.textContent = time;
        seekEl.setAttribute('aria-valuetext', time);
      }
    }

    // Audio can keep playing with the controls off screen.
    let inView = true;
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        if (inView) syncPosition(false);
      }).observe(wave);
    }
    audio.addEventListener('timeupdate', () => {
      if (inView && !document.hidden) syncPosition(true);
    });

    audio.addEventListener('play', () => {
      playBtn.classList.add('is-playing');
      playBtn.setAttribute('aria-label', 'Pause');
    });

    audio.addEventListener('pause', showPlayIcon);
    audio.addEventListener('error', showPlaybackError);

    audio.addEventListener('ended', () => {
      const i = filteredPos();
      if (i >= 0 && i + 1 < filtered.length) play(filtered[i + 1]);
      else showPlayIcon();
    });

    /* While the thumb is being dragged the fill has to track the pointer exactly,
       so the glide is off for the duration of the gesture rather than per event.
       `change` fires at the end of a drag; pointerup covers releasing outside. */
    const endScrub = () => {
      if (!scrubbing) return;
      scrubbing = false;
      seekEl.classList.remove('is-scrubbing');
      seekEl.value = audio.currentTime;
    };
    seekEl.addEventListener('pointerdown', () => {
      scrubbing = true;
      seekEl.classList.add('is-scrubbing');
    });
    seekEl.addEventListener('change', endScrub);
    document.addEventListener('pointerup', endScrub);
    document.addEventListener('pointercancel', endScrub);

    seekEl.addEventListener('input', () => {
      // The first track can be cued before playback without fetching the MP3.
      const total = Number(seekEl.max);
      if (!total) return;
      audio.currentTime = Number(seekEl.value);
      curEl.textContent = fmt(audio.currentTime);
      seekEl.setAttribute('aria-valuetext', fmt(Number(seekEl.value)));
      setPct((seekEl.value / total * 100) + '%', false);
    });

    playBtn.addEventListener('click', () => {

      if (playbackFailed) play(currentIdx);
      else if (audio.paused) startPlayback();
      else audio.pause();
    });

    prevBtn.addEventListener('click', () => {
      if (audio.currentTime > 3) { audio.currentTime = 0; return; }
      const i = filteredPos();
      if (i > 0) play(filtered[i - 1]);
    });

    nextBtn.addEventListener('click', () => {
      const i = filteredPos();
      // If a filter hides the current track, Next starts the visible list.
      if (i + 1 < filtered.length) play(filtered[i + 1]);
    });

    function setWave() {
      const file = TRACKS[currentIdx].wave;
      wave.style.setProperty('--wave', file ? `url("/home/peaks/${file}")` : 'linear-gradient(transparent 46%, black 46% 54%, transparent 54%)');
    }
    setWave();
    audio.src = TRACKS[0].src;
    paintTrackCopy(TRACKS[0]);
    durEl.textContent = TRACKS[0].duration || '0:00';
    seekEl.max = durEl.textContent.split(':').reduce((n, s) => n * 60 + Number(s), 0);
    byId('mwCount').textContent = TRACKS.length + ' tracks';
    renderChips();
    renderList();
  }());

}());
