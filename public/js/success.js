'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const yen = (n) => '¥' + Number(n).toLocaleString('ja-JP');
  const q = new URLSearchParams(location.search);
  const clearCart = () => { try { localStorage.removeItem('bm_cart_v1'); } catch { /* ignore */ } };
  // 注文IDを URL に残さない（共有・履歴からの漏れ防止）
  history.replaceState(null, '', location.pathname);

  if (q.get('demo') === '1') {
    clearCart();
    $('title').textContent = 'デモ注文が完了しました';
    $('msg').textContent = '開発用のデモモードのため、実際の決済は行われていません。';
    return;
  }
  const id = q.get('session_id') || '';
  if (!/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(id)) {
    $('title').textContent = 'ご注文情報が見つかりません';
    $('msg').textContent = 'お手数ですが、お問い合わせ（024-983-4742／info@bicmates.com）までご連絡ください。';
    return;
  }
  fetch('/api/order?session_id=' + encodeURIComponent(id), { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .then((o) => {
      if (!o.paid) {
        $('title').textContent = 'お支払いの確認待ちです';
        $('msg').textContent = 'お支払いの完了が確認でき次第、ご登録のメールアドレスへご連絡いたします。';
        return;
      }
      clearCart();
      $('title').textContent = 'ご注文ありがとうございました';
      $('msg').textContent = 'ご注文を承りました。ご登録のメールアドレスに領収書をお送りしています。商品の発送まで今しばらくお待ちください。';
      const ul = $('items');
      for (const it of o.items) {
        const li = document.createElement('li');
        const a = document.createElement('span'); a.textContent = `${it.name} × ${it.qty}`;
        const b = document.createElement('span'); b.textContent = yen(it.amount);
        li.append(a, b); ul.append(li);
      }
      ul.hidden = false;
      $('totalVal').textContent = yen(o.amountTotal);
      $('total').hidden = false;
    })
    .catch(() => {
      $('title').textContent = 'ご注文情報を表示できませんでした';
      $('msg').textContent = 'お支払いが完了している場合は、確認メールをご確認ください。ご不明な点はお問い合わせください。';
    });
})();
