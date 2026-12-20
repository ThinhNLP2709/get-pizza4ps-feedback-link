// Operate only on the visible CSA form and the matching order's open dialog.
const orderHistory = (() => {
  const visible = el => el.getClientRects().length > 0 &&
    !el.closest('[hidden], [aria-hidden="true"]') &&
    getComputedStyle(el).visibility === 'visible' &&
    (!el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  const shown = (root, selector) => [...root.querySelectorAll(selector)].filter(visible);
  const byLabel = (root, selector, text) => {
    const matches = shown(root, selector).filter(el => el.innerText.trim() === text);
    return matches.length === 1 ? matches[0] : null;
  };
  const historyTab = () => byLabel(document, '[role="tab"]', 'Order History');
  const dialogs = () => shown(document, '[role="dialog"]');
  function isOpen(id) {
    const open = dialogs();
    return open.length === 1 && orderRules.identifyDetail(open[0].innerText) === id;
  }
  const ready = () => orderRules.isCSA(location) && !!historyTab();
  const pause = () => new Promise(resolve => setTimeout(resolve, 125));

  async function waitFor(read, signal, timeout = 10000) {
    const until = performance.now() + timeout;
    do {
      if (signal.aborted || !orderRules.isCSA(location) || document.hidden) return null;
      const value = read();
      if (value) return value;
      await pause();
    } while (performance.now() < until);
    return null;
  }

  function findForm() {
    const tab = historyTab();
    if (tab?.getAttribute('aria-selected') !== 'true') return null;
    const panel = document.getElementById(tab.getAttribute('aria-controls'));
    const form = panel?.querySelector('form#profile-form');
    const field = form?.querySelector('input#profile-form_order_id');
    const search = form && byLabel(form, 'button[type="submit"]', 'Search');
    if (!field || !visible(field) || field.disabled || field.readOnly || !search || search.disabled) return null;
    return { panel, form, field, search };
  }

  function readDetail(dialog, id) {
    const text = dialog.innerText;
    const urls = shown(dialog, 'a[href]').map(el => el.getAttribute('href').trim());
    const lines = text.split(/\r?\n/).map(line => line.trim());
    for (const line of lines) {
      const val = line.replace(/^(?:feedback|survey)(?: link| url)?\s*:?\s*/i, '');
      if (orderRules.isSurvey(val)) urls.push(val);
    }
    for (const field of shown(dialog, 'input[readonly], textarea[readonly]')) urls.push(field.value.trim());
    return orderRules.result(id, text, urls);
  }

  async function inspect(id, signal) {
    // Allow the dialog to finish loading. Never reuse content from a different order.
    let missingSince;
    return await waitFor(() => {
      const open = dialogs();
      if (open.length > 1) return { state: 'blocked' };
      const dialog = open[0];
      if (!dialog || dialog.querySelector('.ant-spin-spinning, [aria-busy="true"]')) {
        missingSince = undefined;
        return null;
      }
      if (!orderRules.identifyDetail(dialog.innerText)) return null;
      const result = readDetail(dialog, id);
      if (result.state !== 'missing') return result;
      missingSince ??= performance.now();
      return performance.now() - missingSince >= 1500 ? result : null;
    }, signal) ?? { state: 'detail-timeout' };
  }

  async function lookup(id, signal) {
    if (!id || orderRules.orderId(id) !== id || !ready() || document.hidden || signal.aborted)
      return { state: 'unavailable' };
    const open = dialogs();
    if (open.length) {
      if (open.length !== 1 || orderRules.identifyDetail(open[0].innerText) !== id)
        return { state: 'blocked' };
      return inspect(id, signal);
    }

    const tab = historyTab();
    if (tab.getAttribute('aria-selected') !== 'true') tab.click();
    const controls = await waitFor(findForm, signal, 3500);
    if (!controls || signal.aborted) return { state: 'form' };
    const { panel, form, field, search } = controls;
    const hasFilters = shown(form, 'input, textarea').some(el =>
      el !== field && el.type !== 'search' && el.value.trim());
    if (hasFilters || dialogs().length) return { state: 'filters' };

    // Notify the controlled input so BO's own Search button submits its current value.
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(field, id);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    await pause();
    if (signal.aborted || document.hidden || field.value !== id ||
        !orderRules.isCSA(location) || findForm()?.search !== search || dialogs().length)
      return { state: 'changed' };
    search.click();

    const result = await waitFor(() => {
      if (field.value !== id || !field.isConnected || !visible(panel) || dialogs().length)
        return { state: 'changed' };
      if (panel.querySelector('.ant-spin-spinning, [aria-busy="true"]')) return null;
      const rows = shown(panel, 'table tbody tr').filter(row =>
        row.cells[0]?.innerText.trim().toLowerCase() === id);
      if (rows.length > 1) return { state: 'mismatch' };
      if (!rows.length) return null;
      const eyes = shown(rows[0], '[role="img"][aria-label="eye"]');
      return eyes.length === 1 ? { eye: eyes[0] } : { state: 'form' };
    }, signal);
    if (!result) return { state: 'no-match' };
    if (!result.eye) return result;
    if (signal.aborted || !result.eye.isConnected || document.hidden) return { state: 'changed' };
    result.eye.click();
    return inspect(id, signal);
  }

  return { ready, lookup, isOpen };
})();
