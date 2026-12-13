(async () => {
  const theme = (value) => {
    document.documentElement.dataset.theme = value;
  };
  blReadSettings()
    .then((prefs) => theme(prefs.theme))
    .catch(blReport);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.theme) theme(changes.theme.newValue);
  });
  const params = new URLSearchParams(location.hash.slice(1));
  const href = blCleanVideoURL(params.get('url'));
  if (!href || !URL.canParse(href)) return;
  const url = new URL(href);
  if (
    url.origin !== 'https://www.bilibili.com' ||
    url.username ||
    url.password ||
    !/^\/video\/(BV\w+|av\d+)\/?$/.test(url.pathname)
  )
    return;
  document.title = params.get('title') || url.pathname;
  document.querySelector('#go').href = url.href;
  let id;
  chrome.tabs.onActivated.addListener((info) => {
    if (info.tabId === id) location.replace(url.href);
  });
  const tab = await chrome.tabs.getCurrent();
  id = tab?.id;
  if (tab?.active) location.replace(url.href);
})().catch(blReport);
