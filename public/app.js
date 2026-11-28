'use strict';

(() => {
  const STORAGE_KEY = 'encurtador:codes';
  const $ = (sel) => document.querySelector(sel);

  const form = $('#form');
  const urlInput = $('#url');
  const aliasInput = $('#alias');
  const submitBtn = $('#submit');
  const errorEl = $('#error');
  const resultEl = $('#result');
  const originalEl = $('#result-original');
  const shortEl = $('#result-short');
  const copyBtn = $('#copy');
  const listEl = $('#list');
  const emptyEl = $('#empty');
  const refreshBtn = $('#refresh');

  $('#host-prefix').textContent = `${location.host}/`;

  // ---------- armazenamento local dos códigos criados neste navegador ----------

  function readCodes() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  function writeCodes(codes) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(codes.slice(0, 50)));
    } catch {
      /* armazenamento indisponível: o histórico só dura até recarregar */
    }
  }

  function rememberCode(code) {
    const codes = readCodes().filter((c) => c !== code);
    codes.unshift(code);
    writeCodes(codes);
  }

  // ---------- helpers ----------

  function showError(message) {
    errorEl.textContent = message;
    errorEl.hidden = !message;
  }

  async function copyText(text, button, idleLabel) {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'Copiado';
    } catch {
      button.textContent = 'Copie manualmente';
    }
    setTimeout(() => (button.textContent = idleLabel), 1800);
  }

  function formatDate(iso) {
    return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  // ---------- encurtar ----------

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError('');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Encurtando…';

    try {
      const res = await fetch('/api/links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlInput.value, alias: aliasInput.value }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Não foi possível encurtar o link.');

      rememberCode(data.code);
      showResult(data);
      urlInput.value = '';
      aliasInput.value = '';
      loadHistory();
    } catch (err) {
      showError(err.message || 'Falha de conexão. Tente novamente.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Encurtar link';
    }
  });

  function showResult(link) {
    originalEl.textContent = link.url;
    shortEl.textContent = link.shortUrl.replace(/^https?:\/\//, '');
    shortEl.href = link.shortUrl;
    copyBtn.onclick = () => copyText(link.shortUrl, copyBtn, 'Copiar');

    resultEl.hidden = false;
    resultEl.classList.remove('reveal');
    void resultEl.offsetWidth; // reinicia a animação
    resultEl.classList.add('reveal');
  }

  // ---------- histórico e contador de cliques ----------

  async function loadHistory() {
    const codes = readCodes();
    emptyEl.hidden = codes.length > 0;
    if (!codes.length) {
      listEl.replaceChildren();
      return;
    }
    try {
      const res = await fetch(`/api/links?codes=${encodeURIComponent(codes.join(','))}`);
      const links = await res.json();
      // Mantém só os códigos que ainda existem no servidor.
      writeCodes(codes.filter((c) => links.some((l) => l.code === c)));
      emptyEl.hidden = links.length > 0;
      listEl.replaceChildren(...links.map(renderItem));
    } catch {
      /* mantém a lista atual se a rede falhar */
    }
  }

  function renderItem(link) {
    const li = document.createElement('li');
    li.className = 'item';

    const a = document.createElement('a');
    a.className = 'code';
    a.href = link.shortUrl;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = link.shortUrl.replace(/^https?:\/\//, '');

    const target = document.createElement('span');
    target.className = 'target';
    target.textContent = link.url;
    target.title = link.url;

    const clicks = document.createElement('div');
    clicks.className = 'clicks';
    clicks.textContent = link.clicks.toLocaleString('pt-BR');
    const label = document.createElement('small');
    label.textContent = link.clicks === 1 ? 'clique' : 'cliques';
    clicks.append(label);

    const bars = document.createElement('div');
    bars.className = 'bars';
    bars.setAttribute('role', 'img');
    bars.setAttribute('aria-label', 'Cliques nos últimos 7 dias');

    const actions = document.createElement('div');
    actions.className = 'actions';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'text';
    copy.textContent = 'Copiar';
    copy.addEventListener('click', () => copyText(link.shortUrl, copy, 'Copiar'));
    const created = document.createElement('span');
    created.className = 'target';
    created.textContent = `Criado em ${formatDate(link.createdAt)}`;
    actions.append(copy, created);

    li.append(a, target, clicks, bars, actions);
    loadBars(link.code, bars);
    return li;
  }

  async function loadBars(code, container) {
    try {
      const res = await fetch(`/api/links/${encodeURIComponent(code)}`);
      if (!res.ok) return;
      const { daily } = await res.json();
      const max = Math.max(1, ...daily.map((d) => d.total));
      container.replaceChildren(
        ...daily.map((d) => {
          const bar = document.createElement('span');
          bar.style.height = `${Math.max(6, (d.total / max) * 100)}%`;
          bar.title = `${d.total} ${d.total === 1 ? 'clique' : 'cliques'} em ${formatDate(`${d.day}T12:00:00Z`)}`;
          if (!d.total) bar.className = 'zero';
          return bar;
        })
      );
    } catch {
      /* gráfico é opcional */
    }
  }

  refreshBtn.addEventListener('click', loadHistory);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) loadHistory();
  });

  loadHistory();
})();
