/* Keyboard Trainer — student interface (entry point) */
import { store, api } from '../public/common.js';
import { escapeHtml, LEVEL_LABELS, LANG_LABELS } from '../public/lib/utils.mjs';
import { initLocale } from '../public/lib/i18n.mjs';
import { TOTAL_ACHIEVEMENTS, achievementMeta, sortAchievementIds } from '../public/lib/achievements.mjs';
import { createTrainer } from './trainer.js';

(() => {
  const $ = (id) => document.getElementById(id);

  const screens = {
    login: $('screen-login'),
    texts: $('screen-texts'),
    trainer: $('screen-trainer'),
    result: $('screen-result')
  };

  let user = store.get('kt_user'); // { userId, alias, token }
  // Sessions saved before student tokens existed cannot use the progress API.
  if (user && !user.token) {
    store.remove('kt_user');
    user = null;
  }
  let texts = [];
  let currentText = null;
  let roundActive = false;

  // ---- Socket ----
  const socket = window.io({ auth: user && user.token ? { token: user.token } : {} });

  // Reconnects so the server picks up the current student token (or drops it).
  function connectSocket() {
    socket.disconnect();
    socket.auth = user && user.token ? { token: user.token } : {};
    socket.connect();
  }

  // ================= Screens =================
  function show(name) {
    Object.values(screens).forEach((s) => s.classList.add('hidden'));
    screens[name].classList.remove('hidden');
  }

  // ================= Auth =================
  let loginBound = false;

  function handleUnauthorized() {
    store.remove('kt_user');
    user = null;
    connectSocket();
    show('login');
    $('login-error').textContent = 'Сессия устарела — войдите заново';
  }

  async function tryLogin() {
    const alias = $('login-alias').value.trim();
    const code = $('login-code').value.trim();
    $('login-error').textContent = '';
    if (!alias || !code) {
      $('login-error').textContent = 'Введите псевдоним и код';
      return;
    }
    try {
      $('login-btn').disabled = true;
      const data = await api('/api/users/login', {
        method: 'POST',
        body: JSON.stringify({ alias, code })
      });
      user = data; // { userId, alias, token }
      store.set('kt_user', data);
      connectSocket(); // authenticate the realtime connection with the student token
      enterTexts();
    } catch (err) {
      $('login-error').textContent = err.message;
    } finally {
      $('login-btn').disabled = false;
    }
  }

  function bindLogin() {
    if (loginBound) return;
    loginBound = true;
    $('login-btn').addEventListener('click', tryLogin);
    $('login-code').addEventListener('keydown', (e) => e.key === 'Enter' && tryLogin());
    $('login-alias').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('login-code').focus();
    });
  }

  function initLogin() {
    // Bind handlers even when a saved session skips the login screen, so that
    // logging out later still leaves a working login form.
    bindLogin();
    if (user) {
      enterTexts();
      return;
    }
    show('login');
  }

  $('logout-btn').addEventListener('click', () => {
    store.remove('kt_user');
    user = null;
    connectSocket();
    show('login');
  });

  // ================= Texts =================
  async function loadProgressSummary() {
    const el = $('progress-summary');
    if (!el) return;
    if (!user || !user.token) {
      el.classList.add('hidden');
      return;
    }
    try {
      const summary = await api('/api/results/summary', { token: user.token });
      const stats = (summary && summary.stats) || {};
      const earned = Array.isArray(summary && summary.achievements) ? summary.achievements.length : 0;
      const streak = Number(stats.streakDays) || 0;
      const totalChars = Number(stats.totalChars) || 0;
      el.textContent = `Достижения ${earned}/${TOTAL_ACHIEVEMENTS} · Серия ${streak} дн. · Всего символов ${totalChars.toLocaleString('ru-RU')}`;
      el.classList.remove('hidden');
    } catch (err) {
      el.classList.add('hidden');
      if (err && err.status === 401) handleUnauthorized();
    }
  }

  async function enterTexts() {
    show('texts');
    $('texts-alias').textContent = user.alias;
    loadProgressSummary();
    if (!texts.length) {
      try {
        texts = await api('/api/texts');
      } catch (err) {
        texts = [];
        console.error(err);
      }
    }
    const grid = $('texts-list');
    grid.innerHTML = '';
    texts.forEach((t) => {
      const card = document.createElement('div');
      card.className = 'text-card';
      card.innerHTML = `
        <div class="badges">
          <span class="badge ${t.lang}">${LANG_LABELS[t.lang] || t.lang}</span>
          <span class="badge ${t.level}">${LEVEL_LABELS[t.level] || t.level}</span>
        </div>
        <h3>${escapeHtml(t.title)}</h3>
        <p>${escapeHtml(t.content)}</p>`;
      card.addEventListener('click', () => startTrainer(t));
      grid.appendChild(card);
    });
  }

  // ================= Achievements UI (rules live on the server) =================
  function showToast(meta) {
    const box = $('ach-toasts');
    if (!box) return;
    while (box.children.length >= 4) box.firstElementChild.remove(); // cap the stack
    const el = document.createElement('div');
    el.className = 'ach-toast';
    el.innerHTML =
      '<span class="toast-icon"></span><div class="toast-body"><span class="toast-label">Достижение</span><b></b><span class="toast-desc"></span></div>';
    el.querySelector('.toast-icon').textContent = meta.icon;
    el.querySelector('b').textContent = meta.title;
    el.querySelector('.toast-desc').textContent = meta.desc;
    box.appendChild(el);
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 400); // slide-out duration
    }, 2600);
  }

  function hideResultAchievements() {
    $('result-achievements').classList.add('hidden');
    $('result-ach-list').innerHTML = '';
  }

  // Shows all achievements unlocked by the student and toasts for the new ones.
  function renderResultAchievements(list, newlyIds = []) {
    const wrap = $('result-achievements');
    const listEl = $('result-ach-list');
    listEl.innerHTML = '';
    const ids = (Array.isArray(list) ? list : []).map((item) =>
      typeof item === 'string' ? item : item && item.id
    );
    if (!ids.length) {
      wrap.classList.add('hidden');
      return;
    }
    $('result-ach-count').textContent = `${ids.length} из ${TOTAL_ACHIEVEMENTS}`;
    for (const id of sortAchievementIds(ids)) {
      const meta = achievementMeta(id);
      const chip = document.createElement('span');
      chip.className = 'ach-badge';
      chip.textContent = `${meta.icon} ${meta.title}`;
      listEl.appendChild(chip);
    }
    wrap.classList.remove('hidden');

    for (const id of newlyIds) showToast(achievementMeta(id));
  }

  function handleAttemptSaved(res) {
    if (!res) return;
    const all = Array.isArray(res.achievements) ? res.achievements : res.unlocked || [];
    const newlyIds = (Array.isArray(res.unlocked) ? res.unlocked : []).map((item) =>
      typeof item === 'string' ? item : item && item.id
    );
    renderResultAchievements(all, newlyIds);
  }

  // ================= Trainer =================
  const trainer = createTrainer({
    socket,
    api,
    getUser: () => user,
    showScreen: show,
    onExit: () => {
      currentText = null;
      enterTexts();
    },
    onAttemptStart: hideResultAchievements,
    onAttemptSaved: handleAttemptSaved,
    onUnauthorized: handleUnauthorized
  });

  function startTrainer(text) {
    currentText = text;
    trainer.start(text);
  }

  $('stop-btn').addEventListener('click', () => trainer.requestFinish());
  $('again-btn').addEventListener('click', () => startTrainer(currentText));
  $('to-texts-btn').addEventListener('click', () => {
    currentText = null;
    enterTexts();
  });
  $('back-btn').addEventListener('click', () => trainer.requestLeave());

  // ================= Round state =================
  function renderRoundBar(state) {
    roundActive = Boolean(state && state.active);
    const total = state ? state.totalChars : 0;
    let share = 0;
    if (state && user) {
      const me = (state.participants || []).find((p) => p.userId === user.userId);
      if (me) share = me.share;
    }
    for (const [barId, totalId, shareId] of [
      ['round-bar', 'round-total', 'round-my-share'],
      ['trainer-round', 'trainer-round-total', 'trainer-round-share']
    ]) {
      const bar = $(barId);
      if (!roundActive) {
        bar.classList.add('hidden');
      } else {
        bar.classList.remove('hidden');
        $(totalId).textContent = total.toLocaleString('ru-RU');
        $(shareId).textContent = `${share}%`;
      }
    }
  }

  socket.on('round:state', renderRoundBar);
  socket.on('round:started', () => renderRoundBar({ active: true, totalChars: 0, participants: [] }));
  socket.on('tick', (state) => {
    // keep total/share fresh; participants share is computed server-side
    renderRoundBar(state);
  });
  socket.on('round:finished', () => renderRoundBar({ active: false }));

  // admin changed the text list → refresh for students on the selection screen
  socket.on('texts:changed', () => {
    if (!screens.texts.classList.contains('hidden')) {
      texts = [];
      enterTexts();
    }
  });

  // ================= Boot =================
  initLocale();
  initLogin();
})();
