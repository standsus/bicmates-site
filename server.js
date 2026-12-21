'use strict';
/**
 * 株式会社ビックメイツ サイト＋オンラインショップ サーバー
 *  - public/ を配信
 *  - /api/products   商品一覧
 *  - /api/checkout   Stripe Checkout セッション作成（金額はサーバー側で計算）
 *  - /api/order      注文完了画面用の最小限の注文情報
 *  - /api/webhook    Stripe からの支払い完了通知（署名検証あり）
 */
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { loadCatalog, publicCatalog, priceCart, CartError } = require('./lib/catalog');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const IS_PROD = process.env.NODE_ENV === 'production';
// 決済完了後の戻り先URLの基点。Host ヘッダーからは組み立てない（偽装対策）。
const PUBLIC_URL = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || '';
// 開発時だけ使える「決済のデモ」。本番では必ず無効。
const DEMO_CHECKOUT = !STRIPE_SECRET_KEY && process.env.CHECKOUT_MODE === 'demo' && !IS_PROD;

if (IS_PROD) {
  if (!STRIPE_SECRET_KEY || !STRIPE_WEBHOOK_SECRET) {
    console.error('[fatal] 本番環境では STRIPE_SECRET_KEY と STRIPE_WEBHOOK_SECRET が必須です。');
    process.exit(1);
  }
  if (!PUBLIC_URL.startsWith('https://')) {
    console.error('[fatal] 本番環境では PUBLIC_URL を https:// で設定してください。');
    process.exit(1);
  }
}

const stripe = STRIPE_SECRET_KEY ? require('stripe')(STRIPE_SECRET_KEY) : null;
const catalog = loadCatalog();

const DATA_DIR = path.join(__dirname, 'data');
const ORDERS_FILE = path.join(DATA_DIR, 'orders.jsonl');
const seenEvents = new Set();
try {
  for (const line of fs.readFileSync(ORDERS_FILE, 'utf8').split('\n')) {
    if (line.trim()) seenEvents.add(JSON.parse(line).eventId);
  }
} catch { /* 初回はファイルなし */ }

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // 演出用に JS から style 属性を書き換えているため 'unsafe-inline' はスタイルのみ許可
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        mediaSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        ...(IS_PROD ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    hsts: IS_PROD ? { maxAge: 15552000, includeSubDomains: true } : false,
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }),
);
app.use((req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  next();
});

/* ---------- Stripe webhook（生のリクエスト本文で署名を検証するため JSON パーサーより前） ---------- */
app.post('/api/webhook', express.raw({ type: 'application/json', limit: '256kb' }), async (req, res) => {
  if (!stripe || !STRIPE_WEBHOOK_SECRET) return res.status(503).end();
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.get('stripe-signature') || '', STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.warn('[webhook] 署名検証に失敗しました');
    return res.status(400).send('invalid signature');
  }

  try {
    if (
      (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') &&
      !seenEvents.has(event.id)
    ) {
      const s = event.data.object;
      if (s.payment_status === 'paid') {
        const record = {
          eventId: event.id,
          receivedAt: new Date().toISOString(),
          sessionId: s.id,
          paymentIntent: s.payment_intent,
          amountTotal: s.amount_total,
          currency: s.currency,
          items: s.metadata && s.metadata.items,
          customer: {
            name: s.customer_details && s.customer_details.name,
            email: s.customer_details && s.customer_details.email,
            phone: s.customer_details && s.customer_details.phone,
          },
          shipping: (s.collected_information && s.collected_information.shipping_details) || s.shipping_details || null,
        };
        await fs.promises.mkdir(DATA_DIR, { recursive: true });
        await fs.promises.appendFile(ORDERS_FILE, JSON.stringify(record) + '\n', { mode: 0o600 });
        seenEvents.add(event.id);
        console.log(`[order] 支払い完了 ${s.id} ¥${s.amount_total}`);
      }
    }
    res.json({ received: true });
  } catch (err) {
    console.error('[webhook] 処理エラー', err.message);
    res.status(500).end(); // Stripe が自動で再送する
  }
});

app.use(express.json({ limit: '10kb' }));

/* ---------- API ---------- */
app.get('/api/products', (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.json({ ...publicCatalog(catalog), paymentsEnabled: !!stripe || DEMO_CHECKOUT, demo: DEMO_CHECKOUT });
});

const checkoutLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: '短時間にアクセスが集中しています。しばらくしてからお試しください。' },
});

