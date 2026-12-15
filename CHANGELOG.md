# Журнал изменений

Все исправления и добавления в форке `PAKAJl/Vibecoded-Multiplayer-Keyboard-Trainer`, по этапам. Ветка `main` — актуальное состояние; этапы вливались в неё fast-forward'ом.

## Этап A. Тестовый каркас, линтер, CI
Коммит: `47f4291` (ветка `phase-a/quality-baseline`)

**Добавлено**
- `server/app.js`: фабрика `createServer(options)` + `start()`/`stop()`; обычный запуск (`npm start`) через `require.main === module`, тесты поднимают сервер на случайном порту без MongoDB.
- Тесты на встроенном `node --test`:
  - `test/unit/roundManager.test.js` — старт/идемпотентность, накопление символов, доли, сортировка, завершение, пустой раунд, метаданные тика;
  - `test/integration/api.test.js` — тексты, вход ученика, вход админа, защита админ-роутов, цикл сессии и архив, socket-события набора;
  - `test-utils/server.js` — помощник для поднятия тестового сервера (in-memory режим, без БД).
- `eslint.config.js` (flat config) и скрипты `npm run lint`, `npm test`, `npm run test:watch`; `engines.node >= 20`.
- `.github/workflows/ci.yml` — lint + тесты на Node 20 для push/PR.
- Раздел «Тесты и линтер» в README.
- devDependencies: `eslint`, `@eslint/js`, `globals`, `socket.io-client`.

**Исправлено**
- `server/middleware/auth.js`: неиспользуемая переменная в `catch` (линтер).
- `user/user.js`: удалён лишний репарсинг `box.innerHTML = box.innerHTML`.
- `server/services/progressService.js`: заглушка помечена комментариями для линтера.

## Этап B. Валидация, ошибки, логирование
Коммит: `a1c5b16` (ветка `phase-b/validation`)

**Добавлено**
- `server/validation/http.js` — zod-схемы и middleware `validateBody`/`validateQuery`:
  - `userLoginSchema` (alias ≤ 24, code ≤ 128, trim, старые тексты ошибок сохранены);
  - `adminLoginSchema`, `roundFinishSchema` (label ≤ 60);
  - `textSchema` (title ≤ 80, content ≤ 20 000, lang/level по умолчанию `ru`/`easy`);
  - `resultSchema`, `resultsQuerySchema` (числа с приведением, границы, лимиты).
- `server/validation/socket.js` — `typeEventSchema`: `chars` целое 1..500 за пакет, `cpm` 0..2000, `accuracy` 0..100, длины строк, лишние поля отбрасываются.
- `server/middleware/errors.js` — `AppError(status, code, message, details)`, `asyncHandler`, JSON 404 (`not_found`) для `/api/*`, единый `errorHandler`:
  - формат ответа `{ error, code, details? }`;
  - неизвестные ошибки → 500 `internal_error` без утечки деталей;
  - битый JSON → 400 `invalid_json`, большое тело → 413 `payload_too_large`.
- `server/lib/logger.js` — логгер без зависимостей: уровни `error < warn < info < debug` (`LOG_LEVEL`, `silent` отключает вывод), JSON при `NODE_ENV=production`, текст в dev, `child()` с биндингами, безопасная сериализация `Error` и циклических объектов.
- `server/middleware/requestLogger.js` — лог каждого `/api/*` запроса (метод, путь, статус, мс, `requestId`), заголовок `X-Request-Id` (входящий валидный ID переиспользуется, иначе UUID).
- Тесты: `validation.test.js`, `errors.test.js`, `logger.test.js`, `requestLogger.test.js`, интеграционные `errors.test.js` (в т.ч. socket с мусорными и сверхбольшими пакетами).
- Зависимость runtime: `zod@^3.25.76`.

