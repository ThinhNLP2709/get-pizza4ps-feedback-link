import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../extension/' + file, import.meta.url), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const id = '0123456789abcdef01234567';
const other = 'a'.repeat(24);
const link = 'https://feedback.pizza4ps.com/feedback-delivery/00000000-0000-4000-8000-000000000000';
const title = 'Order Detail #' + id;
const rules = vm.runInNewContext(read('rules.js') + '\norderRules', { URL });

test('MV3 package uses only a side panel and BO content scripts', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['sidePanel']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.externally_connectable, undefined);
  const [content] = manifest.content_scripts;
  assert.deepEqual(content.matches, [
    'https://bo.pizza4ps.com/mms/choose-system*',
    'https://bo.pizza4ps.com/deli/*',
  ]);
  assert.equal(content.all_frames, false);
  const panel = read(manifest.side_panel.default_path);
  const files = [...panel.matchAll(/(?:src|href)="([^":]+)"/g)].map(m => m[1]);
  assert.ok(files.includes('panel.js') && files.includes('panel.css'));
  for (const name of new Set([...content.js, ...files, manifest.background.service_worker])) {
    const source = read(name);
    if (name.endsWith('.js')) {
      new vm.Script(source, { filename: name });
      assert.doesNotMatch(source, /XMLHttpRequest|fetch\s*\(|document\.cookie|localStorage|sessionStorage|chrome\.(storage|cookies|debugger|webRequest)|console\./);
    }
  }
});

test('normalizes a single ID or official tracking link and rejects ambiguous inputs', () => {
  assert.equal(rules.orderId('  ' + id.toUpperCase()), id);
  const track = 'https://delivery.pizza4ps.com/tracking?orderId=' + id;
  assert.equal(rules.orderId(track + '&utm_source=sms1'), id);
  for (const input of [null, '', 'z'.repeat(24), track + '&orderId=' + id, link,
    track.replace('.com', '.com.test'), track.replace('https:', 'http:'), 'https://example.org/' + id]) {
    assert.equal(rules.orderId(input), null);
  }
  assert.equal(rules.isCSA(new URL('https://bo.pizza4ps.com/deli/csa?lang=en')), true);
  for (const url of ['https://bo.pizza4ps.com.example.org/deli/csa', 'https://bo.pizza4ps.com/deli/store',
    'https://bo.pizza4ps.com:8080/deli/csa', 'http://bo.pizza4ps.com/deli/csa']) {
    assert.equal(rules.isCSA(new URL(url)), false);
  }
});

test('rejects credentials, unrelated hosts, wrong paths, and order mismatches', () => {
  assert.equal(rules.result(id, title, [link, link]).url, link);
  assert.equal(rules.isSurvey(link.replace('feedback.pizza4ps.com', 'fb.pizza4ps.io')), true);
  assert.equal(rules.result(other, title, [link]).state, 'mismatch');
  assert.equal(rules.result(id, title + '0', [link]).state, 'mismatch');
  assert.equal(rules.result(id, 'Order Detail #' + other + '\n' + id, [link]).state, 'mismatch');
  assert.equal(rules.result(id, title, [link, link.slice(0, -1) + '1']).state, 'ambiguous');
  for (const url of [link + '?redirect=evil', link + '#fragment', link.replace('.com', '.com.attacker.test'),
    link.replace('//', '//user@'), link.replace('https:', 'http:'), link.replace('delivery', 'data'),
    link.replace('.com', '.com:8443'), link.slice(0, -2), 'javascript:alert(1)', '']) {
    const rejected = rules.result(id, title, [url]);
    assert.equal(rejected.state, 'missing');
    assert.equal(rejected.url, undefined);
  }
});

