// Moved out of messages.html (25 Nov 2026) so the CSP can block inline scripts.
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
    let showBin = false;
    const left = d => Math.max(0, 30 - Math.floor((Date.now() - Date.parse(d)) / 86400000));
    const card = (m, inBin) => `
        <div class="msg ${m.read ? 'read' : ''}">
          <div class="mhead"><b>${esc(m.name || 'Anonymous')}</b> ${m.email ? `&lt;<a href="mailto:${esc(m.email)}">${esc(m.email)}</a>&gt;` : ''}
            <span class="muted">· ${esc(m.topic)} · ${new Date(m.at).toLocaleString('en-GB')}</span>
            ${inBin
              ? `<span class="muted">· deleted for good in ${left(m.deletedAt)} day${left(m.deletedAt) === 1 ? '' : 's'}</span>
                 <button data-id="${esc(m.id)}" data-act="restore">Restore</button>
                 <button data-id="${esc(m.id)}" data-act="purge" class="danger">Delete forever</button>`
              : `<button data-id="${esc(m.id)}" data-read="${m.read ? 0 : 1}">${m.read ? 'Mark unread' : 'Mark read'}</button>
                 <button data-id="${esc(m.id)}" data-act="delete">Delete</button>`}</div>
          <div class="mbody">${esc(m.message)}</div>
          ${m.ref ? `<p class="muted"><a href="${esc(m.ref)}" target="_blank" rel="noopener">Open it on the site ›</a></p>` : ''}</div>`;
    async function load() {
      const { messages, bin = [] } = await (await fetch('/api/manage/messages')).json();
      document.getElementById('mlist').innerHTML = (messages.length ? messages.map(m => card(m, false)).join('') : '<p>No messages.</p>')
        + `<p style="margin-top:24px"><button id="binToggle" type="button">🗑️ Deleted messages (${bin.length})</button>
           <span class="muted" style="font-size:14px"> Deleted messages are kept for 30 days, then removed automatically.</span></p>`
        + (showBin ? `<div class="bin">${bin.length ? bin.map(m => card(m, true)).join('') : '<p class="muted">The bin is empty.</p>'}</div>` : '');
    }
    const armed = new Set();
    document.addEventListener('click', async e => {
      if (e.target.id === 'binToggle') { showBin = !showBin; load(); return; }
      const b = e.target.closest('[data-id]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'purge' && !armed.has(b.dataset.id)) { armed.add(b.dataset.id); b.textContent = 'Click again – this can\'t be undone'; return; }
      const body = act ? { id: b.dataset.id, action: act } : { id: b.dataset.id, read: b.dataset.read === '1' };
      b.disabled = true;
      await fetch('/api/manage/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (window.updateUnread) window.updateUnread();
      load();
    });
    load();
  

// Gig memories waiting for approval (Dec 2026): visitors' memories and photos only show on the gig page once approved here
(function () {
  const esc2 = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  let showApproved = false;
  const card = (m, waiting) => `<div class="msg memcard">
      <div class="mhead"><b>${esc2(m.name || 'Anonymous')}</b> <span class="muted">· <a href="/?gig=${m.gig}" target="_blank">${esc2(m.gigLabel)}</a> · ${new Date(m.at).toLocaleString('en-GB')}</span>
        ${waiting ? `<button data-mem="approve" data-pk="${esc2(m.pk)}" data-rk="${esc2(m.rk)}">Approve</button>` : ''}
        <button data-mem="delete" data-pk="${esc2(m.pk)}" data-rk="${esc2(m.rk)}">${waiting ? 'Delete' : 'Take down'}</button></div>
      ${m.text ? `<div class="mbody">${esc2(m.text)}</div>` : ''}
      ${m.hasPhoto ? `<img src="${waiting ? '/api/manage/memory-photo?rk=' + encodeURIComponent(m.rk) : esc2(m.photo)}" alt="Photo sent with this memory" style="max-width:min(100%,420px);border-radius:8px;margin-top:8px;display:block">` : ''}</div>`;
  async function load() {
    const box = document.getElementById('memAdmin'); if (!box) return;
    try {
      const d = await (await fetch('/api/manage/memories', { cache: 'no-store' })).json();
      box.innerHTML = `<h2>Gig memories waiting (${d.pending.length})</h2>`
        + (d.pending.length ? d.pending.map(m => card(m, true)).join('') : '<p class="muted">Nothing waiting.</p>')
        + `<p><button type="button" id="memShow">${showApproved ? 'Hide' : 'Show'} approved memories (${d.approved.length})</button></p>`
        + (showApproved ? d.approved.map(m => card(m, false)).join('') : '') + '<h2 style="margin-top:28px">Messages</h2>';
    } catch { box.innerHTML = ''; }
  }
  document.addEventListener('click', async e => {
    if (e.target.id === 'memShow') { showApproved = !showApproved; load(); return; }
    const b = e.target.closest('[data-mem]'); if (!b) return;
    e.stopImmediatePropagation();
    if (b.dataset.mem === 'delete' && !b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Click again to delete'; return; }
    b.disabled = true;
    await fetch('/api/manage/memories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: b.dataset.mem, pk: b.dataset.pk, rk: b.dataset.rk }) });
    if (window.updateUnread) window.updateUnread();
    load();
  }, true);
  load();
})();
