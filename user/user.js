/* Keyboard Trainer — student interface (entry point) */
import { store, api } from '../public/common.js';
import { escapeHtml, LEVEL_LABELS, LANG_LABELS } from '../public/lib/utils.mjs';
import { initLocale } from '../public/lib/i18n.mjs';
import { createTrainer } from './trainer.js';

(() => {
  const $ = (id) => document.getElementById(id);

  const screens = {
    login: $('screen-login'),
    texts: $('screen-texts'),
    trainer: $('screen-trainer'),
    result: $('screen-result')
  };

  let user = store.get('kt_user'); // { userId, alias }
  let texts = [];
  let currentText = null;
  let roundActive = false;

  // ---- Socket ----
  const socket = window.io();

  // ================= Screens =================
  function show(name) {
    Object.values(screens).forEach((s) => s.classList.add('hidden'));
    screens[name].classList.remove('hidden');
  }

  // ================= Auth =================
  function initLogin() {
    if (user) {
      enterTexts();
      return;
    }
    show('login');
    const tryLogin = async () => {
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
        user = data;
        store.set('kt_user', data);
        enterTexts();
      } catch (err) {
        $('login-error').textContent = err.message;
      } finally {
        $('login-btn').disabled = false;
      }
    };
    $('login-btn').addEventListener('click', tryLogin);
    $('login-code').addEventListener('keydown', (e) => e.key === 'Enter' && tryLogin());
    $('login-alias').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('login-code').focus();
    });
  }

  $('logout-btn').addEventListener('click', () => {
    store.remove('kt_user');
    user = null;
    show('login');
  });

  // ================= Texts =================
  async function enterTexts() {
    show('texts');
    $('texts-alias').textContent = user.alias;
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

  // ================= Achievements (client-side for now) =================
  // Toasts fly in from the right, badges show on the result screen.
  // Progress resets on every trainer start (per spec — no server stats yet).
  const ACHIEVEMENTS = [
    { id: 'first', icon: '🔤', title: 'Первый символ', desc: 'Верный символ', check: (s) => s.chars >= 1 },
    { id: 'typist', icon: '⌨️', title: 'Печатор', desc: '10 символов', check: (s) => s.chars >= 10 },
    { id: 'skilled', icon: '🛠️', title: 'Умелец', desc: '100 символов', check: (s) => s.chars >= 100 },
    { id: 'hero', icon: '🦸', title: 'Клавиатурный герой', desc: '500 символов', check: (s) => s.chars >= 500 },
    { id: 'double', icon: '✌️', title: 'Двойное комбо', desc: 'Комбо ×2', check: (s) => s.combo >= 2 },
    { id: 'flawless', icon: '🎯', title: 'Безошибочник', desc: 'Комбо ×10', check: (s) => s.combo >= 10 },
    { id: 'balance', icon: '⚖️', title: 'Идеальный баланс', desc: 'Комбо ×25', check: (s) => s.combo >= 25 },
    { id: 'the-end', icon: '🏁', title: 'Это конец?', desc: 'Допечатать текст до конца', check: (s) => s.completed }
  ];

  function showToast(a) {
    const box = $('ach-toasts');
    if (!box) return;
    while (box.children.length >= 4) box.firstElementChild.remove(); // cap the stack
    const el = document.createElement('div');
    el.className = 'ach-toast';
    el.innerHTML =
      '<span class="toast-icon"></span><div class="toast-body"><span class="toast-label">Достижение</span><b></b><span class="toast-desc"></span></div>';
    el.querySelector('.toast-icon').textContent = a.icon;
    el.querySelector('b').textContent = a.title;
    el.querySelector('.toast-desc').textContent = a.desc;
    box.appendChild(el);
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 400); // slide-out duration
    }, 2600);
  }

  function renderResultAchievements(ach) {
    const wrap = $('result-achievements');
    const list = $('result-ach-list');
    list.innerHTML = '';
    const earned = ACHIEVEMENTS.filter((a) => ach.earned.has(a.id));
    if (!earned.length) {
      wrap.classList.add('hidden');
      return;
    }
    $('result-ach-count').textContent = `${earned.length} из ${ACHIEVEMENTS.length}`;
    earned.forEach((a) => {
      const chip = document.createElement('span');
      chip.className = 'ach-badge';
      chip.textContent = `${a.icon} ${a.title}`;
      list.appendChild(chip);
    });
    wrap.classList.remove('hidden');
  }

  // State + hooks used by the trainer module.
  function createAchievements() {
    let ach = { chars: 0, completed: false, earned: new Set() };

    function check(combo) {
      const state = { chars: ach.chars, combo, completed: ach.completed };
      for (const a of ACHIEVEMENTS) {
        if (ach.earned.has(a.id)) continue; // one-time, no duplicate toasts
        if (a.check(state)) {
          ach.earned.add(a.id);
          showToast(a);
        }
      }
    }

    return {
      reset() {
        ach = { chars: 0, completed: false, earned: new Set() };
      },
      onCorrectChar(chars, combo) {
        ach.chars = chars;
        check(combo);
      },
      onFinish(chars, combo, completed) {
        ach.chars = chars;
        if (completed) ach.completed = true; // "Это конец?" — full text only
        check(combo);
      },
      renderResult() {
        renderResultAchievements(ach);
      }
    };
  }

  // ================= Trainer =================
  const achievements = createAchievements();
  const trainer = createTrainer({
    socket,
    api,
    getUser: () => user,
    showScreen: show,
    achievements,
    onExit: () => {
      currentText = null;
      enterTexts();
    }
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