// Synthetic CSA controls exercise the same isolated scripts that Chrome loads.
function fixture({ rowId = id, detailId = id, displayed, hidden, filter = '', text = '', duplicate = false } = {}) {
  const calls = [];
  const element = (props = {}) => ({
    getClientRects: () => [1], closest: () => null, isConnected: true,
    querySelector: () => null, querySelectorAll: () => [], ...props,
  });
  class Input {
    get value() { return this.current || ''; }
    set value(value) { this.current = value; }
  }
  const field = Object.assign(new Input(), element({ dispatchEvent: e => calls.push(e.type) }));
  const extra = element({ type: 'text', value: filter });
  let selected = false;
  let searched = false;
  let open = false;
  let time = 0;
  const tab = element({ innerText: 'Order History', click() { selected = true; calls.push('history'); },
    getAttribute: attr => attr === 'aria-controls' ? 'history-panel' : String(selected) });
  const button = element({ innerText: 'Search', click() { searched = true; calls.push('search'); } });
  const eye = element({ click() { open = true; calls.push('eye'); } });
  const form = element({
    querySelector: s => s === 'input#profile-form_order_id' ? field : null,
    querySelectorAll: s => ({
      'input, textarea': [extra, field],
      'button[type="submit"]': [button],
    })[s] || [],
  });
  const row = element({
    cells: [{ innerText: rowId }],
    querySelectorAll: s => s === '[role="img"][aria-label="eye"]' ? [eye] : [],
  });
  const panel = element({
    querySelector: s => s === 'form#profile-form' ? form : null,
    querySelectorAll: s => s === 'table tbody tr' && searched ? (duplicate ? [row, row] : [row]) : [],
  });
  const dialog = element({
    innerText: 'Order Detail #' + detailId + '\nDelivered\n' + text,
    querySelectorAll: s => s === 'a[href]' && displayed ? [element({
      getAttribute: () => displayed,
      getClientRects: () => hidden ? [] : [1],
    })] : [],
  });
  const document = {
    getElementById: name => name === 'history-panel' && selected ? panel : null,
    querySelectorAll: s => ({
      '[role="tab"]': [tab],
      '[role="dialog"]': open ? [dialog] : [],
    })[s] || [],
  };
  const scope = vm.createContext({
    URL, document, Event, HTMLInputElement: Input, getComputedStyle: () => ({ visibility: 'visible' }),
    location: new URL('https://bo.pizza4ps.com/deli/csa'),
    performance: { now: () => time }, setTimeout(fn, delay) { time += delay; fn(); },
  });
  for (const name of ['rules.js', 'lookup.js']) vm.runInContext(read(name), scope);
  const app = vm.runInContext('orderHistory', scope);
  return { calls, field, app, scope, run: () => app.lookup(id, new AbortController().signal) };
}

test('opens only the exact row and reads a visible link or explicitly reports missing', async () => {
  const ok = fixture({ displayed: link });
  assert.equal((await ok.run()).url, link);
  assert.equal(ok.field.value, id);
  assert.deepEqual(ok.calls, ['history', 'input', 'change', 'search', 'eye']);
  assert.equal(ok.app.isOpen(id), true);
  assert.equal((await ok.app.lookup(other, new AbortController().signal)).state, 'blocked');
  assert.equal((await ok.run()).url, link);
  assert.equal(ok.calls.length, 5);
  assert.equal((await fixture({ text: 'Feedback link: ' + link }).run()).url, link);
  for (const f of [fixture(), fixture({ displayed: link, hidden: true })]) {
    const result = await f.run();
    assert.equal(result.state, 'missing');
    assert.equal(result.url, undefined);
  }
});

test('does not return a link on a stale row, conflicting search, navigation, or wrong dialog', async () => {
  for (const [options, expected] of [
    [{ rowId: other }, 'no-match'], [{ duplicate: true }, 'mismatch'],
    [{ filter: 'busy' }, 'filters'], [{ detailId: other }, 'mismatch'],
  ]) {
    const f = fixture({ ...options, displayed: link });
    const result = await f.run();
    assert.equal(result.state, expected);
    assert.equal(result.url, undefined);
    if (!options.detailId) assert.ok(!f.calls.includes('eye'));
  }
  const f = fixture();
  const controller = new AbortController();
  const inFlight = f.app.lookup(id, controller.signal);
  controller.abort();
  await inFlight;
  assert.ok(!f.calls.includes('search'));
  f.scope.location = new URL('https://example.org/deli/csa');
  assert.equal((await f.run()).state, 'unavailable');
  f.scope.document.hidden = true;
  assert.equal((await f.run()).state, 'unavailable');
});