**Изменено**
- Все роуты (`users`, `admin`, `adminTexts`, `rounds`, `results`, `texts`) переведены на схемы, `asyncHandler`, `AppError`; старые тексты ошибок и статусы сохранены.
- `console.*` заменён на логгер в `server/` и `database/` (стартовый баннер остался читаемым текстом).
- Ошибки 4xx/5xx логируются с `requestId`.

## Этап C. Фронтенд на ES-модулях, общие утилиты, UI-диалоги, каркас i18n
Коммит: `4b4414a` (ветка `phase-c/frontend-modules`)

**Добавлено**
- `public/lib/utils.mjs` — `escapeHtml`, `LANG_LABELS`, `LEVEL_LABELS`, `formatDuration` (используются обоими интерфейсами и тестами).
- `public/lib/layout.mjs` — данные раскладок `KEYBOARD_LAYOUTS`, `getLayoutRows`, `buildKeyIndex` (порядок регистрации сохранён).
- `public/lib/i18n.mjs` — `t(key, params)`, `setLocale`, `getLocale`, `initLocale`, словари `ru`/`en` (паритет ключей и плейсхолдеров проверяется тестом; ключ сохраняется в `localStorage.kt_locale`, синхронизируется `<html lang>`).
- `public/ui.js` — `createFocusTrap` (Tab/Shift+Tab, Esc, возврат фокуса), `openModal`, `confirmDialog`, `alertDialog`; динамические диалоги с `role="dialog"`, `aria-modal`, `aria-labelledby/-describedby`.
- `user/keyboard.js` — рендер экранной клавиатуры и подсветка клавиши/Shift.
- `user/trainer.js` — состояние тренажёра, ввод, метрики, батчевая отправка в раунд, завершение, экран результата.
- `admin/participantsTable.js` — таблица участников (на этом этапе с прежней innerHTML-отрисовкой).
- Тесты `utils.test.mjs`, `layout.test.mjs`, `i18n.test.mjs`.

**Изменено**
- `public/common.js` стал ES-модулем (`store`, `api`, `formatDate` + реэкспорт утилит); `api` сохраняет в ошибке `code` и `details` от сервера.
- `user/index.html`, `admin/index.html`: убраны классические `common.js`, точки входа подключены как `<script type="module">`.
- `user/user.js` и `admin/admin.js` — тонкие точки входа.
- Нативные `confirm()`/`alert()` в админке заменены на `confirmDialog`/`alertDialog`; удаление текста — через новый диалог.
- Модалки админки (подпись сессии, редактор текста) получили `role="dialog"`, `aria-modal`, `aria-labelledby`, focus trap и закрытие по Esc.
- CSS модалок перенесён из `admin.css` в `public/common.css` (диалоги доступны и ученику).
- Дубли `escapeHtml` и меток языков/уровней удалены.
- Время попытки ≥ 60 с отображается как «2 мин 5 с» (через `formatDuration`).

## Этап D. Тренажёр: пауза, живые метрики, подтверждения, подсказка раскладки
Коммит: `bf1b723` (ветка `phase-d/trainer-ux`)

**Добавлено**
- `public/lib/metrics.mjs`:
  - `ActiveClock` — считает только активное время (состояния `idle`/`running`/`paused`; паузы не входят в `elapsedMs`, `start()`/`pause()`/`resume()` идемпотентны);
  - `computeCpm(chars, elapsedMs)` (минимальное окно 0.5 с), `computeAccuracy(correct, errors)`.
- `public/lib/layout.mjs`: `detectLayoutMismatch({ code, key, expected, textLang })` — определяет ввод символа другой раскладки (ru↔en) на той же физической клавише, включая пунктуацию.
- `user/index.html`: баннер `#layout-hint` (`role="status"`, `aria-live="polite"`); текст плашки паузы «⏸ Пауза — нажмите, чтобы продолжить».
- `user/user.css`: стили `.layout-hint`.
- Ключи i18n для баннера раскладки и диалогов завершения/выхода (ru + en).
- Тесты `metrics.test.mjs` (10) и тесты `detectLayoutMismatch` в `layout.test.mjs` (5).

