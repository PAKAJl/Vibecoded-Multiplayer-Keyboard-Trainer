// Student trainer: typing state, live stats, round reporting and result screen.
import { formatDuration } from '../public/lib/utils.mjs';
import { createKeyboard } from './keyboard.js';

const FLUSH_MS = 180;

export function createTrainer({ socket, api, getUser, showScreen, achievements }) {
  const $ = (id) => document.getElementById(id);

  const targetBox = $('target-text');
  const progressFill = $('progress-fill');
  const focusHint = $('focus-hint');
  const statCpm = $('stat-cpm');
  const statAccuracy = $('stat-accuracy');
  const statErrors = $('stat-errors');
  const comboEl = $('combo');
  const resultCpm = $('result-cpm');
  const resultAccuracy = $('result-accuracy');
  const resultChars = $('result-chars');
  const resultTime = $('result-time');
  const trainerScreen = $('screen-trainer');
  const keyboard = createKeyboard($('keyboard'));

  // ---- Trainer state ----
  let currentText = null;
  let target = '';
  let index = 0; // current position in target
  let correctTotal = 0; // total correct keystrokes
  const counted = new Set(); // indices already counted (no re-earn after backspace)
  let errors = 0;
  let startedAt = null;
  let finished = false;
  let combo = 0; // consecutive correct keystrokes
  let pendingChars = 0; // correct chars not yet reported to the round
  let lastFlush = 0;

  // ================= Combo badge =================
  function renderCombo(anim) {
    comboEl.textContent = `Комбо x${combo}`;
    // reset animation classes, force reflow so the animation restarts
    comboEl.classList.remove('combo-pop', 'combo-shake');
    void comboEl.offsetWidth;
    if (combo > 0) {
      comboEl.classList.remove('hidden');
      if (anim === 'pop') comboEl.classList.add('combo-pop');
    } else if (anim === 'shake') {
      // show "Комбо x0" shaking, hide once the shake ends (see listener below)
      comboEl.classList.remove('hidden');
      comboEl.classList.add('combo-shake');
    } else {
      comboEl.classList.add('hidden');
    }
  }

  // registered once: hides the badge after a shake reset — never self-retriggering
  comboEl.addEventListener('animationend', (e) => {
    if (e.animationName === 'combo-shake' && combo === 0) {
      comboEl.classList.add('hidden');
    }
  });

  // ================= Rendering helpers =================
  function charEl(i) {
    return targetBox.querySelector(`.char[data-i="${i}"]`);
  }

  function updateKeyHint() {
    keyboard.clearHighlights();
    if (finished || index >= target.length) return;
    keyboard.highlightChar(target[index]);
  }

  function updateCursor() {
    targetBox.querySelectorAll('.current').forEach((el) => el.classList.remove('current'));
    const el = charEl(index);
    if (el && !finished) el.classList.add('current');
    updateKeyHint();
  }

  function updateProgress() {
    const pct = target.length ? (index / target.length) * 100 : 0;
    progressFill.style.width = `${pct}%`;
  }

  function elapsedSec() {
    if (!startedAt) return 0;
    return Math.max((Date.now() - startedAt) / 1000, 0.5);
  }

  function computeCpm() {
    return Math.round(correctTotal / (elapsedSec() / 60));
  }

  function computeAccuracy() {
    const total = correctTotal + errors;
    return total ? Math.round((correctTotal / total) * 100) : 100;
  }

  function updateStats() {
    statCpm.textContent = startedAt ? computeCpm() : 0;
    statAccuracy.textContent = `${computeAccuracy()}%`;
    statErrors.textContent = errors;
  }

  // ================= Round reporting (batched) =================
  function flushRoundBatch(force = false) {
    const user = getUser();
    if (!user || pendingChars <= 0) return;
    const now = Date.now();
    if (!force && now - lastFlush < FLUSH_MS) return;
    lastFlush = now;
    socket.emit('type', {
      userId: user.userId,
      alias: user.alias,
      chars: pendingChars,
      cpm: computeCpm(),
      accuracy: computeAccuracy()
    });
    pendingChars = 0;
  }

  // safety net: deliver accumulated chars even if typing paused
  setInterval(() => flushRoundBatch(), FLUSH_MS);

  // ================= Input =================
  function onKey(e) {
    if (trainerScreen.classList.contains('hidden')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === 'Escape') {
      finish();
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (index > 0) {
        index -= 1;
        combo = 0;
        renderCombo();
        const el = charEl(index);
        if (el) {
          el.classList.remove('ok', 'bad');
        }
        updateCursor();
        updateProgress();
      }
      return;
    }
    if (e.key.length !== 1 && e.key !== 'Enter') return;

    e.preventDefault();
    if (finished) return;

    const expected = target[index];
    const typed = e.key === 'Enter' ? '\n' : e.key;
    if (typed !== expected) {
      errors += 1;
      combo = 0;
      renderCombo('shake');
      const el = charEl(index);
      if (el) {
        el.classList.add('bad');
        setTimeout(() => el.classList.remove('bad'), 180);
      }
      updateStats();
      return;
    }

    if (startedAt === null) startedAt = Date.now();
    const el = charEl(index);
    if (el) {
      el.classList.remove('bad');
      el.classList.add('ok');
    }
    if (!counted.has(index)) {
      counted.add(index);
      correctTotal += 1;
      pendingChars += 1;
      flushRoundBatch(); // throttled inside
    }
    combo += 1;
    renderCombo('pop');
    index += 1;
    achievements.onCorrectChar(correctTotal, combo);

    updateCursor();
    updateProgress();
    updateStats();

    if (index >= target.length) finish();
  }

  // ================= Lifecycle =================
  function start(text) {
    currentText = text;
    target = text.content;
    index = 0;
    correctTotal = 0;
    counted.clear();
    errors = 0;
    startedAt = null;
    finished = false;
    pendingChars = 0;
    combo = 0;
    renderCombo();
    achievements.reset();

    // render target as spans
    targetBox.innerHTML = '';
    [...target].forEach((ch, i) => {
      const span = document.createElement('span');
      span.className = 'char';
      span.dataset.i = i;
      span.textContent = ch;
      targetBox.appendChild(span);
    });
    keyboard.render(text.lang);
    updateCursor();
    updateStats();
    progressFill.style.width = '0%';
    focusHint.classList.add('hidden');

    showScreen('trainer');
    document.addEventListener('keydown', onKey);
  }

  function finish() {
    if (finished) return;
    finished = true;
    const completed = index >= target.length;
    achievements.onFinish(correctTotal, combo, completed);
    updateKeyHint(); // clears the key highlight
    combo = 0;
    renderCombo();
    flushRoundBatch(true);
    document.removeEventListener('keydown', onKey);

    const cpm = startedAt ? computeCpm() : 0;
    const accuracy = computeAccuracy();
    const duration = startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0;

    const user = getUser();
    if (user && currentText) {
      api('/api/results', {
        method: 'POST',
        body: JSON.stringify({
          userId: user.userId,
          textId: currentText._id,
          cpm,
          accuracy,
          typedChars: correctTotal,
          errors,
          duration
        })
      }).catch(() => {}); // best-effort; progress storage is disabled for now
    }

    resultCpm.textContent = cpm;
    resultAccuracy.textContent = `${accuracy}%`;
    resultChars.textContent = correctTotal;
    resultTime.textContent = formatDuration(duration);
    achievements.renderResult();
    showScreen('result');
  }

  // Leaves the trainer without finishing the attempt (back button).
  function leave() {
    finished = true;
    flushRoundBatch(true);
    document.removeEventListener('keydown', onKey);
  }

  // ================= Global listeners (bound once) =================
  // lost focus while typing → show resume hint
  window.addEventListener('blur', () => {
    if (startedAt && !finished && !trainerScreen.classList.contains('hidden')) {
      focusHint.classList.remove('hidden');
    }
  });
  focusHint.addEventListener('click', () => focusHint.classList.add('hidden'));
  targetBox.addEventListener('click', () => focusHint.classList.add('hidden'));

  return { start, finish, leave };
}
