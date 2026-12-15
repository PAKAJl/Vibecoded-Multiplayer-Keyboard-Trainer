/* Keyboard Trainer — admin interface (entry point) */
import { store, api, formatDate } from '../public/common.js';
import { escapeHtml, LANG_LABELS, LEVEL_LABELS } from '../public/lib/utils.mjs';
import { initLocale, t } from '../public/lib/i18n.mjs';
import { createFocusTrap, confirmDialog, alertDialog } from '../public/ui.js';
import { createParticipantsTable } from './participantsTable.js';

(() => {
  const $ = (id) => document.getElementById(id);

  const screens = {
    login: $('screen-login'),
    dashboard: $('screen-dashboard'),
    archive: $('screen-archive'),
    texts: $('screen-texts'),
    settings: $('screen-settings')
  };

  let roundActive = false;
  let lastTotal = 0;
  const MAX_POPUPS = 6;
  const POPUP_LIFETIME_MS = 2400;

  function show(name) {
    Object.values(screens).forEach((s) => s.classList.add('hidden'));
    screens[name].classList.remove('hidden');
  }

  // ================= Auth =================
  async function tryLogin() {
    const password = $('admin-password').value;
    $('admin-login-error').textContent = '';
    try {
      $('admin-login-btn').disabled = true;
      const data = await api('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ password })
      });
      store.set('kt_admin_token', data.token);
      enterDashboard();
    } catch (err) {
      $('admin-login-error').textContent = err.message;
    } finally {
      $('admin-login-btn').disabled = false;
    }
  }

  $('admin-login-btn').addEventListener('click', tryLogin);
  $('admin-password').addEventListener('keydown', (e) => e.key === 'Enter' && tryLogin());

  $('admin-logout-btn').addEventListener('click', () => {
    store.remove('kt_admin_token');
    show('login');
  });

  // ================= Navigation =================
  $('nav-dashboard').addEventListener('click', enterDashboard);
  $('nav-archive').addEventListener('click', enterArchive);
  $('nav-texts').addEventListener('click', enterTexts);
  $('nav-settings').addEventListener('click', enterSettings);
  $('archive-back-btn').addEventListener('click', enterDashboard);
  $('archive-texts-btn').addEventListener('click', enterTexts);
  $('texts-back-btn').addEventListener('click', enterDashboard);
  $('texts-archive-btn').addEventListener('click', enterArchive);
  $('settings-back-btn').addEventListener('click', enterDashboard);

  // ================= Settings =================
  // The dashboard can be projected to students, so individual statistics are
  // hidden by default: only the total counter and aggregate cards are shown.
  const INDIVIDUAL_KEY = 'kt_show_individual';
  const participantsTable = createParticipantsTable({
    tbody: $('participants-body'),
    table: $('participants-table')
  });

  function showIndividual() {
    return store.get(INDIVIDUAL_KEY, false) === true;
  }

  function enterSettings() {
    $('show-individual').checked = showIndividual();
    show('settings');
  }

  function applyIndividualVisibility() {
    const visible = showIndividual();
    $('show-individual').checked = visible;
    $('participants-card').classList.toggle('hidden', !visible);
    if (!visible) {
      // No individual statistics on the student-facing screen: hide the table,
      // its rows and any floating pseudonym popups.
      participantsTable.clear();
      $('popup-layer').replaceChildren();
    }
  }

  $('show-individual').addEventListener('change', (e) => {
    store.set(INDIVIDUAL_KEY, e.target.checked);
    applyIndividualVisibility();
  });

  // ================= Dashboard =================
  async function enterDashboard() {
    show('dashboard');
    applyIndividualVisibility();
    refreshStats();
    // pick up current round state
    try {
      const state = await api('/api/rounds/current');
      renderRound(state);
    } catch {
      /* ignore */
    }
  }

  async function refreshStats() {
    try {
      const s = await api('/api/admin/stats');
      $('stat-students').textContent = s.students;
      $('stat-rounds').textContent = s.rounds;
      $('stat-chars').textContent = s.totalChars.toLocaleString('ru-RU');
      $('stat-cpm').textContent = s.avgCpm;
      $('stat-accuracy').textContent = `${s.avgAccuracy}%`;
    } catch (err) {
      if (err.status === 401) {
        store.remove('kt_admin_token');
        show('login');
      }
    }
  }

  // ================= Round control =================
  function renderRound(state) {
    roundActive = Boolean(state && state.active);
    $('start-round-btn').disabled = roundActive;
    $('finish-round-btn').disabled = !roundActive;
    $('round-status').textContent = roundActive
      ? `Сессия идёт с ${formatDate(state.startedAt)}`
      : 'Сессия не запущена';
    renderTotal(state ? state.totalChars : 0);
    renderParticipants(state ? state.participants : []);
  }

  function renderTotal(total) {
    const el = $('total-chars');
    el.textContent = Number(total).toLocaleString('ru-RU');
    if (total > lastTotal) {
      el.classList.add('bump');
      setTimeout(() => el.classList.remove('bump'), 120);
    }
    lastTotal = total;
  }

  function renderParticipants(list) {
    if (!showIndividual()) {
      participantsTable.clear();
      return;
    }
    participantsTable.render(list);
  }

  $('start-round-btn').addEventListener('click', async () => {
    try {
      const state = await api('/api/rounds/start', { method: 'POST' });
      lastTotal = 0;
      renderRound(state);
      refreshStats();
    } catch (err) {
      await alertDialog({ message: err.message });
    }
  });

  // ---- Finish modal (session label) ----
  let finishTrap = null;

  function closeFinishModal() {
    $('finish-modal').classList.add('hidden');
    if (finishTrap) {
      finishTrap.release();
      finishTrap = null;
    }
  }

  $('finish-round-btn').addEventListener('click', () => {
    $('finish-label').value = '';
    $('finish-error').textContent = '';
    $('finish-modal').classList.remove('hidden');
    finishTrap = createFocusTrap($('finish-modal').querySelector('.modal-card'), {
      onEscape: closeFinishModal,
      initialFocus: $('finish-label')
    });
  });

  $('finish-cancel-btn').addEventListener('click', closeFinishModal);

  $('finish-confirm-btn').addEventListener('click', async () => {
    const label = $('finish-label').value.trim();
    if (!label) {
      $('finish-error').textContent = 'Введите подпись сессии';
      return;
    }
    try {
      await api('/api/rounds/finish', {
        method: 'POST',
        body: JSON.stringify({ label })
      });
      closeFinishModal();
      renderRound({ active: false, totalChars: lastTotal, participants: [] });
      refreshStats();
    } catch (err) {
      $('finish-error').textContent = err.message;
    }
  });
  $('finish-label').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('finish-confirm-btn').click();
  });

  // ================= Archive =================
  async function enterArchive() {
    show('archive');
    const body = $('archive-body');
    body.innerHTML = '<tr><td colspan="6" class="muted">Загрузка…</td></tr>';
    try {
      const rows = await api('/api/rounds/archive');
      if (!rows.length) {
        body.innerHTML = '<tr><td colspan="6" class="muted">Архив пуст — завершите первую сессию.</td></tr>';
        return;
      }
      body.innerHTML = rows
        .map(
          (r) => `
        <tr>
          <td><b>${escapeHtml(r.label)}</b></td>
          <td>${formatDate(r.finishedAt)}</td>
          <td>${(r.totalChars || 0).toLocaleString('ru-RU')}</td>
          <td>${r.participantsCount || 0}</td>
          <td>${r.avgCpm ?? (r.avgWpm ? r.avgWpm * 5 : 0)}</td>
          <td>${r.avgAccuracy || 0}%</td>
        </tr>`
        )
        .join('');
    } catch (err) {
      body.innerHTML = `<tr><td colspan="6" class="error">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  // ================= Texts management =================
  let textsCache = [];

  async function enterTexts() {
    show('texts');
    await loadTexts();
  }

  async function loadTexts() {
    const body = $('texts-body');
    body.innerHTML = '<tr><td colspan="5" class="muted">Загрузка…</td></tr>';
    try {
      textsCache = await api('/api/admin/texts');
      renderTexts();
    } catch (err) {
      if (err.status === 401) {
        store.remove('kt_admin_token');
        show('login');
        return;
      }
      body.innerHTML = `<tr><td colspan="5" class="error">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  function renderTexts() {
    const body = $('texts-body');
    if (!textsCache.length) {
      body.innerHTML = '<tr><td colspan="5" class="muted">Текстов пока нет — добавьте первый.</td></tr>';
      return;
    }
    body.innerHTML = textsCache
      .map(
        (t) => `
      <tr>
        <td><b>${escapeHtml(t.title)}</b></td>
        <td><span class="badge ${t.lang}">${LANG_LABELS[t.lang] || t.lang}</span></td>
        <td><span class="badge ${t.level}">${LEVEL_LABELS[t.level] || t.level}</span></td>
        <td><div class="text-preview">${escapeHtml(t.content)}</div></td>
        <td>
          <div class="row-actions">
            <button class="btn secondary small" data-edit="${t._id}">Изменить</button>
            <button class="btn danger small" data-delete="${t._id}">Удалить</button>
          </div>
        </td>
      </tr>`
      )
      .join('');
  }

  $('texts-body').addEventListener('click', async (e) => {
    const editId = e.target.getAttribute('data-edit');
    const deleteId = e.target.getAttribute('data-delete');
    if (editId) {
      const tItem = textsCache.find((x) => x._id === editId);
      if (tItem) openTextModal(tItem);
    } else if (deleteId) {
      const tItem = textsCache.find((x) => x._id === deleteId);
      if (!tItem) return;
      const ok = await confirmDialog({
        title: t('admin.deleteText.title'),
        message: t('admin.deleteText.message', { title: tItem.title }),
        confirmText: t('admin.deleteText.confirm'),
        cancelText: t('common.cancel'),
        danger: true
      });
      if (!ok) return;
      try {
        await api(`/api/admin/texts/${deleteId}`, { method: 'DELETE' });
        await loadTexts();
      } catch (err) {
        await alertDialog({ message: err.message });
      }
    }
  });

  // ---- Text edit modal ----
  let textTrap = null;

  function closeTextModal() {
    $('text-modal').classList.add('hidden');
    if (textTrap) {
      textTrap.release();
      textTrap = null;
    }
  }

  function openTextModal(text) {
    $('text-error').textContent = '';
    $('text-modal-title').textContent = text ? 'Редактировать текст' : 'Новый текст';
    $('text-id').value = text ? text._id : '';
    $('text-title').value = text ? text.title : '';
    $('text-lang').value = text ? text.lang : 'ru';
    $('text-level').value = text ? text.level : 'easy';
    $('text-content').value = text ? text.content : '';
    $('text-modal').classList.remove('hidden');
    textTrap = createFocusTrap($('text-modal').querySelector('.modal-card'), {
      onEscape: closeTextModal,
      initialFocus: $('text-title')
    });
  }

  $('texts-new-btn').addEventListener('click', () => openTextModal(null));
  $('text-cancel-btn').addEventListener('click', closeTextModal);

  $('text-save-btn').addEventListener('click', async () => {
    const id = $('text-id').value;
    const payload = {
      title: $('text-title').value.trim(),
      content: $('text-content').value.trim(),
      lang: $('text-lang').value,
      level: $('text-level').value
    };
    if (!payload.title || !payload.content) {
      $('text-error').textContent = 'Заполните заголовок и текст';
      return;
    }
    try {
      $('text-save-btn').disabled = true;
      if (id) {
        await api(`/api/admin/texts/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await api('/api/admin/texts', { method: 'POST', body: JSON.stringify(payload) });
      }
      closeTextModal();
      await loadTexts();
    } catch (err) {
      $('text-error').textContent = err.message;
    } finally {
      $('text-save-btn').disabled = false;
    }
  });

  $('text-content').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('text-save-btn').click();
  });

  // ================= Realtime =================
  const socket = window.io();

  socket.on('texts:changed', () => {
    if (!screens.texts.classList.contains('hidden')) loadTexts();
  });

  socket.on('tick', (state) => renderRound(state));
  socket.on('round:started', (info) => {
    lastTotal = 0;
    renderRound({ active: true, totalChars: 0, participants: [], startedAt: info.startedAt });
  });
  socket.on('round:finished', () => {
    renderRound({ active: false, totalChars: lastTotal, participants: [] });
    refreshStats();
  });
  socket.on('round:state', (state) => renderRound(state));

  // Kahoot-style floating pseudonyms (only when individual statistics are enabled)
  socket.on('popup', ({ alias, chars }) => {
    if (screens.dashboard.classList.contains('hidden')) return;
    if (!showIndividual()) return; // never leak names/contributions to a projected screen
    const layer = $('popup-layer');
    while (layer.children.length >= MAX_POPUPS) {
      layer.removeChild(layer.firstChild);
    }
    const el = document.createElement('div');
    el.className = 'popup';
    el.textContent = `${alias} +${chars}`;
    const rect = layer.getBoundingClientRect();
    const x = 10 + Math.random() * Math.max(rect.width - 220, 50);
    const y = 20 + Math.random() * Math.max(rect.height - 120, 50);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    layer.appendChild(el);
    setTimeout(() => el.remove(), POPUP_LIFETIME_MS);
  });

  // ================= Boot =================
  initLocale();
  if (store.get('kt_admin_token')) {
    enterDashboard();
  } else {
    show('login');
  }
})();
