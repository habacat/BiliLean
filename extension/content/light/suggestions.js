// Search only after the user edits the site's main search box. History
// filters, live room numbers and the native header keep their own behavior.
function blSearchSuggestions(form, input) {
  'use strict';
  const { node } = blCards;
  const list = node('div', 'bl-suggestions');
  list.id = 'bl-search-suggestions';
  list.hidden = true;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', '搜索联想');
  input.autocomplete = 'off';
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-expanded', 'false');
  form.append(list);

  let timer, request, selected;
  let enabled = false,
    composing = false,
    edited = false;
  blPage.settings
    .then((prefs) => {
      enabled = prefs.searchSuggestions;
    })
    .catch(blReport);
  function close() {
    clearTimeout(timer);
    request?.abort();
    timer = request = selected = null;
    input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-expanded', 'false');
    list.hidden = true;
    list.replaceChildren();
  }
  function current(term) {
    return (
      enabled &&
      !composing &&
      !document.hidden &&
      blConnected() &&
      document.documentElement.hasAttribute('data-bl-theme') &&
      document.activeElement === input &&
      input.value.trim() === term
    );
  }
  function show(rows, term) {
    const seen = new Set();
    const needle = term.toLowerCase();
    for (const row of rows.slice(0, 40)) {
      // Ignore the service's HTML highlight and any destination it supplies.
      const value = typeof row?.value === 'string' ? row.value.trim() : '';
      const key = value.toLowerCase();
      if (!value || value.length > 120 || row.is_ad || row.ad_info || seen.has(key)) continue;
      seen.add(key);
      const option = node('div');
      option.id = list.id + '-' + seen.size;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      const at = key.indexOf(needle);
      if (at < 0) option.textContent = value;
      else
        option.append(
          value.slice(0, at),
          node('mark', '', value.slice(at, at + term.length)),
          value.slice(at + term.length)
        );
      list.append(option);
      if (seen.size === 10) break;
    }
    if (!seen.size) return;
    list.hidden = false;
    list.scrollTop = 0;
    input.setAttribute('aria-expanded', 'true');
  }
  async function lookup(term) {
    timer = null;
    if (!current(term)) return;
    const ctrl = (request = new AbortController());
    try {
      const url = new URL('https://api.bilibili.com/x/web-interface/suggest');
      url.search = new URLSearchParams({ term, highlight: '0' });
      const response = await fetch(url, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(3500)])
      });
      if (!response.ok || ctrl.signal.aborted) return;
      const body = await response.json();
      const rows = body?.data?.result?.tag;
      if (
        request === ctrl &&
        current(term) &&
        body?.code === 0 &&
        body.data?.code === 0 &&
        Array.isArray(rows)
      )
        show(rows, term);
    } catch {
      // A slow or unavailable suggestion service must not prevent a search.
    } finally {
      if (request === ctrl) request = null;
    }
  }
  function schedule() {
    close();
    const term = input.value.trim();
    if (term && term.length <= 100 && current(term)) timer = setTimeout(() => lookup(term), 180);
  }
  function choose(option) {
    input.value = option.textContent;
    close();
    form.requestSubmit();
  }
  input.addEventListener('compositionstart', () => {
    composing = true;
    close();
  });
  input.addEventListener('compositionend', () => {
    composing = false;
    schedule();
  });
  input.addEventListener('input', (e) => {
    edited = true;
    if (!e.isComposing) schedule();
  });
  input.addEventListener('click', () => {
    if (edited && list.hidden && !timer && !request) schedule();
  });
  input.addEventListener('keydown', (e) => {
    if (composing || e.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && (!list.hidden || timer || request)) {
      e.preventDefault();
      close();
    } else if (e.key === 'Enter' && selected) {
      e.preventDefault();
      choose(selected);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (list.hidden) {
        if (!timer && !request && input.value.trim() && enabled) schedule();
        return;
      }
      e.preventDefault();
      selected?.setAttribute('aria-selected', 'false');
      selected =
        e.key === 'ArrowDown'
          ? selected?.nextElementSibling || list.firstElementChild
          : selected?.previousElementSibling || list.lastElementChild;
      selected.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', selected.id);
      selected.scrollIntoView({ block: 'nearest' });
    }
  });
  list.addEventListener('mousedown', (e) => e.preventDefault());
  list.addEventListener('click', (e) => {
    const option = e.target.closest('[role=option]');
    if (option && list.contains(option)) choose(option);
  });
  form.addEventListener('submit', (e) => {
    if (composing) e.preventDefault();
    close();
  });
  input.addEventListener('blur', close);
  window.addEventListener('pagehide', close);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) close();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.searchSuggestions)
      enabled = blPreference('searchSuggestions', changes.searchSuggestions.newValue);
    if (!enabled || changes.enabled?.newValue === false) close();
  });
  return close;
}
