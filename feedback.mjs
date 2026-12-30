// Feedback and attachments remain on this browser's origin. No outbound requests.
const DB_NAME = 'tradingbot-feedback';
const STORE = 'items';
const TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
];
const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onblocked = () => reject(new Error('Close other dashboard tabs and reload to enable feedback.'));
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

function query(db, item) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, item ? 'readwrite' : 'readonly');
    const store = tx.objectStore(STORE);
    const request = item ? store.put(item) : store.getAll();
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}

// WebKit can reject a File in a private context while still allowing binary data.
async function storeItem(db, item) {
  try {
    return await query(db, item);
  } catch (failure) {
    if (!item.file || !['UnknownError', 'DataCloneError'].includes(failure?.name)) throw failure;
    const { name, type } = item.file;
    const data = await item.file.arrayBuffer();
    return query(db, { ...item, file: { name, type, data } });
  }
}
function unpack(item) {
  const file = item.file;
  if (file?.data instanceof ArrayBuffer) {
    item.file = new File([file.data], file.name, { type: file.type });
  }
  return item;
}

export function filterItems(items, filter, queryText) {
  const search = queryText.trim().toLowerCase();
  return items
    .filter((item) => {
      const status = item.archived ? 'archived' : item.fixed ? 'fixed' : 'open';
      if (status !== filter) return false;
      return [item.text, item.note, item.file?.name].some((s) =>
        String(s ?? '')
          .toLowerCase()
          .includes(search),
      );
    })
    .sort((a, b) => b.updated - a.updated);
}

const clipIcon =
  '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M20 12 11 21c-5 5-13-2-8-8L13 3c4-4 10 2 6 6l-9 9c-2 2-5-1-3-3l8-8"/></svg>';
const check =
  '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>';
const labels = { open: 'Open', fixed: 'Fixed', archived: 'Archived' };
let draft = null; // what was being written when another page was opened

