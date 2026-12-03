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
  const aboutToggle = document.getElementById('aboutToggle');
  const aboutPanel = document.getElementById('aboutPanel');
  const comm = document.getElementById('commissions');

  // The bio stays closed on load so the latest releases are what the page
  // leads with. Closed, the panel is inert as well as hidden from view.
  const portraitVisible = matchMedia('(min-width: 641px)');
  function loadPortrait() {
    if (portraitVisible.matches) {
      aboutPanel.querySelectorAll('source[data-srcset]').forEach((source) => {
        source.srcset = source.dataset.srcset;
        source.removeAttribute('data-srcset');
      });
      aboutPanel.querySelectorAll('img[data-src]').forEach((img) => {
        img.src = img.dataset.src;
        img.removeAttribute('data-src');
      });
    }
  }
  portraitVisible.addEventListener('change', () => {
    if (aboutToggle && aboutToggle.getAttribute('aria-expanded') === 'true') loadPortrait();
  });
  function setAbout(open) {
    if (open) loadPortrait();
    aboutToggle.setAttribute('aria-expanded', String(open));
    aboutPanel.classList.toggle('is-open', open);
    aboutPanel.inert = !open;
  }
  if (aboutToggle && aboutPanel) {
    aboutToggle.addEventListener('click', () => setAbout(aboutToggle.getAttribute('aria-expanded') !== 'true'));
  }

  // The hero's Commissions button opens the card and brings it into view, and
  // a shared /#commissions link arrives with it already open.
  const jump = document.getElementById('commJump');
  if (jump && comm) {
    jump.addEventListener('click', (e) => {
      e.preventDefault();
      comm.open = true;
      comm.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
      comm.querySelector('summary').focus({ preventScroll: true });
      history.replaceState(null, '', '#commissions');
    });
  }
  function openLinkedCommissions() {
    if (comm && location.hash === '#commissions') comm.open = true;
  }
  openLinkedCommissions();
  addEventListener('hashchange', openLinkedCommissions);

  // Covers fade in as they load rather than popping in. Opted into here, so
  // without the script they simply show.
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
    if (typeof TRACKS === 'undefined' || !TRACKS.length) return;

    const audio = document.getElementById('mwAudio');
    const titleEl = document.getElementById('mwTitle');
    const ptagsEl = document.getElementById('mwPtags');
    const infoEl = titleEl.closest('.mw-info');
    const seekEl = document.getElementById('mwSeek');
    const curEl = document.getElementById('mwCur');
    const durEl = document.getElementById('mwDur');
    const playBtn = document.getElementById('mwPlay');
    const prevBtn = document.getElementById('mwPrev');
    const nextBtn = document.getElementById('mwNext');
    const chipsEl = document.getElementById('mwChips');
    const listEl = document.getElementById('mwList');

    let currentIdx = -1;
    let pendingCopy = null;
    let playbackFailed = false;
    const selectedTags = new Set();
    const trackIndexes = TRACKS.map((_, index) => index);
    const trackRows = [];
    let filtered = trackIndexes;

    const allTags = [...new Set(TRACKS.flatMap((t) => t.tags))].sort();

    /* One SVG with two paths that morph between the triangle's halves and the
       two pause bars; the shapes themselves live in home.css so the whole
       transition is declarative. Replacing innerHTML on every press, as this
       once did, swapped the element out from under the interaction: nothing can
       animate across a element that no longer exists, and the pressed state got
       thrown away mid-click. */
    playBtn.innerHTML =
      '<svg class="mw-ic" width="32" height="32" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
        '<path class="mw-ic-a"/><path class="mw-ic-b"/>' +
      '</svg>';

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
      if (scrubbing) {
        seekEl.style.setProperty('--pct', pct);
        return;
      }
      if (!glide) {
        seekEl.classList.add('mw-seek--jump');
        seekEl.style.setProperty('--pct', pct);
        void seekEl.offsetWidth;   // land the value before the transition returns
        seekEl.classList.remove('mw-seek--jump');
        return;
      }
      seekEl.style.setProperty('--pct', pct);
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

    audio.addEventListener('timeupdate', () => {
      if (!document.hidden) syncPosition(true);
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
      const total = audio.duration;
      // There is nothing to seek into until the media reports a length, and
      // writing currentTime before then only acts on whatever the last track
      // left behind.
      if (!isFinite(total) || total <= 0) return;
      audio.currentTime = seekEl.value;
      seekEl.setAttribute('aria-valuetext', fmt(Number(seekEl.value)));
      setPct((seekEl.value / total * 100) + '%', false);
    });

    playBtn.addEventListener('click', () => {
      if (currentIdx === -1) {
        if (filtered.length) play(filtered[0]);
        return;
      }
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

    renderChips();
    renderList();
  }());

}());