app.post('/api/checkout', checkoutLimiter, async (req, res) => {
  // 同一オリジン以外からの POST を拒否（CSRF 対策の補強）
  const origin = req.get('origin');
  if (origin && origin !== PUBLIC_URL) return res.status(403).json({ error: '不正なリクエストです。' });
  if (!req.is('application/json')) return res.status(415).json({ error: '不正なリクエストです。' });

  let priced;
  try {
    priced = priceCart(catalog, req.body && req.body.items);
  } catch (err) {
    if (err instanceof CartError) return res.status(400).json({ error: err.message });
    throw err;
  }

  if (DEMO_CHECKOUT) {
    console.log(`[demo] デモ注文 ¥${priced.total}`, priced.lines.map((l) => `${l.id}x${l.qty}`).join(','));
    return res.json({ url: `${PUBLIC_URL}/success.html?demo=1` });
  }
  if (!stripe) return res.status(503).json({ error: '現在オンライン決済を準備中です。お電話またはメールでご注文ください。' });

  try {
    const ship = catalog.shipping;
    const session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        locale: 'ja',
        line_items: priced.lines.map((l) => ({
          quantity: l.qty,
          price_data: {
            currency: catalog.currency,
            unit_amount: l.unitAmount,
            tax_behavior: 'inclusive',
            product_data: { name: l.name, metadata: { product_id: l.id } },
          },
        })),
        shipping_address_collection: { allowed_countries: ['JP'] },
        shipping_options: [
          {
            shipping_rate_data: {
              type: 'fixed_amount',
              display_name: priced.shippingFee === 0 ? '送料無料' : ship.label,
              fixed_amount: { amount: priced.shippingFee, currency: catalog.currency },
              tax_behavior: 'inclusive',
              delivery_estimate: {
                minimum: { unit: 'business_day', value: ship.deliveryMinDays },
                maximum: { unit: 'business_day', value: ship.deliveryMaxDays },
              },
            },
          },
        ],
        phone_number_collection: { enabled: true },
        billing_address_collection: 'auto',
        metadata: { items: priced.lines.map((l) => `${l.id}:${l.qty}`).join(',').slice(0, 500) },
        success_url: `${PUBLIC_URL}/success.html?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${PUBLIC_URL}/shop.html?canceled=1`,
      },
      { idempotencyKey: crypto.randomUUID() },
    );
    res.json({ url: session.url });
  } catch (err) {
    console.error('[checkout] Stripe エラー', err.type || '', err.message);
    res.status(502).json({ error: '決済画面を開けませんでした。時間をおいて再度お試しください。' });
  }
});

const orderLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false });
const SESSION_ID_RE = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

app.get('/api/order', orderLimiter, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const id = req.query.session_id;
  if (typeof id !== 'string' || !SESSION_ID_RE.test(id) || !stripe) return res.status(404).json({ error: 'not found' });
  try {
    const s = await stripe.checkout.sessions.retrieve(id, { expand: ['line_items'] });
    // 住所・メールなどの個人情報は返さない
    res.json({
      paid: s.payment_status === 'paid',
      status: s.status,
      amountTotal: s.amount_total,
      items: (s.line_items ? s.line_items.data : []).map((li) => ({ name: li.description, qty: li.quantity, amount: li.amount_total })),
    });
  } catch {
    res.status(404).json({ error: 'not found' });
  }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));

/* ---------- 静的ファイル ---------- */
app.use(
  express.static(path.join(__dirname, 'public'), {
    extensions: ['html'],
    dotfiles: 'ignore',
    index: 'index.html',
    setHeaders(res, file) {
      if (/\.(webp|png|jpg|woff2?)$/i.test(file)) res.setHeader('Cache-Control', 'public, max-age=604800');
    },
  }),
);

app.use((req, res) => res.status(404).sendFile(path.join(__dirname, 'public', '404.html')));

// エラー内容（スタックトレース等）は利用者に見せない
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: '不正なリクエストです。' });
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'リクエストが大きすぎます。' });
  console.error('[error]', err && err.message);
  res.status(500).json({ error: 'サーバーでエラーが発生しました。' });
});

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    const mode = stripe ? (STRIPE_SECRET_KEY.startsWith('sk_live_') ? 'Stripe 本番' : 'Stripe テスト') : DEMO_CHECKOUT ? 'デモ（決済なし）' : '決済未設定';
    console.log(`BIC MATES site: ${PUBLIC_URL}  (listening ${HOST}:${PORT}, 決済: ${mode})`);
  });
}

module.exports = app;
