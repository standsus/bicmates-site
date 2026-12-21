'use strict';
/**
 * 商品カタログの読み込みと、カート内容の検証・金額計算。
 * 金額は必ずサーバー側のデータから計算し、ブラウザから送られた価格は一切使わない。
 */
const fs = require('node:fs');
const path = require('node:path');

const ID_RE = /^[a-z0-9-]{1,40}$/;
const MAX_LINES = 20;

class CartError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CartError';
  }
}

function loadCatalog(file = path.join(__dirname, '..', 'data', 'products.json')) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const byId = new Map();
  for (const p of raw.products) {
    if (!ID_RE.test(p.id)) throw new Error(`invalid product id: ${p.id}`);
    if (!Number.isInteger(p.price) || p.price < 50) throw new Error(`invalid price: ${p.id}`);
    if (!Number.isInteger(p.maxQty) || p.maxQty < 1) throw new Error(`invalid maxQty: ${p.id}`);
    if (byId.has(p.id)) throw new Error(`duplicate product id: ${p.id}`);
    byId.set(p.id, p);
  }
  const s = raw.shipping;
  if (!Number.isInteger(s.flatFee) || s.flatFee < 0 || !Number.isInteger(s.freeThreshold)) {
    throw new Error('invalid shipping config');
  }
  return { currency: raw.currency, shipping: s, categories: raw.categories, products: raw.products, byId };
}

/** ブラウザに返してよい項目だけを取り出す */
function publicCatalog(cat) {
  return {
    currency: cat.currency,
    shipping: {
      flatFee: cat.shipping.flatFee,
      freeThreshold: cat.shipping.freeThreshold,
      label: cat.shipping.label,
      deliveryMinDays: cat.shipping.deliveryMinDays,
      deliveryMaxDays: cat.shipping.deliveryMaxDays,
    },
    categories: cat.categories.map(({ id, name }) => ({ id, name })),
    products: cat.products.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      price: p.price,
      unit: p.unit,
      description: p.description,
      image: p.image ? `images/products/${path.basename(p.image)}` : '',
      available: !!p.available,
      seasonal: !!p.seasonal,
      maxQty: p.maxQty,
    })),
  };
}

/**
 * ブラウザから来たカートを検証して、確定した明細と金額を返す。
 * @param {unknown} items [{ id, qty }]
 */
function priceCart(cat, items) {
  if (!Array.isArray(items) || items.length === 0) throw new CartError('カートが空です。');
  if (items.length > MAX_LINES) throw new CartError('一度にご注文いただける商品の種類が多すぎます。');

  const qtyById = new Map();
  for (const it of items) {
    if (!it || typeof it !== 'object') throw new CartError('カートの内容が正しくありません。');
    const { id, qty } = it;
    if (typeof id !== 'string' || !ID_RE.test(id)) throw new CartError('カートの内容が正しくありません。');
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) throw new CartError('数量が正しくありません。');
    qtyById.set(id, (qtyById.get(id) || 0) + qty);
  }

  const lines = [];
  let subtotal = 0;
  for (const [id, qty] of qtyById) {
    const p = cat.byId.get(id);
    if (!p) throw new CartError('お取り扱いのない商品が含まれています。');
    if (!p.available) throw new CartError(`「${p.name}」は現在お取り扱いを停止しています。`);
    if (qty > p.maxQty) throw new CartError(`「${p.name}」は1回のご注文につき${p.maxQty}点までです。`);
    lines.push({ id, name: p.name, unitAmount: p.price, qty });
    subtotal += p.price * qty;
  }
  const shippingFee = subtotal >= cat.shipping.freeThreshold ? 0 : cat.shipping.flatFee;
  return { lines, subtotal, shippingFee, total: subtotal + shippingFee };
}

module.exports = { loadCatalog, publicCatalog, priceCart, CartError, ID_RE };