**Изменено**
- Пауза: при `window blur`, скрытии вкладки (`visibilitychange`) и открытом диалоге подтверждения `ActiveClock` останавливается; ввод игнорируется; клик по плашке возобновляет печать с того же места. Время паузы не попадает в CPM и длительность результата.
- Живые метрики в тренажёре обновляются каждые 250 мс, пока идёт печать; на паузе/в диалоге заморожены.
- `Escape`, кнопка «Стоп» и «← К текстам» открывают `confirmDialog`:
  - «Продолжить печатать» (фокус по умолчанию) — позиция, комбо и ошибки сохраняются, таймер возобновляется, фокус с кнопки снимается;
  - «Завершить» / «Выйти» — прежнее поведение;
  - «К текстам» спрашивает только если печать уже началась (иначе выходит сразу).
- При неверной раскладке показывается баннер с подсказкой переключения; он исчезает после правильного символа или через 3 с; ошибка по-прежнему засчитывается в статистику.
- `user/user.js`: кнопка «Стоп» вызывает `trainer.requestFinish()` (исправлено в ходе браузерной проверки — сначала она всё ещё завершала попытку напрямую), «К текстам» — `trainer.requestLeave()`.

## Этап E. Таблица участников и безопасный экран для учеников
Коммит: см. `git log` (ветка `phase-e/participants-table`)

**Добавлено**
- `public/lib/sort.mjs` — `SORT_KEYS`, `DEFAULT_SORT` (`chars desc`), `sortParticipants(list, { key, dir })`, `nextSort(current, clickedKey)`:
  - сортировка по `alias` (русская коллация, без учёта регистра, натуральный порядок чисел), `chars`, `share`, `cpm`, `accuracy` в обе стороны;
  - детерминированные tie-break: псевдоним по возрастанию, затем `userId`;
  - клик по активной колонке меняет направление; новая числовая колонка начинается с `desc`, `alias` — с `asc`.
- `admin/participantsTable.js` переписан:
  - строки создаются один раз по `userId` и переиспользуются между тиками; обновляются только изменившиеся ячейки (текст через `textContent`), `innerHTML` таблицы больше не пересобирается — выделение текста не слетает, нет мерцания;
  - заголовки колонок (`th[data-sort]`) кликабельны (кнопки внутри `th`), обновляются `aria-sort` и индикатор ▲/▼;
  - плавная перестановка строк через FLIP (Web Animations API, 220 мс); при `prefers-reduced-motion: reduce` анимация отключается;
  - перестановка через `moveBefore` (при поддержке) с откатом на `insertBefore`.
- `admin/index.html`: сортируемые заголовки таблицы с `data-sort`, `aria-sort`, `scope="col"`, кнопками `.sort-btn` и индикаторами; обновлён текст настройки.
- `admin/admin.css`: стили `.sort-btn`, `.sort-indicator`, `.share-text`.
- Тесты `test/unit/sort.test.mjs` (15).

**Безопасный режим для показа ученикам**
- Настройка «Показывать статистику учеников» по умолчанию **выключена** (`kt_show_individual` = false): дашборд можно проецировать ученикам без индивидуальной статистики.
- Когда настройка выключена:
  - карточка «Участники» скрыта, `tbody` очищен (статичная строка-заглушка удаляется при инициализации);
  - всплывающие псевдонимы (`popup`) не показываются, уже показанные — очищаются при переключении;
  - остаются только общий счётчик символов за сессию, статус сессии и сводные карточки (учеников, сессий, символов, средние скорость/точность).
- При включении настройки таблица заполняется текущим состоянием раунда, сортировка и popup работают как раньше.
- README: обновлено описание вкладки «Настройки» и структуры проекта, добавлена ссылка на этот журнал.
