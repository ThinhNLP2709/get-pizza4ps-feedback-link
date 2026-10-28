export const API_BASE = 'https://api.pizza4ps.com/v2/api/order/history/';
const ORDER_ID = /^[a-f\d]{24}$/i;

export class FeedbackError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'FeedbackError';
    this.code = code;
  }
}

export function parseOrderId(input) {
  const value = typeof input === 'string' ? input.trim() : '';
  if (!value) throw new FeedbackError('Enter an order ID or a tracking link to continue.', 'input');
  if (ORDER_ID.test(value)) return value.toLowerCase();

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new FeedbackError('Use the 24-character order ID or the full Pizza 4P\'s tracking link.', 'input');
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.hostname !== 'delivery.pizza4ps.com' ||
      url.username || url.password || url.port || !['/tracking', '/tracking/'].includes(url.pathname)) {
    throw new FeedbackError('Please paste a tracking link from delivery.pizza4ps.com.', 'input');
  }
  const ids = url.searchParams.getAll('orderId');
  if (ids.length !== 1 || !ORDER_ID.test(ids[0])) {
    throw new FeedbackError('This tracking link needs one valid 24-character orderId.', 'input');
  }
  return ids[0].toLowerCase();
}

export function extractFeedbackLink(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Object.hasOwn(data, 'order_id')) {
    throw new FeedbackError('Pizza 4P\'s returned an unexpected response. Please try again later.', 'response');
  }
  const comment = data.feedback?.comment;
  if (comment == null || comment === '') return null;
  if (typeof comment !== 'string') throw new FeedbackError('The feedback link is not in a supported format.', 'response');
  const value = comment.trim();
  if (!value) return null;
  let url;
  try { url = new URL(value); } catch {
    throw new FeedbackError('The order does not contain a valid feedback link.', 'response');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      !(url.hostname === 'pizza4ps.com' || url.hostname.endsWith('.pizza4ps.com') ||
        url.hostname === 'fb.pizza4ps.io')) {
    throw new FeedbackError('The order returned an unsupported feedback link.', 'response');
  }
  return value;
}

export async function fetchFeedback(orderId, { signal, fetchImpl = fetch } = {}) {
  const id = parseOrderId(orderId);
  let response;
  try {
    response = await fetchImpl(`${API_BASE}${id}`, {
      method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store',
      referrerPolicy: 'no-referrer', headers: { Accept: 'application/json' }, signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new FeedbackError('Could not reach Pizza 4P\'s. Check your connection and try again. The service may also be temporarily unavailable.', 'network');
  }
  if (response.status === 404) throw new FeedbackError('Order not found. Check the order ID or try the original tracking link.', 'not-found');
  if (response.status === 429) throw new FeedbackError('Too many requests. Please wait a minute before trying again.', 'rate-limit');
  if (response.status === 401 || response.status === 403) throw new FeedbackError('Pizza 4P\'s is not allowing this lookup right now. Please try the original tracking link.', 'access');
  if (!response.ok) throw new FeedbackError('Pizza 4P\'s is temporarily unavailable. Please try again later.', 'server');
  let data;
  try { data = await response.json(); } catch {
    throw new FeedbackError('Pizza 4P\'s returned an unreadable response. Please try again later.', 'response');
  }
  return extractFeedbackLink(data);
}
