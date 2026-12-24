# 株式会社ビックメイツ サイト＋オンラインショップ（試作）

- `public/index.html` … コーポレートサイト（スクロールで9つの場面を巡る映画型）
- `public/shop.html` … オンラインショップ（カート・Stripe Checkout による決済）
- `server.js` … Node.js（Express）サーバー。商品API・決済・Stripe Webhook

> 商品の価格・送料・特定商取引法表記などは **仮の内容** です。公開前に必ず書き換えてください。

## 動かし方

```bash
npm install
cp .env.example .env   # 値を入れる（.env は絶対にコミットしない）
npm start              # http://localhost:3000
```

Stripe の鍵がなくても、`.env` に `CHECKOUT_MODE=demo` を書けば決済なしで画面の流れだけ確認できます。

## 決済を本番で使うまで

1. Stripe アカウントを作成し、本人確認・振込口座を登録
2. テスト用の鍵（`sk_test_…`）で購入の流れを確認
3. HTTPS のサーバーに公開し、`PUBLIC_URL` を `https://…` に設定
4. Stripe の Webhook に `https://<ドメイン>/api/webhook` を登録し、`STRIPE_WEBHOOK_SECRET` を設定
5. `data/products.json` と `public/legal/` の仮の内容を書き換え
6. 本番用の鍵（`sk_live_…`）に切り替え、`NODE_ENV=production`

## 商品の編集

`data/products.json` を編集します。価格は税込の円（整数）。写真は `public/images/products/` に置き、`image` にファイル名を書きます。

## テスト

```bash
npm test
```
