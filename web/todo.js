// Moved out of todo.html (25 Nov 2026) so the CSP can block inline scripts.
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
    const api = b => fetch('/api/manage/todos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());
    function item(t) {
      return `<div class="todo ${t.done ? 'done' : ''}" data-id="${t.id}">
        <label class="tick"><input type="checkbox" ${t.done ? 'checked' : ''} data-act="done"></label>
        <div class="tbody"><div class="ttitle">${esc(t.title)}</div>
          ${t.detail ? `<div class="tdetail">${esc(t.detail)}</div>` : ''}
          ${t.owner === 'Michael' && !t.done ? `<textarea rows="1" placeholder="Your answer (optional)…" data-act="answer">${esc(t.answer || '')}</textarea>` : (t.answer ? `<div class="tdetail"><b>Answer:</b> ${esc(t.answer)}</div>` : '')}
          <div class="tmeta">${t.owner} · added ${new Date(t.created).toLocaleDateString('en-GB')}${t.doneAt ? ' · done ' + new Date(t.doneAt).toLocaleDateString('en-GB') : ''}
            <button class="linkbtn" data-act="delete">delete</button></div></div></div>`;
    }
    function render(list) {
      const open = list.filter(t => !t.done);
      document.getElementById('tMichael').innerHTML = open.filter(t => t.owner === 'Michael').map(item).join('') || '<p class="muted">Nothing – all caught up.</p>';
      document.getElementById('tClaude').innerHTML = open.filter(t => t.owner === 'Claude').map(item).join('') || '<p class="muted">Nothing queued.</p>';
      document.getElementById('tDone').innerHTML = list.filter(t => t.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || '')).map(item).join('') || '<p class="muted">Nothing yet.</p>';
    }
    fetch('/api/manage/todos').then(r => r.json()).then(j => render(j.todos));
    // Edits made on the site that the 10pm task still has to copy to the .txt files, spreadsheet and Buffer
    const NAMES = { title: 'Title', date: 'Date', type: 'Type', chart: 'Chart', label: 'Label', writeUp: 'Write-up', cover: 'New cover', photos: 'Photos', tour: 'Tour', venue: 'Venue', bands: 'Bands' };
    const short = v => { v = v == null || v === '' ? '–' : String(v); return v.length > 60 ? v.slice(0, 60) + '…' : v; };
    fetch('/api/manage/sync').then(r => r.json()).then(j => {
      const list = j.changes || [];
      document.getElementById('tSync').innerHTML = list.map(c => `<div class="todo"><div class="tbody">
        <div class="ttitle">${esc(c.label)} <span class="muted">(${esc(c.date)})</span></div>
        <div class="tdetail">${Object.entries(c.changes).map(([k, v]) => k === 'cover' || k === 'photos' ? `${esc(NAMES[k] || k)} ${k === 'photos' ? 'changed' : 'added'}`
          : `${esc(NAMES[k] || k)}: ${esc(short(v[0]))} → ${esc(short(v[1]))}`).join('<br>')}</div>
        <div class="tmeta">edited ${new Date(c.at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</div></div></div>`).join('')
        || '<p class="muted">Nothing waiting – everything is in sync.</p>';
    });
    document.addEventListener('change', async e => {
      const el = e.target, id = el.closest('[data-id]')?.dataset.id; if (!id) return;
      if (el.dataset.act === 'done') render((await api({ action: 'update', id, done: el.checked })).todos);
      if (el.dataset.act === 'answer') render((await api({ action: 'update', id, answer: el.value })).todos);
    });
    document.addEventListener('click', async e => {
      const el = e.target.closest('[data-act="delete"]'); if (!el) return;
      if (!confirm('Delete this item?')) return;
      render((await api({ action: 'delete', id: el.closest('[data-id]').dataset.id })).todos);
    });
    document.getElementById('tadd').addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target;
      render((await api({ action: 'add', title: f.title.value, owner: f.owner.value })).todos); f.reset();
    });
  
