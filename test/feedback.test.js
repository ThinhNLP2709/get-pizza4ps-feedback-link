import test from 'node:test';
import assert from 'node:assert/strict';
import { API_BASE, FeedbackError, parseOrderId, extractFeedbackLink, fetchFeedback } from '../feedback.js';

const id = '0123456789abcdef01234567';
const link = 'https://fb.pizza4ps.com/example-feedback';
const order = (feedback) => ({ order_id: id, feedback });

test('accepts an order ID and a real-shaped tracking URL', () => {
  assert.equal(parseOrderId(`  ${id.toUpperCase()}  `), id);
  assert.equal(parseOrderId(`https://delivery.pizza4ps.com/tracking?orderId=${id}&utm_source=sms1`), id);
  assert.equal(parseOrderId(`https://delivery.pizza4ps.com/tracking/?utm_source=sms1&orderId=${id}`), id);
});

test('rejects malformed IDs, missing IDs, duplicate IDs and unrelated URLs', () => {
  for (const value of ['', undefined, '12345', 'g'.repeat(24),
    `https://example.com/tracking?orderId=${id}`,
    `https://delivery.pizza4ps.com.evil.test/tracking?orderId=${id}`,
    `https://user@delivery.pizza4ps.com/tracking?orderId=${id}`,
    `https://delivery.pizza4ps.com:8443/tracking?orderId=${id}`,
    `https://delivery.pizza4ps.com/another-page?orderId=${id}`,
    `https://delivery.pizza4ps.com/tracking?orderId=${id}&orderId=${id}`,
    'https://delivery.pizza4ps.com/tracking', 'javascript:alert(1)']) {
    assert.throws(() => parseOrderId(value), (error) => error.code === 'input');
  }
});

test('extracts only feedback.comment, preserving the URL supplied by Pizza 4P\'s', () => {
  assert.equal(extractFeedbackLink(order({ comment: link })), link);
  assert.equal(extractFeedbackLink(order({ comment: 'http://fb.pizza4ps.com/example' })), 'http://fb.pizza4ps.com/example');
  for (const feedback of [undefined, null, {}, { comment: '' }, { comment: '   ' }]) {
    assert.equal(extractFeedbackLink(order(feedback)), null);
  }
});

test('rejects unsafe links and unexpected response shapes', () => {
  for (const comment of ['javascript:alert(1)', '//fb.pizza4ps.com/x', 'https://fb.pizza4ps.com.evil.test/x',
    'https://user:password@fb.pizza4ps.com/x', '<img src=x onerror=alert(1)>', 123]) {
    assert.throws(() => extractFeedbackLink(order({ comment })), FeedbackError);
  }
  for (const data of [null, [], {}, 'html', { error: 'Not found' }]) {
    assert.throws(() => extractFeedbackLink(data), (error) => error.code === 'response');
  }
});

test('supports the new feedback host while rejecting lookalikes and unrelated .io hosts', () => {
  const newLink = 'https://fb.pizza4ps.io/feedback-delivery/00000000-0000-4000-8000-000000000000';
  assert.equal(extractFeedbackLink(order({ comment: newLink })), newLink);
  for (const comment of ['https://fb.pizza4ps.io.evil.test/x', 'https://evilfb.pizza4ps.io/x',
    'https://other.pizza4ps.io/x', 'https://fb.pizza4ps.io@evil.test/x',
    'https://user:password@fb.pizza4ps.io/x', 'ftp://fb.pizza4ps.io/x']) {
    assert.throws(() => extractFeedbackLink(order({ comment })), (error) => error.code === 'response');
  }
});

test('calls the exact API without cookies, referrer, caching or a proxy', async () => {
  const signal = new AbortController().signal;
  const result = await fetchFeedback(id, { signal, fetchImpl: async (url, options) => {
    assert.equal(url, `${API_BASE}${id}`);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.mode, 'cors');
    assert.equal(options.signal, signal);
    return Response.json(order({ comment: link }));
  } });
  assert.equal(result, link);
});

test('maps upstream failures to actionable errors without exposing response details', async () => {
  for (const [status, code] of [[401, 'access'], [403, 'access'], [404, 'not-found'], [429, 'rate-limit'], [500, 'server']]) {
    await assert.rejects(fetchFeedback(id, { fetchImpl: async () => new Response('private upstream content', { status }) }),
      (error) => error.code === code && !error.message.includes('private upstream content'));
  }
  await assert.rejects(fetchFeedback(id, { fetchImpl: async () => new Response('<html>not JSON</html>') }),
    (error) => error.code === 'response');
  await assert.rejects(fetchFeedback(id, { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }),
    (error) => error.code === 'network');
});

test('does not send invalid input and preserves cancellation', async () => {
  let calls = 0;
  await assert.rejects(fetchFeedback('bad ID', { fetchImpl: async () => { calls++; } }), (error) => error.code === 'input');
  assert.equal(calls, 0);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(fetchFeedback(id, { signal: controller.signal, fetchImpl: async (_, options) => {
    options.signal.throwIfAborted();
  } }), (error) => error.name === 'AbortError');
});