export function mount(root) {
  root.innerHTML = `<div class="heading"><h1>Feedback</h1><span class="muted">Stored in this browser</span></div>
    <div class="tb-feedback">
      <div class="fb-grid">
        <form class="panel fb-form">
          <fieldset disabled>
            <h2>New feedback</h2>
            <textarea id="fb-text" rows="5" aria-label="Feedback text" placeholder="What should be better?"></textarea>
            <label class="fb-fix" hidden>Fix note (optional)<textarea id="fb-note" rows="2" placeholder="What changed?"></textarea></label>
            <input id="fb-file" type="file" accept="${TYPES.join(',')},.mov" hidden>
            <button type="button" data-fb="choose" class="fb-drop">${clipIcon}<span><b>Attach an image or video</b><small>Choose a file, drop it here or paste it</small></span></button>
            <div class="fb-preview"></div>
            <div class="fb-submit">
              <button type="button" class="btn" data-fb="cancel" hidden>Cancel</button>
              <button class="btn primary" type="submit">Add feedback</button>
            </div>
          </fieldset>
          <div role="alert" class="x-error"></div>
          <div role="status" class="fb-status muted">Opening local storage…</div>
        </form>
        <div class="fb-inbox">
          <div class="fb-bar">
            <div class="x-tabs" role="group" aria-label="Feedback filters"></div>
            <input type="search" placeholder="Search feedback" aria-label="Search feedback">
          </div>
          <div class="panel fb-results"></div>
        </div>
      </div>
      <dialog class="x-dialog fb-image" aria-label="Attached image">
        <button type="button" class="btn" data-fb="close">Close</button><img alt="Attached image">
      </dialog>
    </div>`;
  const controller = new AbortController();
  const { signal } = controller;
  const $ = (selector) => root.querySelector(selector);
  const form = $('.fb-form'),
    text = $('#fb-text'),
    note = $('#fb-note'),
    input = $('#fb-file');
  const viewer = $('.fb-image'),
    fieldset = form.querySelector('fieldset');
  const results = $('.fb-results'),
    search = $('input[type=search]');
  const status = $('.fb-status'),
    error = $('.x-error'),
    preview = $('.fb-preview');
  const urls = new Set();
  let db,
    rows = [],
    filter = 'open',
    busy = false,
    editing,
    file,
    previewURL;

  const media = (attachment, url, expand) => {
    const label = escape(attachment.name || 'Attachment');
    if (attachment.type.startsWith('video/'))
      return `<video aria-label="${label}" controls playsinline preload="metadata" src="${url}"></video>`;
    const image = `<img loading="lazy" src="${url}" alt="${label}">`;
    return expand
      ? `<button type="button" data-fb="zoom" aria-label="Enlarge ${label}">${image}</button>`
      : image;
  };
  function showFile(next) {
    if (next && (!TYPES.includes(next.type) || !next.size)) {
      error.textContent = 'Choose a nonempty JPG, PNG, WebP, GIF, MP4, WebM or MOV file.';
      return;
    }
    error.textContent = '';
    status.textContent = '';
    if (previewURL) URL.revokeObjectURL(previewURL);
    previewURL = null;
    file = next;
    preview.replaceChildren();
    if (file) {
      previewURL = URL.createObjectURL(file);
      preview.innerHTML = `${media(file, previewURL, false)}
        <div><small>${escape(file.name || 'Attachment')}</small><button type="button" data-fb="remove">Remove</button></div>`;
    }
    $('[data-fb="choose"]').hidden = !!file;
  }

  function edit(item) {
    editing = item;
    text.value = item?.text || '';
    note.value = item?.note || '';
    $('.fb-fix').hidden = !item?.fixed;
    form.querySelector('h2').textContent = item ? 'Edit feedback' : 'New feedback';
    form.querySelector('[type=submit]').textContent = item ? 'Save changes' : 'Add feedback';
    $('[data-fb="cancel"]').hidden = !item;
    showFile(item?.file || null);
    if (item) text.focus();
  }
  if (draft) {
    const { item, words, fix, clip } = draft;
    edit(item);
    text.value = words;
    note.value = fix;
    showFile(clip);
  }
  function release() {
    urls.forEach((url) => URL.revokeObjectURL(url));
    urls.clear();
  }
  function row(item) {
    const time = new Date(item.updated).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
    let attachment = '';
    if (item.file) {
      const url = URL.createObjectURL(item.file);
      urls.add(url);
      attachment = media(item.file, url, true);
    }
    const isEditing = editing && editing.id === item.id;
    const actions = item.archived
      ? '<button data-fb="restore">Restore</button>'
      : '<button data-fb="edit">Edit</button><button data-fb="archive">Archive</button>';
    const toggle = `<button type="button" class="fb-check" data-fb="toggle" aria-label="${item.fixed ? 'Reopen feedback' : 'Mark as fixed'}" aria-pressed="${item.fixed}" ${isEditing || busy ? 'disabled' : ''}>${item.fixed ? check : ''}</button>`;
    return `<article data-id="${escape(item.id)}">
      ${item.archived ? '' : toggle}
      <div class="fb-entry">
        ${item.text ? `<p>${escape(item.text)}</p>` : ''}
        ${item.fixed && item.note ? `<p class="fb-resolution">${escape(item.note)}</p>` : ''}
        ${attachment}
        <div class="fb-actions"><small>${item.archived ? (item.fixed ? 'Fixed · ' : 'Open · ') : ''}${time}</small>
        ${isEditing ? '<small>Editing</small>' : actions}</div>
      </div></article>`;
  }
  function draw() {
    release();
    const matches = filterItems(rows, filter, search.value);
    $('.x-tabs').innerHTML = Object.entries(labels)
      .map(
        ([id, label]) =>
          `<button type="button" data-fb="filter" data-filter="${id}" aria-pressed="${filter === id}">${label} <span>${filterItems(rows, id, '').length}</span></button>`,
      )
      .join('');
    const empty = search.value.trim()
      ? 'No matching feedback'
      : { open: 'No open feedback', fixed: 'No fixes yet', archived: 'No archived feedback' }[filter];
    const hints = {
      open: 'Add text, an image or a video to start.',
      fixed: 'Mark an item as fixed to move it here.',
      archived: 'Archived items stay here until you restore them.',
    };
    results.innerHTML =
      matches.map(row).join('') ||
      `<div class="x-empty"><b>${empty}</b><p>${search.value.trim() ? 'Try another search or filter.' : hints[filter]}</p></div>`;
  }
  const persist = async (item, message, fromForm = false) => {
    if (busy || !db) return;
    busy = true;
    fieldset.disabled = true;
    error.textContent = '';
    status.textContent = 'Saving…';
    try {
      item.updated = Date.now();
      await storeItem(db, item);
      if (signal.aborted) return;
      rows = [item, ...rows.filter((other) => other.id !== item.id)];
      if (fromForm) {
        edit(null);
        filter = item.fixed ? 'fixed' : 'open';
        search.value = '';
      }
      status.textContent = message;
    } catch (failure) {
      if (signal.aborted) return;
      status.textContent = '';
      error.textContent =
        failure?.name === 'QuotaExceededError'
          ? 'Browser storage is full. Try a smaller attachment or free up space and retry.'
          : 'Could not save to this browser. Your changes have not been saved.';
    } finally {
      busy = false;
      if (!signal.aborted) {
        fieldset.disabled = false;
        draw();
      }
    }
  };
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      if (!text.value.trim() && !file) {
        error.textContent = 'Write feedback or attach an image or video.';
        return;
      }
      const item = editing || { id: crypto.randomUUID(), fixed: false, archived: false };
      persist(
        { ...item, text: text.value.trim(), note: note.value.trim(), file },
        editing ? 'Changes saved.' : 'Feedback added.',
        true,
      );
    },
    { signal },
  );

  input.addEventListener(
    'change',
    () => {
      if (input.files[0]) showFile(input.files[0]);
      input.value = '';
    },
    { signal },
  );
  document.addEventListener(
    'paste',
    (event) => {
      if (fieldset.disabled || viewer.open || !event.clipboardData.files.length) return;
      event.preventDefault();
      showFile(event.clipboardData.files[0]);
    },
    { signal },
  );
  for (const name of ['dragover', 'drop', 'dragleave']) {
    document.addEventListener(
      name,
      (event) => {
        if (name === 'dragleave') {
          form.classList.remove('fb-over');
          return;
        }
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        if (fieldset.disabled || viewer.open) return;
        form.classList.toggle('fb-over', name === 'dragover');
        if (name === 'drop') showFile(event.dataTransfer.files[0]);
      },
      { signal },
    );
  }
  search.addEventListener('input', draw, { signal });
  root.addEventListener(
    'click',
    (event) => {
      const button = event.target.closest('[data-fb]');
      if (!button || busy) return;
      const action = button.dataset.fb;
      switch (action) {
        case 'choose':
          input.click();
          return;
        case 'remove':
          showFile(null);
          return;
        case 'close':
          viewer.close();
          return;
        case 'cancel':
          edit(null);
          draw();
          return;
        case 'filter':
          filter = button.dataset.filter;
          draw();
          $(`[data-filter="${filter}"]`).focus({ preventScroll: true });
          return;
        case 'zoom':
          viewer.querySelector('img').src = button.querySelector('img').src;
          viewer.showModal();
          return;
      }
      const item = rows.find((row) => row.id === button.closest('article')?.dataset.id);
      if (!item || item.id === editing?.id) return;
      if (action === 'edit') {
        if (editing || text.value.trim() || file) {
          error.textContent = 'Save or clear the current feedback before editing another item.';
          text.focus();
          return;
        }
        edit(item);
        draw();
      } else if (action === 'archive' || action === 'restore') {
        const archived = action === 'archive';
        persist(
          { ...item, archived },
          archived ? 'Moved to Archived.' : `Restored to ${item.fixed ? 'Fixed' : 'Open'}.`,
        );
      } else if (action === 'toggle') {
        persist(
          { ...item, fixed: !item.fixed },
          item.fixed ? 'Reopened.' : 'Moved to Fixed. Edit it there to add a fix note.',
        );
      }
    },
    { signal },
  );

  (async () => {
    try {
      db = await openDB();
      if (signal.aborted) {
        db.close();
        return;
      }
      db.onversionchange = () => {
        db.close();
        fieldset.disabled = true;
        error.textContent = 'Feedback storage changed. Reload to continue.';
      };
      rows = (await query(db)).map(unpack);
      if (signal.aborted) return;
      draw();
      fieldset.disabled = false;
      status.textContent = '';
    } catch {
      if (signal.aborted) return;
      status.textContent = '';
      error.textContent =
        'Feedback storage unavailable. Enable browser storage for this dashboard and reload.';
    }
  })();
  return () => {
    draft = busy ? null : { item: editing, words: text.value, fix: note.value, clip: file };
    controller.abort();
    viewer.close();
    db?.close();
    root.querySelectorAll('video').forEach((video) => video.pause());
    if (previewURL) URL.revokeObjectURL(previewURL);
    release();
  };
}
