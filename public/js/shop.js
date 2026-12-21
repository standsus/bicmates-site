'use strict';
/* オンラインショップ：商品一覧・商品詳細・カート・決済への遷移
   ※ 表示する文字はすべて textContent で入れ、HTML として解釈させない */
(() => {
  const $ = (id) => document.getElementById(id);
  const yen = (n) => '¥' + Number(n).toLocaleString('ja-JP');
  const CART_KEY = 'bm_cart_v1';
  const ID_RE = /^[a-z0-9-]{1,40}$/;

  let data = null;           // /api/products の結果
  let byId = new Map();
  let cart = [];             // [{ id, qty }]
  let activeCat = 'all';
  let detailId = null, detailQty = 1;

  function el(tag, attrs = {}, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const c of children) if (c) e.append(c);
    return e;
  }

  function productImage(p, alt = '') {
    if (p.image) return el('img', { src: p.image, alt, loading: 'lazy', decoding: 'async' });
    return el('div', { class: 'ph', 'data-cat': p.category, role: 'img', 'aria-label': alt || p.name },
      el('span', { text: p.name.replace(/[（(].*$/, '') }), el('small', { text: '写真準備中' }));
  }

  const catName = (id) => (data.categories.find((c) => c.id === id) || {}).name || '';

  /* ---------- toast ---------- */
  let toastT;
  function toast(msg) {
    let t = document.querySelector('.toast');
    if (!t) { t = el('div', { class: 'toast', role: 'status' }); document.body.append(t); }
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400);
  }

  /* ---------- cart storage ---------- */
  function loadCart() {
    try {
      const raw = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw.filter((x) => x && typeof x.id === 'string' && ID_RE.test(x.id) && Number.isInteger(x.qty) && x.qty > 0).slice(0, 20);
    } catch { return []; }
  }
  function saveCart() { try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* private mode */ } }
  function reconcile() {
    // 取り扱いのなくなった商品や上限超えを補正
    cart = cart.filter((x) => byId.has(x.id) && byId.get(x.id).available)
      .map((x) => ({ id: x.id, qty: Math.min(x.qty, byId.get(x.id).maxQty) }));
    saveCart();
  }
  function addToCart(id, qty) {
    const p = byId.get(id); if (!p || !p.available) return;
    const line = cart.find((x) => x.id === id);
    const before = line ? line.qty : 0;
    const next = Math.min(before + qty, p.maxQty);
    if (line) line.qty = next; else cart.push({ id, qty: next });
    saveCart(); renderCart();
    const b = $('openCart'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
    toast(before + qty > p.maxQty ? `「${p.name}」は1回のご注文につき${p.maxQty}点までです` : 'カートに追加しました');
  }
  function setQty(id, qty) {
    const p = byId.get(id);
    cart = cart.map((x) => (x.id === id ? { id, qty: Math.max(1, Math.min(qty, p.maxQty)) } : x));
    saveCart(); renderCart();
  }
  function removeItem(id) { cart = cart.filter((x) => x.id !== id); saveCart(); renderCart(); }

  function totals() {
    const sub = cart.reduce((s, x) => s + byId.get(x.id).price * x.qty, 0);
    const ship = sub === 0 ? 0 : sub >= data.shipping.freeThreshold ? 0 : data.shipping.flatFee;
    return { sub, ship, total: sub + ship };
  }

  /* ---------- render: products ---------- */
  function renderCats() {
    const box = $('cats'); box.textContent = '';
    const all = [{ id: 'all', name: 'すべて' }, ...data.categories.filter((c) => data.products.some((p) => p.category === c.id))];
    for (const c of all) {
      box.append(el('button', { role: 'tab', 'aria-selected': String(c.id === activeCat), text: c.name,
        onclick: () => { activeCat = c.id; renderCats(); renderGrid(); } }));
    }
  }
  function renderGrid() {
    const g = $('grid'); g.textContent = '';
    const list = data.products.filter((p) => activeCat === 'all' || p.category === activeCat);
    for (const p of list) {
      const imgBtn = el('button', { class: 'card-img', 'aria-label': `${p.name}の詳細を見る`, onclick: () => openDetail(p.id) }, productImage(p, p.name));
      if (p.seasonal) imgBtn.append(el('span', { class: 'badge', text: '季節限定' }));
      if (!p.available) imgBtn.append(el('span', { class: 'badge off', text: '販売休止中' }));
      const addBtn = el('button', { class: 'btn btn-line btn-block', text: p.available ? 'カートに入れる' : '販売休止中', onclick: () => addToCart(p.id, 1) });
      if (!p.available || !data.paymentsEnabled) addBtn.disabled = true;
      g.append(el('article', { class: 'card' }, imgBtn,
        el('div', { class: 'card-body' },
          el('p', { class: 'card-cat', text: catName(p.category) }),
          el('h3', { class: 'card-name' }, el('button', { text: p.name, onclick: () => openDetail(p.id) })),
          el('p', { class: 'card-price' }, document.createTextNode(yen(p.price)), el('small', { text: '税込' })),
          el('div', { class: 'card-add' }, addBtn))));
    }
    if (!list.length) g.append(el('p', { class: 'loading', text: 'このカテゴリの商品は現在ありません。' }));
  }

  /* ---------- detail ---------- */
  const detail = $('detail');
  function openDetail(id) {
    const p = byId.get(id); if (!p) return;
    detailId = id; detailQty = 1;
    const img = $('dImg'); img.textContent = ''; img.append(productImage(p, p.name));
    $('dCat').textContent = catName(p.category) + (p.unit ? `｜${p.unit}` : '');
    $('dName').textContent = p.name;
    $('dPrice').textContent = yen(p.price);
    $('dDesc').textContent = p.description;
    $('dNote').textContent = `1回のご注文につき${p.maxQty}点まで。` + (p.seasonal ? '季節限定品のため、収穫時期に合わせて発送します。' : '');
    $('dAdd').disabled = !p.available || !data.paymentsEnabled;
    $('dAdd').textContent = p.available ? 'カートに入れる' : '販売休止中';
    updDetailQty();
    detail.showModal();
  }
  function updDetailQty() {
    const p = byId.get(detailId);
    $('dQty').textContent = String(detailQty);
    $('dMinus').disabled = detailQty <= 1;
    $('dPlus').disabled = detailQty >= p.maxQty;
  }
  $('dMinus').onclick = () => { detailQty = Math.max(1, detailQty - 1); updDetailQty(); };
  $('dPlus').onclick = () => { detailQty = Math.min(byId.get(detailId).maxQty, detailQty + 1); updDetailQty(); };
  $('dAdd').onclick = () => { addToCart(detailId, detailQty); detail.close(); };
  $('closeDetail').onclick = () => detail.close();
  detail.addEventListener('click', (e) => { if (e.target === detail) detail.close(); });

  /* ---------- cart drawer ---------- */
  const drawer = $('cart'), backdrop = $('cartBackdrop'), openBtn = $('openCart');
  function openCart() {
    backdrop.hidden = false; requestAnimationFrame(() => backdrop.classList.add('on'));
    drawer.classList.add('open'); drawer.setAttribute('aria-hidden', 'false'); openBtn.setAttribute('aria-expanded', 'true');
    drawer.querySelector('.x').focus();
  }
  function closeCart() {
    backdrop.classList.remove('on'); setTimeout(() => { backdrop.hidden = true; }, 300);
    drawer.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true'); openBtn.setAttribute('aria-expanded', 'false');
    openBtn.focus();
  }
  openBtn.onclick = openCart; $('closeCart').onclick = closeCart; backdrop.onclick = closeCart;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawer.classList.contains('open')) closeCart(); });

  function renderCart() {
    const list = $('cartList'); list.textContent = '';
    const count = cart.reduce((s, x) => s + x.qty, 0);
    $('cartCount').textContent = String(count);
    $('cartEmpty').hidden = cart.length > 0;
    for (const x of cart) {
      const p = byId.get(x.id);
      const minus = el('button', { type: 'button', 'aria-label': '数量を減らす', text: '−', onclick: () => setQty(x.id, x.qty - 1) });
      const plus = el('button', { type: 'button', 'aria-label': '数量を増やす', text: '＋', onclick: () => setQty(x.id, x.qty + 1) });
      minus.disabled = x.qty <= 1; plus.disabled = x.qty >= p.maxQty;
      list.append(el('li', { class: 'cart-item' },
        el('div', { class: 'ci-img' }, productImage(p)),
        el('div', {}, el('p', { class: 'ci-name', text: p.name }), el('p', { class: 'ci-price', text: `${yen(p.price)} × ${x.qty}` })),
        el('div', { class: 'ci-ctrl' },
          el('div', { class: 'qty sm', role: 'group', 'aria-label': `${p.name}の数量` }, minus, el('output', { text: String(x.qty) }), plus),
          el('button', { class: 'ci-rm', text: '削除', onclick: () => removeItem(x.id) }))));
    }
    const t = totals();
    $('sumSub').textContent = yen(t.sub);
    $('sumShip').textContent = t.sub === 0 ? '—' : t.ship === 0 ? '無料' : yen(t.ship);
    $('sumTotal').textContent = yen(t.total);
    const rest = data.shipping.freeThreshold - t.sub;
    $('freeHint').textContent = t.sub > 0 && rest > 0 ? `あと${yen(rest)}のお買い上げで送料無料になります` : t.sub > 0 ? '送料無料でお届けします' : '';
    $('cartError').textContent = '';
    const co = $('checkout');
    co.disabled = cart.length === 0 || !data.paymentsEnabled;
    co.textContent = data.paymentsEnabled ? 'ご購入手続きへ' : 'オンライン決済は準備中です';
  }

  /* ---------- checkout ---------- */
  let pending = false;
  $('checkout').onclick = async () => {
    if (pending || !cart.length) return;
    pending = true;
    const btn = $('checkout'); btn.disabled = true; btn.textContent = '決済画面へ移動しています…';
    $('cartError').textContent = '';
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ items: cart.map(({ id, qty }) => ({ id, qty })) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || typeof body.url !== 'string') throw new Error(body.error || '決済画面を開けませんでした。');
      const u = new URL(body.url, location.origin);
      // 遷移先は Stripe の決済画面か自サイトのみに限定
      if (!(u.origin === 'https://checkout.stripe.com' || u.origin === location.origin)) throw new Error('決済画面を開けませんでした。');
      location.assign(u.href);
    } catch (err) {
      $('cartError').textContent = err.message || '通信に失敗しました。';
      pending = false; renderCart();
    }
  };

  /* ---------- init ---------- */
  async function init() {
    try {
      const res = await fetch('/api/products', { credentials: 'same-origin' });
      if (!res.ok) throw new Error();
      data = await res.json();
    } catch {
      $('grid').textContent = '商品情報を読み込めませんでした。時間をおいて再読み込みしてください。';
      return;
    }
    byId = new Map(data.products.map((p) => [p.id, p]));
    cart = loadCart(); reconcile();
    const s = data.shipping;
    $('shipNote').textContent = `${yen(s.freeThreshold)}以上のお買い上げで送料無料`;
    $('guideShip').textContent = `全国一律 ${yen(s.flatFee)}（税込）。${yen(s.freeThreshold)}（税込）以上のお買い上げで送料無料です。`;
    $('guideDeliv').textContent = `ご注文確認後、通常${s.deliveryMinDays}〜${s.deliveryMaxDays}営業日でお届けします。季節限定の果物は収穫時期に合わせての発送となります。`;
    renderCats(); renderGrid(); renderCart();

    const q = new URLSearchParams(location.search);
    const n = $('notice');
    if (q.get('canceled')) { n.textContent = 'お支払いは完了していません。カートの中身はそのまま残っていますので、続けてお買い物いただけます。'; n.hidden = false; }
    else if (!data.paymentsEnabled) { n.textContent = 'オンライン決済は現在準備中です。ご注文はお電話（024-983-4742）またはメール（info@bicmates.com）で承ります。'; n.hidden = false; }
    else if (data.demo) { n.textContent = '【開発用デモモード】実際の決済は行われません。'; n.hidden = false; }
  }
  init();
})();
