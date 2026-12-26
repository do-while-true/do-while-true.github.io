(() => {
  'use strict';
  const dialog = document.getElementById('note-search');
  if (!dialog) return;
  const input = dialog.querySelector('input');
  const list = dialog.querySelector('#ns-results');
  const status = dialog.querySelector('.ns-status');
  const template = dialog.querySelector('template');
  let posts, loading, active = -1;

  function search(terms) {
    const hits = [];
    for (const post of posts) {
      const title = post.title.toLowerCase();
      const intro = post.sections.find(s => s.text)?.text || '';
      if (!terms.length || terms.every(t => title.includes(t))) {
        hits.push({ title: post.title, url: post.url, text: intro, score: 100 });
        continue;
      }
      for (const s of post.sections) {
        const heading = s.heading.toLowerCase();
        const text = s.text.toLowerCase();
        let score = 0;
        const matches = terms.every(t => {
          if (heading.includes(t)) score += heading === t ? 12 : 6;
          else if (text.includes(t)) score += Math.min(4, text.split(t, 5).length - 1);
          else if (!title.includes(t)) return false;
          return true;
        });
        if (matches) hits.push({
          title: s.heading || post.title, parent: s.heading ? post.title : '',
          url: post.url + (s.id ? '#' + encodeURIComponent(s.id) : ''),
          text: s.text, score
        });
      }
    }
    return hits.sort((a, b) => b.score - a.score);
  }

  function excerpt(text, terms) {
    const lower = text.toLowerCase();
    const at = Math.min(...terms.map(t => lower.indexOf(t)).filter(n => n >= 0));
    let start = Number.isFinite(at) ? Math.max(0, at - 28) : 0;
    if (start) {
      const before = text.slice(start, at);
      const boundary = Math.max(...['。', '！', '？', '；'].map(c => before.lastIndexOf(c)));
      if (boundary >= 0) start += boundary + 1;
    }
    const end = start + 150;
    return (start ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '');
  }

  // Never interpret user input or indexed post text as HTML.
  function highlight(container, text, pattern) {
    if (!pattern) { container.textContent = text; return; }
    let pos = 0;
    for (const match of text.matchAll(pattern)) {
      const mark = document.createElement('mark');
      mark.textContent = match[0];
      container.append(text.slice(pos, match.index), mark);
      pos = match.index + match[0].length;
    }
    container.append(text.slice(pos));
  }

  function render() {
    if (!posts) return;
    const terms = [...new Set(input.value.toLowerCase().trim().split(/\s+/).filter(Boolean))];
    const hits = search(terms);
    const pattern = terms.length ? new RegExp(terms.sort((a,b) => b.length - a.length)
      .map(t => t.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&')).join('|'), 'gi') : null;
    status.textContent = !terms.length ? '最近文章' : hits.length ?
      hits.length + ' 个符合条件的结果' : '没有找到匹配的内容，试试其他关键词';
    const fragment = document.createDocumentFragment();
    for (const hit of hits) {
      const row = template.content.firstElementChild.cloneNode(true);
      row.href = hit.url;
      const title = row.querySelector('.ns-title');
      highlight(title, hit.title, pattern);
      if (hit.parent) {
        const parent = document.createElement('small');
        parent.textContent = hit.parent;
        title.append(parent);
      }
      highlight(row.querySelector('.ns-excerpt'), excerpt(hit.text, terms), pattern);
      fragment.append(row);
    }
    list.replaceChildren(fragment);
    active = -1;
    list.scrollTop = 0;
  }

  // Keep the results scrollable above the on-screen keyboard.
  function fitKeyboard() {
    if (dialog.open && window.visualViewport) {
      dialog.style.setProperty('--available', window.visualViewport.height + 'px');
    }
  }
  window.visualViewport?.addEventListener('resize', fitKeyboard);

  async function open() {
    if (dialog.open) return;
    dialog.showModal();
    fitKeyboard();
    document.documentElement.classList.add('ns-open');
    input.focus();
    input.select();
    if (!posts) {
      status.textContent = '正在加载文章…';
      try {
        loading ||= fetch(dialog.dataset.index, { cache: 'no-cache' }).then(response => {
          if (!response.ok) throw new Error(String(response.status));
          return response.json();
        });
        posts = await loading;
      } catch {
        loading = null;
        status.textContent = '搜索索引加载失败，请关闭后重新打开';
        return;
      }
    }
    render();
  }

  document.querySelectorAll('.popup-trigger').forEach(trigger => {
    trigger.tabIndex = 0;
    trigger.setAttribute('role', 'button');
    trigger.setAttribute('aria-label', 'Search · 站内搜索');
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.title = '搜索 (Ctrl + K)';
    trigger.addEventListener('click', open);
    trigger.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    });
  });
  document.addEventListener('keydown', e => {
    if (e.isComposing || e.altKey) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' ||
        e.key === '/' && !e.ctrlKey && !e.metaKey &&
        !e.target.closest('input, textarea, select, [contenteditable]')) {
      e.preventDefault();
      open();
    }
  });
  input.addEventListener('input', e => { if (!e.isComposing) render(); });
  input.addEventListener('compositionend', render);
  input.addEventListener('keydown', e => {
    if (e.isComposing || !list.children.length) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      list.children[Math.max(0, active)].click();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      list.children[active]?.classList.remove('ns-current');
      const n = list.children.length;
      active = e.key === 'ArrowDown' ? (active + 1) % n : (active <= 0 ? n - 1 : active - 1);
      const row = list.children[active];
      row.classList.add('ns-current');
      row.scrollIntoView({block: 'nearest'});
    }
  });
  dialog.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); dialog.close(); }
  });
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => {
    if (e.target === dialog || e.target.closest('.ns-hit')) dialog.close();
  });
  dialog.addEventListener('close', () => document.documentElement.classList.remove('ns-open'));
})();
