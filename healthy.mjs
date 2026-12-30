// The same talks as in the other dashboards. What is watched and saved is kept apart for this one.
export const HEALTHY_FEED = [
  { id: 'Fi1wkUczuyk', title: 'FINANCIAL STATEMENTS: all the basics in 8 MINS!', author: 'Accounting Stuff' },
  {
    id: 'GCu97AQMtJI',
    title: 'Perfect Pitch Training | Imprint Notes In Your Brain | Absolute Pitch',
    author: 'Jacobs Vocal Academy',
  },
  {
    id: 'ZWS_7BqKb7A',
    title: 'How to Argue Like a Lawyer (and WIN) with 4-Step Formula',
    author: 'Matthew Harris Law, PLLC',
  },
  { id: 'xuCn8ux2gbs', title: 'history of the entire world, i guess', author: 'bill wurtz' },
  { id: 'X47Whg8H1rk', title: 'how to easily enter flow state in 2 minutes.', author: 'riskambition' },
  { id: 'o7TcCr3uRkg', title: 'Are You Willing to Pay the Price of Greatness?', author: 'bridges' },
  {
    id: 'eHJnEHyyN1Y',
    title: '6 Tips on Being a Successful Entrepreneur | John Mullins | TED',
    author: 'TED',
  },
  { id: 'vuiJp0iR0-w', title: 'I Know I Will Succeed.', author: 'Willspire' },
  { id: '8-vXMo9o7pI', title: 'Why Every Great Character Must Break First', author: 'Final Somow' },
  { id: 'BLl3xREFEsY', title: 'The fear of being average', author: 'Verse Creates' },
  { id: 'V_Z8XoPVDBg', title: 'The Power of Delusional Self Belief', author: 'Modern Ideas' },
  { id: 'FmVbFhsmzcw', title: 'The Pursuit of Perfection', author: 'imdanjo' },
  { id: '7Pq-S557XQU', title: 'What Happened to Horses Is Happening to Us', author: 'CGP Grey' },
  { id: 'IJhgZBn-LHg', title: 'How Earth Moves', author: 'Vsauce' },
  { id: 'Du2lkZ_cux8', title: 'The Secret Behind Weirdly Addictive Apps', author: 'Tim Gabe' },
  {
    id: 'heh5XLwZVOY',
    title: '9 Stoic Rules For A Better Life (From Marcus Aurelius)',
    author: 'Daily Stoic',
  },
  { id: 'OmyfB513E1s', title: 'A notebook to save you from infinite scrolling.', author: 'Reysu' },
];

const STORAGE_KEY = 'tradingbot.healthy.v1';
export const SEEN_AFTER_MS = 4000;
const validId = (id) => typeof id === 'string' && /^[\w-]{11}$/.test(id);
const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const thumbnail = (id) =>
  `<img loading="lazy" src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="" referrerpolicy="no-referrer">`;
const tabs = { feed: 'Feed', saved: 'Saved', collections: 'Collections', history: 'History' };

export function youtubeId(input) {
  const text = String(input ?? '').trim();
  if (validId(text)) return text;
  try {
    const url = new URL(text);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    const host = url.hostname.replace(/^(www|m)\./, '');
    const path = url.pathname.split('/').filter(Boolean);
    if (host === 'youtu.be') return validId(path[0]) ? path[0] : null;
    if (!['youtube.com', 'youtube-nocookie.com'].includes(host)) return null;
    const id =
      path[0] === 'watch'
        ? url.searchParams.get('v')
        : ['shorts', 'live', 'embed'].includes(path[0])
          ? path[1]
          : null;
    return validId(id) ? id : null;
  } catch {
    return null;
  }
}

export function feedOf(list, seen, position) {
  const remaining = list.filter((video) => !seen[video.id]);
  const at = remaining.findIndex((video) => video.id === position);
  return at <= 0 ? remaining : [...remaining.slice(at), ...remaining.slice(0, at)];
}

function restore() {
  const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  return {
    tab: Object.hasOwn(tabs, data.tab) ? data.tab : 'feed',
    saved: Array.isArray(data.saved) ? data.saved.filter(validId) : [],
    custom: Array.isArray(data.custom) ? data.custom.filter((video) => validId(video?.id)) : [],
    position: data.position,
    seen: Object.fromEntries(
      Object.entries(data.seen || {}).filter(([id, at]) => validId(id) && Number.isFinite(at)),
    ),
    collections: new Map(Object.entries(data.collections || {}).filter(([, ids]) => Array.isArray(ids))),
    notes: Object.fromEntries(Object.entries(data.notes || {}).filter(([id]) => validId(id))),
  };
}

