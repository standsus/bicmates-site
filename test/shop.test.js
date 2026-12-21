'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.CHECKOUT_MODE = 'demo';
delete process.env.STRIPE_SECRET_KEY;
process.env.PUBLIC_URL = 'http://localhost:3999';

const { loadCatalog, priceCart, CartError } = require('../lib/catalog');
const cat = loadCatalog();

test('金額はサーバーの価格で計算され、送料が加算される', () => {
  const r = priceCart(cat, [{ id: 'aizu-miso-1kg', qty: 2 }]);
  assert.equal(r.subtotal, 2400);
  assert.equal(r.shippingFee, cat.shipping.flatFee);
  assert.equal(r.total, 2400 + cat.shipping.flatFee);
});

test('ブラウザから送られた価格は無視される', () => {
  const r = priceCart(cat, [{ id: 'aizu-miso-1kg', qty: 1, price: 1 }]);
  assert.equal(r.lines[0].unitAmount, 1200);
});

test('送料無料の基準額以上で送料0', () => {
  const r = priceCart(cat, [{ id: 'ouen-set', qty: 2 }]);
  assert.ok(r.subtotal >= cat.shipping.freeThreshold);
  assert.equal(r.shippingFee, 0);
});

test('同じ商品を複数行に分けても上限を超えられない', () => {
  assert.throws(() => priceCart(cat, [{ id: 'momo-2kg', qty: 5 }, { id: 'momo-2kg', qty: 1 }]), CartError);
});

for (const [name, items] of [
  ['空', []],
  ['配列でない', { id: 'x' }],
  ['存在しない商品', [{ id: 'nope', qty: 1 }]],
  ['数量0', [{ id: 'aizu-miso-1kg', qty: 0 }]],
  ['負の数量', [{ id: 'aizu-miso-1kg', qty: -3 }]],
  ['小数', [{ id: 'aizu-miso-1kg', qty: 1.5 }]],
  ['文字列の数量', [{ id: 'aizu-miso-1kg', qty: '2' }]],
  ['不正なID', [{ id: '../etc', qty: 1 }]],
  ['プロトタイプ汚染風ID', [{ id: '__proto__', qty: 1 }]],
  ['行が多すぎる', Array.from({ length: 21 }, () => ({ id: 'aizu-miso-1kg', qty: 1 }))],
]) {
  test(`不正なカートを拒否: ${name}`, () => assert.throws(() => priceCart(cat, items), CartError));
}

test('API: 商品一覧・デモ決済・不正入力', async (t) => {
  const app = require('../server');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const p = await fetch(`${base}/api/products`);
  assert.equal(p.status, 200);
  const body = await p.json();
  assert.ok(body.products.length > 0);
  assert.equal(body.demo, true);
  assert.ok(p.headers.get('content-security-policy').includes("frame-ancestors 'none'"));

  const post = (b, h = {}) => fetch(`${base}/api/checkout`, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: b });

  const ok = await post(JSON.stringify({ items: [{ id: 'aizu-miso-1kg', qty: 1 }] }));
  assert.equal(ok.status, 200);
  assert.match((await ok.json()).url, /success\.html\?demo=1$/);

  assert.equal((await post(JSON.stringify({ items: [{ id: 'nope', qty: 1 }] }))).status, 400);
  assert.equal((await post('{bad json')).status, 400);
  assert.equal((await post(JSON.stringify({ items: [] }), { origin: 'https://evil.example' })).status, 403);
  assert.equal((await fetch(`${base}/api/checkout`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'x' })).status, 415);

  assert.equal((await fetch(`${base}/api/order?session_id=../../x`)).status, 404);
  assert.equal((await fetch(`${base}/api/webhook`, { method: 'POST', body: '{}' })).status, 503);

  const nf = await fetch(`${base}/../server.js`);
  assert.notEqual(await nf.text().then((t) => t.includes('STRIPE_SECRET_KEY')), true);
  assert.equal((await fetch(`${base}/.env`)).status, 404);
  assert.equal((await fetch(`${base}/shop.html`)).status, 200);
});
