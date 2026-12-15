(() => {
  'use strict';
  if (document.contentType === 'text/plain') return;
  const watched = new WeakSet();
  // The renderer owns the original message and link metadata, even if its
  // displayed text is shortened or a link has been converted into a label.
  document.addEventListener(
    'bl-check-reply',
    (event) => {
      const host = event.composedPath()[0];
      if (!['bili-comment-renderer', 'bili-comment-reply-renderer'].includes(host?.localName)) return;
      function read() {
        const content = host.data?.content;
        if (typeof content?.message !== 'string') return;
        const goods = Object.values(content.jump_url || content.urls || {}).some((link) => {
          const x = link?.extra || link;
          return (
            x &&
            (Number(x.goods_cm_control) === 1 ||
              Number(x.goods_item_id) > 0 ||
              x.goods_prefetched_cache ||
              link?.is_goods)
          );
        });
        host.dispatchEvent(
          new CustomEvent('bl-reply-content', { detail: JSON.stringify([content.message, goods]) })
        );
      }
      if (!watched.has(host) && typeof host.addController === 'function') {
        watched.add(host);
        host.addController({ hostUpdated: read });
      }
      read();
    },
    true
  );
  document.addEventListener(
    'bl-check-post',
    (e) => {
      const row = e.target;
      if (!row.matches?.('.bili-dyn-list__item,.bili-dyn-item')) return;
      const vm = row.__vue__ || row.__vueParentComponent;
      const props = vm?.props || vm?.$props;
      const data = props?.item || props?.dyn || props?.data || props?.dynamic;
      if (!data?.modules) return;
      const goods = [data, data.orig].some(
        (x) => x?.modules?.module_dynamic?.additional?.type === 'ADDITIONAL_TYPE_GOODS'
      );
      row.toggleAttribute('data-bl-post-goods', goods);
    },
    true
  );
})();