const icons = {
  add: 'M12 5v14M5 12h14',
  save: 'M12 21 3.7 12.6C-1 7.3 6.4.2 12 6c5.6-5.8 13 1.3 8.3 6.6Z',
  collect: 'M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-4-7 4z',
  note: 'M15 5 19 9M3 21l5-1L21 7l-4-4L4 16Z',
  play: 'M8 5v14l11-7z',
  prev: 'm6 15 6-6 6 6',
  next: 'm6 9 6 6 6-6',
};
const icon = (name) =>
  `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;

export function mount(root) {
  const controller = new AbortController();
  const { signal } = controller;
  let state,
    readError = false;
  try {
    state = restore();
  } catch {
    readError = true;
    state = { tab: 'feed', saved: [], custom: [], seen: {}, notes: {}, collections: new Map() };
  }
  root.innerHTML = `<div class="heading"><h1>Healthy</h1><button class="btn" data-action="add">${icon('add')} Add video</button></div>
    <div class="tb-healthy">
      <div class="x-tabs" role="group" aria-label="Healthy sections"></div>
      <p role="alert" class="x-error"></p>
      <div class="hl-content"></div>
      <dialog class="x-dialog" aria-labelledby="hl-title"></dialog>
    </div>`;
  const $ = (selector) => root.querySelector(selector);
  const dialog = $('.x-dialog'),
    content = $('.hl-content');
  const save = () => {
    if (readError) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ ...state, collections: Object.fromEntries(state.collections) }),
      );
      $('.x-error').textContent = '';
    } catch {
      $('.x-error').textContent = 'Browser storage failed. Your latest changes may be lost on reload.';
    }
  };
  if (readError)
    $('.x-error').textContent = 'Browser storage unavailable. Changes will last only while this tab is open.';
  const videos = () => [...state.custom, ...HEALTHY_FEED];
  const get = (id) => videos().find((v) => v.id === id);
  const names = (id) =>
    Array.from(state.collections)
      .filter(([, ids]) => ids.includes(id))
      .map(([name]) => name);
  const controls = (id) => {
    const saved = state.saved.includes(id),
      labels = names(id),
      note = state.notes[id];
    return `<div class="hl-actions">
      <button data-action="save" aria-pressed="${saved}">${icon('save')}${saved ? 'Saved' : 'Save'}</button>
      <button data-action="collect" aria-pressed="${!!labels.length}">${icon('collect')}Collect</button>
      <button data-action="note" aria-label="${note ? 'Edit note' : 'Add note'}" aria-pressed="${!!note}">${icon('note')}Note</button>
      </div>${labels.length ? `<div class="hl-labels">${labels.map((name) => `<span>${escape(name)}</span>`).join('')}</div>` : ''}
      ${note ? `<p class="hl-note">${escape(note)}</p>` : ''}`;
  };
  const card = (video) => `<article class="panel hl-card" data-id="${video.id}">
      <div class="hl-screen">
        <button data-action="play" aria-label="Play ${escape(video.title)}">${thumbnail(video.id)}<span>${icon('play')}</span></button>
      </div><div class="hl-body">
      <h2>${escape(video.title)}</h2><span class="muted">${escape(video.author || 'YouTube')}</span>
      <div class="hl-controls">${controls(video.id)}</div></div></article>`;

  function row(video, collection = null) {
    const { id, title, author } = video;
    const detail =
      state.tab === 'history'
        ? new Date(state.seen[id]).toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          })
        : '';
    return `<article class="hl-row" data-id="${id}">
        <button class="hl-jump" data-action="open">${thumbnail(id)}
          <span><b>${escape(title)}</b><small>${escape(author || 'YouTube')}${detail ? ' · ' + detail : ''}</small></span></button>
        ${state.notes[id] ? `<p class="hl-note">${escape(state.notes[id])}</p>` : ''}
        <div class="hl-actions">
          <button data-action="open">${icon('play')} Play</button>
          ${state.tab === 'history' ? '<button data-action="again">Return to feed</button>' : ''}
          ${state.tab === 'saved' ? '<button data-action="save">Unsave</button>' : ''}
          ${collection === null ? '' : `<button data-action="remove" data-name="${escape(collection)}">Remove</button>`}
          <button data-action="note">${state.notes[id] ? 'Edit note' : 'Add note'}</button>
        </div></article>`;
  }

  let active, observer, timer, current, cards;
  const stop = () => {
    clearTimeout(timer);
    if (active) {
      active.querySelector('iframe')?.remove();
      active.querySelector('[data-action="play"]').hidden = false;
      active = null;
    }
  };
  const activate = (article) => {
    stop();
    active = article;
    const { id } = article.dataset;
    const player = document.createElement('iframe');
    player.src = `https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1&autoplay=1`;
    player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    player.allowFullscreen = true;
    player.title = get(id).title;
    player.referrerPolicy = 'strict-origin-when-cross-origin';
    article.querySelector('[data-action="play"]').hidden = true;
    article.querySelector('.hl-screen').append(player);
    state.position = id;
    save();
    timer = setTimeout(() => {
      if (active !== article || document.hidden) return;
      state.seen[id] = Date.now();
      save();
    }, SEEN_AFTER_MS);
  };
  function setCurrent(index) {
    current = index;
    const { id } = cards[index].dataset;
    if (state.position !== id) {
      state.position = id;
      save();
    }
    $('.hl-step').textContent = `${index + 1} / ${cards.length}`;
    $('[data-action="prev"]').disabled = index === 0;
    $('[data-action="next"]').disabled = index === cards.length - 1;
    $('.hl-upnext').innerHTML =
      cards
        .slice(index + 1, index + 5)
        .map((el) => {
          const v = get(el.dataset.id);
          return `<button class="hl-jump" data-action="jump" data-id="${v.id}">${thumbnail(v.id)}
        <span><b>${escape(v.title)}</b><small>${escape(v.author || 'YouTube')}</small></span></button>`;
        })
        .join('') || '<p class="muted">Last talk in your feed.</p>';
  }

  const draw = () => {
    observer?.disconnect();
    stop();
    $('.x-tabs').innerHTML = Object.entries(tabs)
      .map(
        ([key, label]) =>
          `<button data-action="tab" data-tab="${key}" aria-pressed="${state.tab === key}">${label}</button>`,
      )
      .join('');
    const empty = (msg) => `<div class="panel x-empty">${msg}</div>`;
    if (state.tab === 'feed') {
      const list = feedOf(videos(), state.seen, state.position);
      if (!list.length) {
        content.innerHTML = empty(
          '<b>You’ve reached the end.</b><p>All your talks are in History. Return any talk to the feed to watch it again.</p><button class="btn" data-action="history">View history</button>',
        );
        return;
      }
      content.innerHTML = `<div class="hl-grid">
        <div class="hl-feed" tabindex="0" role="region" aria-label="Video feed">${list.map(card).join('')}</div>
        <aside><div class="hl-nav"><h2>Up next</h2><span class="hl-step muted"></span>
          <button class="btn" aria-label="Previous video" data-action="prev">${icon('prev')}</button>
          <button class="btn" aria-label="Next video" data-action="next">${icon('next')}</button></div>
          <div class="hl-upnext"></div></aside></div>`;
      cards = [...content.querySelectorAll('.hl-card')];
      setCurrent(0);
      if ('IntersectionObserver' in window) {
        observer = new IntersectionObserver(
          (entries) => {
            if (signal.aborted || state.tab !== 'feed') return;
            const feed = $('.hl-feed');
            if (!feed) return;
            for (const entry of entries) {
              if (entry.intersectionRatio < 0.1 && active === entry.target) stop();
            }
            // On phones two talks can be visible. Keep the upper one until its
            // midpoint passes the top edge, except when reaching the end.
            const atEnd = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 2;
            const index = atEnd
              ? cards.length - 1
              : cards.findIndex((card) => card.offsetTop + card.offsetHeight / 2 > feed.scrollTop);
            if (index >= 0 && index !== current) setCurrent(index);
          },
          { root: $('.hl-feed'), threshold: [0.1, 0.51] },
        );
        cards.forEach((c) => observer.observe(c));
      }
    } else if (state.tab === 'collections') {
      const groups = [...state.collections].sort(([a], [b]) => a.localeCompare(b));
      content.innerHTML = groups.length
        ? groups
            .map(
              ([name, ids]) =>
                `<details open class="panel hl-list"><summary>${escape(name)} <span class="muted">(${ids.length})</span></summary>
        ${ids
          .map(get)
          .filter(Boolean)
          .map((v) => row(v, name))
          .join('')}</details>`,
            )
            .join('')
        : empty('<b>No collections yet.</b><p>Choose Collect on a video to start one.</p>');
    } else {
      const saved = state.tab === 'saved';
      const ids = saved ? state.saved : Object.keys(state.seen).sort((a, b) => state.seen[b] - state.seen[a]);
      const list = ids.map(get).filter(Boolean);
      content.innerHTML = list.length
        ? `<div class="panel hl-list">${list.map((v) => row(v)).join('')}</div>`
        : empty(
            saved
              ? '<b>No saved videos yet.</b><p>Choose Save on a talk to keep it here.</p>'
              : '<b>No watch history yet.</b><p>Videos move here four seconds after you open the player.</p>',
          );
    }
  };
  const edit = (action, id) => {
    const add = action === 'add',
      note = action === 'note';
    const fields = add
      ? `<label>YouTube link<input name="url" required placeholder="https://youtu.be/…" autocomplete="off"></label>
      <label>Title (optional)<input name="title" maxlength="120"></label>`
      : note
        ? `<label>Note<textarea name="note" maxlength="1000" rows="5" placeholder="What will you take away?">${escape(state.notes[id])}</textarea></label>`
        : `<label>Collection name<input name="collection" list="hl-names" maxlength="40" required placeholder="Choose or create a collection"></label>
       <datalist id="hl-names">${[...state.collections.keys()].map((n) => `<option value="${escape(n)}"></option>`).join('')}</datalist>`;
    dialog.innerHTML = `<form><h2 id="hl-title">${add ? 'Add video' : note ? 'Video note' : 'Add to collection'}</h2>${fields}
        <div class="x-error" role="alert"></div><footer><button type="button" data-action="cancel" class="btn">Cancel</button>
        <button class="btn primary">${add ? 'Add to feed' : 'Save'}</button></footer></form>`;
    const form = dialog.querySelector('form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = new FormData(form);
      const error = form.querySelector('.x-error');
      if (add) {
        const videoId = youtubeId(data.get('url'));
        if (!videoId) {
          error.textContent = 'Enter a valid YouTube link or video ID.';
          return;
        }
        if (!get(videoId))
          state.custom.unshift({ id: videoId, title: data.get('title').trim() || 'YouTube video' });
        state.tab = 'feed';
        state.position = videoId;
        delete state.seen[videoId];
      } else if (note) {
        const value = data.get('note').trim();
        if (value) state.notes[id] = value;
        else delete state.notes[id];
      } else {
        const name = data.get('collection').trim();
        if (!name) {
          error.textContent = 'Enter a collection name.';
          return;
        }
        const items = state.collections.get(name) || [];
        if (!items.includes(id)) state.collections.set(name, [...items, id]);
      }
      dialog.close();
      save();
      if (add || state.tab !== 'feed') draw();
      else {
        const parent = $(`.hl-card[data-id="${id}"] .hl-controls`);
        parent.innerHTML = controls(id);
        parent.querySelector(`[data-action="${action}"]`).focus({ preventScroll: true });
      }
    });
    dialog.showModal();
  };
  root.addEventListener(
    'click',
    (event) => {
      const button = event.target.closest('button[data-action]');
      if (!button) return;
      const { action, tab, name } = button.dataset;
      const id = button.closest('[data-id]')?.dataset.id;
      if (action === 'play') {
        const article = button.closest('.hl-card');
        if (cards[current] !== article) {
          $('.hl-feed').scrollTop = article.offsetTop;
          setCurrent(cards.indexOf(article));
        }
        return activate(article);
      }
      if (action === 'cancel') return dialog.close();
      if (['collect', 'note', 'add'].includes(action)) return edit(action, id);
      if (['jump', 'prev', 'next'].includes(action)) {
        const index =
          action === 'jump'
            ? cards.findIndex((c) => c.dataset.id === id)
            : current + (action === 'prev' ? -1 : 1);
        if (!cards[index]) return;
        stop();
        const feed = $('.hl-feed');
        feed.scrollTop = cards[index].offsetTop;
        setCurrent(index);
        cards[index].querySelector('button').focus({ preventScroll: true });
        return;
      }
      if (action === 'tab') state.tab = tab;
      if (action === 'history') state.tab = 'history';
      if (action === 'again' || action === 'open') {
        delete state.seen[id];
        state.position = id;
        if (action === 'open') state.tab = 'feed';
      }
      if (action === 'save') {
        state.saved = state.saved.includes(id) ? state.saved.filter((x) => x !== id) : [id, ...state.saved];
        if (state.tab === 'feed') {
          save();
          const parent = button.closest('.hl-controls');
          parent.innerHTML = controls(id);
          parent.querySelector('button').focus({ preventScroll: true });
          return;
        }
      }
      if (action === 'remove') {
        const ids = state.collections.get(name).filter((v) => v !== id);
        if (ids.length) state.collections.set(name, ids);
        else state.collections.delete(name);
      }
      save();
      draw();
      if (action === 'open') activate(cards[0]);
      if (action === 'tab') $(`[data-tab="${tab}"]`).focus({ preventScroll: true });
    },
    { signal },
  );
  draw();
  return () => {
    controller.abort();
    observer?.disconnect();
    stop();
    dialog.close();
  };
}
