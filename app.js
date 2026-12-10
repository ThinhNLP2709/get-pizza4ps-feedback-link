import { FeedbackError, parseOrderId, fetchFeedback } from './feedback.js';

const $ = (id) => document.getElementById(id);
const form = $('lookup-form');
const input = $('order-input');
const resultArea = $('result-area');
let activeRequest;
let version = 0;

function setLoading(loading) {
  $('find-button').disabled = loading;
  $('find-label').textContent = loading ? 'Finding your link…' : 'Find feedback link';
  $('spinner').hidden = !loading;
  $('find-icon').hidden = loading;
  resultArea.setAttribute('aria-busy', String(loading));
}

function clearResult() {
  version += 1;
  activeRequest?.abort();
  activeRequest = undefined;
  setLoading(false);
  input.removeAttribute('aria-invalid');
  $('clear-button').hidden = !input.value;
  resultArea.removeAttribute('data-state');
  $('status-message').textContent = '';
  $('copy-status').textContent = '';
  $('copy-button').textContent = 'Copy link';
  $('success-result').hidden = true;
  $('feedback-url').value = '';
  $('result-order').textContent = '';
  $('open-link').removeAttribute('href');
  $('empty-state').hidden = false;
}

async function lookup(value) {
  clearResult();
  const requestVersion = version;
  $('empty-state').hidden = true;
  let timer;
  let timedOut = false;
  try {
    const orderId = parseOrderId(value);
    const controller = new AbortController();
    activeRequest = controller;
    setLoading(true);
    $('status-message').textContent = 'Looking up your order…';
    timer = setTimeout(() => { timedOut = true; controller.abort(); }, 15000);
    const link = await fetchFeedback(orderId, { signal: controller.signal });
    if (requestVersion !== version) return { cancelled: true };
    resultArea.dataset.state = link ? 'success' : 'empty';
    $('status-message').textContent = link
      ? 'Your feedback link is ready.'
      : 'Pizza 4P\'s returned this order without a feedback link. If your order is complete, check your delivery messages or contact Pizza 4P\'s for the link.';
    if (link) {
      $('result-order').textContent = `ORDER ${orderId}`;
      $('feedback-url').value = link;
      $('open-link').href = link;
      $('success-result').hidden = false;
    }
    return { orderId, feedbackLink: link };
  } catch (error) {
    if (requestVersion !== version) return { cancelled: true };
    const message = timedOut ? 'The request took too long. Please try again.'
      : error instanceof FeedbackError ? error.message : 'Something went wrong. Please try again.';
    resultArea.dataset.state = 'error';
    $('status-message').textContent = message;
    if (error.code === 'input') {
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    }
    return { error: message };
  } finally {
    clearTimeout(timer);
    if (requestVersion === version) { setLoading(false); activeRequest = undefined; }
  }
}

form.addEventListener('submit', (event) => { event.preventDefault(); void lookup(input.value); });
input.addEventListener('input', clearResult);
$('clear-button').addEventListener('click', () => { input.value = ''; clearResult(); input.focus(); });
$('feedback-url').addEventListener('click', () => $('feedback-url').select());
$('copy-button').addEventListener('click', async () => {
  const copyVersion = version;
  const link = $('feedback-url').value;
  if (!link) return;
  try {
    await navigator.clipboard.writeText(link);
    if (copyVersion !== version) return;
    $('copy-button').textContent = 'Copied!';
    $('copy-status').textContent = 'Link copied to clipboard.';
  } catch {
    if (copyVersion !== version) return;
    $('feedback-url').focus();
    $('feedback-url').select();
    $('copy-status').textContent = 'Copy is unavailable. Select the link above and copy it manually.';
  }
});

// Optional browser agent support shares the exact same lookup and visible state.
const context = document.modelContext;
if (context?.registerTool) {
  const lifecycle = new AbortController();
  window.addEventListener('pagehide', () => lifecycle.abort(), { once: true });
  try {
    Promise.resolve(context.registerTool({
      name: 'find_feedback_link',
      title: 'Find feedback link',
      description: 'Look up a user-provided Pizza 4P\'s order ID or tracking link and show its feedback link. Sends the order ID directly to Pizza 4P\'s.',
      inputSchema: { type: 'object', properties: { order: { type: 'string' } }, required: ['order'], additionalProperties: false },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      async execute(args) {
        if (typeof args?.order !== 'string' || args.order.length > 2048) throw new Error('Provide an order ID or tracking link.');
        input.value = args.order;
        return lookup(args.order);
      },
    }, { signal: lifecycle.signal })).catch(() => {});
  } catch { /* Optional capability; the form remains available. */ }
}
