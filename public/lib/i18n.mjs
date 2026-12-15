// Tiny i18n layer: t(key, params), locale switching, ru/en dictionaries.
// New UI strings must be added to every dictionary (parity is checked by tests).

export const DICTS = {
  ru: {
    'common.ok': 'ОК',
    'common.cancel': 'Отмена',
    'common.confirm': 'Подтвердить',
    'common.error': 'Ошибка',
    'admin.deleteText.title': 'Удаление текста',
    'admin.deleteText.message': 'Удалить текст «{title}»?',
    'admin.deleteText.confirm': 'Удалить'
  },
  en: {
    'common.ok': 'OK',
    'common.cancel': 'Cancel',
    'common.confirm': 'Confirm',
    'common.error': 'Error',
    'admin.deleteText.title': 'Delete text',
    'admin.deleteText.message': 'Delete the text “{title}”?',
    'admin.deleteText.confirm': 'Delete'
  }
};

export const SUPPORTED_LOCALES = Object.keys(DICTS);
export const DEFAULT_LOCALE = 'ru';
const STORAGE_KEY = 'kt_locale';

let currentLocale = DEFAULT_LOCALE;

export function getLocale() {
  return currentLocale;
}

// Switches the active locale, persists it and updates <html lang>.
export function setLocale(locale) {
  if (!DICTS[locale]) return currentLocale;
  currentLocale = locale;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    /* storage may be unavailable (private mode) */
  }
  if (typeof document !== 'undefined') document.documentElement.lang = locale;
  return currentLocale;
}

// Restores the saved locale on boot and syncs <html lang>.
export function initLocale() {
  let saved = null;
  try {
    if (typeof localStorage !== 'undefined') saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    saved = null;
  }
  if (saved && DICTS[saved]) currentLocale = saved;
  else currentLocale = DEFAULT_LOCALE;
  if (typeof document !== 'undefined') document.documentElement.lang = currentLocale;
  return currentLocale;
}

// Looks up a key in the active dictionary, falls back to ru, then to the key itself.
export function t(key, params = {}) {
  const dict = DICTS[currentLocale] || DICTS[DEFAULT_LOCALE];
  let template = dict[key];
  if (template === undefined) template = DICTS[DEFAULT_LOCALE][key];
  if (template === undefined) return key;
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    params[name] !== undefined && params[name] !== null ? String(params[name]) : match
  );
}
