// Live participants table (admin dashboard).
// Renders rows into a <tbody>; the DOM-updating implementation lives in phase E.
import { escapeHtml } from '../public/lib/utils.mjs';

const EMPTY_TEXT = 'Пока никто не печатает…';

export function createParticipantsTable(tbody) {
  function render(list) {
    if (!list || !list.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="muted">${EMPTY_TEXT}</td></tr>`;
      return;
    }
    tbody.innerHTML = list
      .map(
        (p, i) => `
      <tr>
        <td>${i + 1}</td>
        <td><b>${escapeHtml(p.alias)}</b></td>
        <td>${p.chars.toLocaleString('ru-RU')}</td>
        <td>
          <span class="share-bar" style="width:${Math.max(p.share, 1) * 2}px"></span>
          ${p.share}%
        </td>
        <td>${p.cpm}</td>
        <td>${p.accuracy}%</td>
      </tr>`
      )
      .join('');
  }

  function clear() {
    tbody.innerHTML = '';
  }

  return { render, clear };
}
