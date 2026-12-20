chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'order-history' || port.sender?.id !== chrome.runtime.id ||
      port.sender.url !== chrome.runtime.getURL('panel.html')) return;
  let request;
  let watcher;
  let currentOrder;
  function stop() {
    request?.abort();
    clearInterval(watcher);
  }
  port.onDisconnect.addListener(stop);
  function checkPage() {
    if (!orderRules.isCSA(location) || document.hidden) {
      stop();
      port.disconnect();
    } else if (currentOrder && !orderHistory.isOpen(currentOrder)) {
      currentOrder = undefined;
      port.postMessage({ state: 'closed' });
    }
  }
  port.onMessage.addListener(async message => {
    if (message.type !== 'lookup' || request) return;
    currentOrder = undefined;
    request = new AbortController();
    try {
      const result = await orderHistory.lookup(message.id, request.signal);
      if (request.signal.aborted) return;
      if (result.state === 'found') currentOrder = message.id;
      port.postMessage({ ...result, id: message.id });
    } catch {
      if (!request.signal.aborted) port.postMessage({ state: 'form', id: message.id });
    } finally {
      request = null;
    }
  });
  const ready = orderHistory.ready();
  if (ready) watcher = setInterval(checkPage, 500);
  port.postMessage({ state: ready ? 'ready' : 'unavailable' });
});
