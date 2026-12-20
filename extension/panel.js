const $ = id => document.getElementById(id);
const input = $('order');
const find = $('find');
const messages = {
  input: ['Check the order ID', 'Use 24 hexadecimal characters or a Pizza 4P’s delivery tracking link.'],
  loading: ['Checking Order History…', 'Keep the CSA tab active while BO opens Order Detail.'],
  missing: ['Order found · No link shown', 'Order Detail does not display a feedback link. If the guest received a survey, they can use the link in their delivery message.'],
  ambiguous: ['Multiple links shown', 'Review the open order in BO before choosing a link.'],
  blocked: ['Another window is open', 'Close the other dialog in BO and try again.'],
  filters: ['Check your filters', 'Clear other search fields in Order History and close any open dialog.'],
  form: ['Order History unavailable', 'Check that the Order ID filter is enabled in CSA and try again.'],
  mismatch: ['Order could not be verified', 'Check the order in BO. No link was copied.'],
  changed: ['Search changed', 'Keep the same order and tab open during lookup.'],
  'no-match': ['No matching row', 'BO did not show that ID in time. Check your filters and access, then retry.'],
  'detail-timeout': ['Order Detail unavailable', 'BO did not show a verifiable order in time. Check the open tab.'],
  found: ['Feedback link found', 'The link is shown in the matching order.']
};

let channel;
let pending;
let connected = false;
let generation = 0;
let tabId;
let timer;

function reset() {
  clearTimeout(timer);
  pending = undefined;
  input.removeAttribute('aria-invalid');
  $('clear').hidden = !input.value;
  $('link').value = '';
  $('open').removeAttribute('href');
  $('status').textContent = $('detail').textContent = $('copy-status').textContent = '';
  $('success').hidden = $('result').hidden = true;
  find.disabled = !connected;
  find.removeAttribute('aria-busy');
}

function show(state, url) {
  reset();
  if (state === 'found' && !orderRules.isSurvey(url)) state = 'mismatch';
  const result = $('result');
  result.dataset.type = ['found', 'missing', 'loading'].includes(state) ? state : 'error';
  result.hidden = false;
  const message = messages[state] ?? messages.form;
  $('status').textContent = message[0];
  $('detail').textContent = message[1];
  if (state === 'input') input.setAttribute('aria-invalid', 'true');
  if (state === 'found') {
    $('link').value = $('open').href = url;
    $('success').hidden = false;
  }
}

function setConnection(state) {
  connected = state === 'ready';
  $('connection').classList.toggle('ready', connected);
  $('connection').textContent = connected ? 'CSA ready' : state === 'checking' ? 'Checking' : 'Offline';
  $('access').hidden = state !== 'unavailable';
  find.disabled = !connected || !!pending;
}

function disconnect() {
  generation++;
  channel?.disconnect();
  channel = undefined;
  reset();
  setConnection('unavailable');
}

async function connect(clearInput = false) {
  if (clearInput) input.value = '';
  disconnect();
  setConnection('checking');
  const current = generation;
  const active = () => current === generation;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!active()) return;
    tabId = tab.id;
    channel = chrome.tabs.connect(tabId, { name: 'order-history', frameId: 0 });
    channel.onDisconnect.addListener(() => {
      // Read lastError for a tab without a BO content script.
      void chrome.runtime.lastError;
      if (active()) disconnect();
    });
    channel.onMessage.addListener(msg => {
      if (!active()) return;
      if (msg.state === 'unavailable') return disconnect();
      if (msg.state === 'closed' && !pending) return reset();
      if (msg.state === 'ready') {
        clearTimeout(timer);
        return setConnection('ready');
      }
      if (!pending || msg.id !== pending || pending !== orderRules.orderId(input.value)) return;
      show(msg.state, msg.url);
    });
    timer = setTimeout(() => { if (active() && !connected) disconnect(); }, 3000);
  } catch {
    if (active()) disconnect();
  }
}

$('lookup').addEventListener('submit', event => {
  event.preventDefault();
  if (!connected || pending) return;
  const id = orderRules.orderId(input.value);
  if (!id) return show('input');
  show('loading');
  pending = id;
  find.disabled = true;
  find.setAttribute('aria-busy', 'true');
  timer = setTimeout(() => {
    disconnect();
    show('detail-timeout');
  }, 26000);
  try { channel.postMessage({ type: 'lookup', id }); }
  catch { disconnect(); }
});

function edit() {
  if (pending) void connect();
  else reset();
}
input.addEventListener('input', edit);
$('clear').addEventListener('click', () => {
  input.value = '';
  edit();
  input.focus();
});
$('retry').addEventListener('click', () => void connect());
$('copy').addEventListener('click', async () => {
  const link = $('link').value;
  if (!connected || !orderRules.isSurvey(link)) return;
  try {
    await navigator.clipboard.writeText(link);
    if ($('link').value === link) $('copy-status').textContent = 'Link copied.';
  } catch {
    if ($('link').value !== link) return;
    $('link').select();
    $('copy-status').textContent = 'Select Copy from the context menu to copy the link.';
  }
});

if (globalThis.chrome?.tabs?.connect) {
  chrome.tabs.onActivated.addListener(async info => {
    if (info.windowId === (await chrome.windows.getCurrent()).id) void connect(true);
  });
  chrome.tabs.onUpdated.addListener((id, change) => {
    if (id !== tabId) return;
    if (change.status === 'loading') { input.value = ''; disconnect(); }
    if (change.status === 'complete') void connect(true);
  });
  window.addEventListener('pagehide', disconnect);
  void connect();
} else setConnection('unavailable');
