// ==UserScript==
// @name         SkipFlow for YouTube (iPhone)
// @namespace    https://github.com/dalong-dev/skipflow-tv
// @version      1.3.3
// @description  Speed up and mute YouTube ads, reload the video when Skip appears and resume, keep your playback speed, SponsorBlock.
// @match        *://*.youtube.com/*
// @match        *://youtube.com/*
// @include      *://m.youtube.com/*
// @run-at       document-end
// @grant        GM.xmlHttpRequest
// @downloadURL  https://dalong-dev.github.io/skipflow-tv/ios/skipflow-youtube.user.js
// ==/UserScript==
(function () {
if (window.__skipflowUserscript) return;
window.__skipflowUserscript = true;
/* SkipFlow TV：拡張機能の chrome.* API の代わり（保存先はアプリ本体 / なければ localStorage） */
function SkipFlowTVChrome() {
  'use strict';
  var N = window.SkipFlowNative;
  var listeners = [];

  function readArea(a) {
    try { return JSON.parse(N ? N.storageGet(a) : (localStorage.getItem('skipflow_' + a) || '{}')) || {}; }
    catch (e) { return {}; }
  }
  function writeArea(a, o) {
    var s = JSON.stringify(o);
    if (N) N.storageSet(a, s); else localStorage.setItem('skipflow_' + a, s);
  }
  function fire(ch, name) {
    listeners.slice().forEach(function (fn) { try { fn(ch, name); } catch (e) { /* noop */ } });
  }
  function keyList(keys) { return Array.isArray(keys) ? keys : [keys]; }
  function area(name) {
    return {
      get: function (keys) {
        var d = readArea(name);
        if (keys == null) return Promise.resolve(d);
        var out = {};
        keyList(keys).forEach(function (k) { if (k in d) out[k] = d[k]; });
        return Promise.resolve(out);
      },
      set: function (obj) {
        var d = readArea(name), ch = {};
        Object.keys(obj).forEach(function (k) {
          var v = JSON.parse(JSON.stringify(obj[k]));
          ch[k] = { oldValue: d[k], newValue: v };
          d[k] = v;
        });
        writeArea(name, d);
        fire(ch, name);
        return Promise.resolve();
      },
      remove: function (keys) {
        var d = readArea(name), ch = {};
        keyList(keys).forEach(function (k) { ch[k] = { oldValue: d[k] }; delete d[k]; });
        writeArea(name, d);
        fire(ch, name);
        return Promise.resolve();
      }
    };
  }

  var local = area('local');

  /* 統計（拡張機能版の background.js と同じ集計） */
  var chain = Promise.resolve();
  function addStat(m) {
    chain = chain.then(function () {
      return local.get('stats').then(function (r) {
        var st = r.stats || { since: new Date().toISOString(), total: { count: 0, savedSec: 0 }, services: {} };
        var sv = st.services[m.service] || (st.services[m.service] = { count: 0, savedSec: 0, categories: {} });
        var sec = isFinite(m.savedSec) && m.savedSec > 0 ? Math.min(m.savedSec, 3600) : 0;
        st.total.count++; st.total.savedSec += sec;
        sv.count++; sv.savedSec += sec;
        sv.categories[m.category] = (sv.categories[m.category] || 0) + 1;
        return local.set({ stats: st });
      });
    }).catch(function () {});
  }

  /* SponsorBlock（動画IDのハッシュ先頭4文字だけを送る） */
  function sha256Hex(text) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    });
  }
  // ユーザースクリプト（GM.xmlHttpRequest が使える環境）ではそれで取得し、サイトの制限を受けないようにする
  function getText(url) {
    if (typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function') {
      return new Promise(function (resolve, reject) {
        GM.xmlHttpRequest({
          method: 'GET', url: url,
          onload: function (r) { resolve({ status: r.status, text: r.responseText }); },
          onerror: function () { reject(new Error('SponsorBlock request failed')); }
        });
      });
    }
    return fetch(url, { credentials: 'omit' }).then(function (res) {
      return res.text().then(function (text) { return { status: res.status, text: text }; });
    });
  }
  function fetchSegments(videoId, categories) {
    return sha256Hex(videoId).then(function (h) {
      return getText('https://sponsor.ajay.app/api/skipSegments/' + h.slice(0, 4) +
        '?categories=' + encodeURIComponent(JSON.stringify(categories)) +
        '&actionTypes=' + encodeURIComponent(JSON.stringify(['skip'])));
    }).then(function (res) {
      if (res.status === 404) return [];
      if (res.status < 200 || res.status >= 300) throw new Error('SponsorBlock HTTP ' + res.status);
      var data = JSON.parse(res.text);
      var item = Array.isArray(data) && data.find(function (d) { return d.videoID === videoId; });
      return item ? item.segments : [];
    });
  }

  return {
    storage: {
      sync: area('sync'),
      local: local,
      onChanged: { addListener: function (fn) { listeners.push(fn); } }
    },
    runtime: {
      id: 'skipflow-tv',
      sendMessage: function (msg) {
        if (msg && msg.type === 'stat') { addStat(msg); return Promise.resolve(); }
        if (msg && msg.type === 'sb') {
          return fetchSegments(msg.videoId, msg.categories)
            .then(function (segments) { return { ok: true, segments: segments }; })
            .catch(function (e) { return { ok: false, error: String(e) }; });
        }
        return Promise.resolve();
      },
      openOptionsPage: function () { if (N) N.openSettings(); }
    }
  };
}

var chrome = SkipFlowTVChrome();
window.__sfErrors = window.__sfErrors || [];
try {
/* 表示言語（日本語 / 英語）。HTML・コードは日本語で書き、英語表示のときだけこの辞書で置き換える */
(function (g) {
  'use strict';
  const CMS = g.CMS = g.CMS || {};

  const EN = {
    /* ---- 通知（動画の上） ---- */
    '{0}しました': '{0} ✓',
    '{0}秒後に{1}します': '{1} in {0}s',
    'キャンセル': 'Cancel',
    'スキップを取り消しました': 'Skip cancelled',
    '広告を{0}倍速で再生中': 'Playing ad at {0}x',
    '（ミュート）': ' (muted)',
    '広告をミュート中': 'Ad muted',
    '広告中は速度を変更できません': "Speed can't be changed during ads",
    '再生速度 {0}x': 'Speed {0}x',
    'SponsorBlock：{0}をスキップしました': 'SponsorBlock: skipped {0}',
    'イントロをスキップ': 'Skip intro',
    'あらすじをスキップ': 'Skip recap',
    '本編前の映像をスキップ': 'Skip pre-play',
    '次のエピソードへ移動': 'Next episode',
    '視聴を続行': 'Keep watching',
    '広告をスキップ': 'Skip ad',
    'バナー広告を閉じ': 'Close banner ad',
    '再生を続行': 'Continue playback',
    'カスタムボタンを押': 'Press custom button',
    'スポンサー': 'sponsor', '自己宣伝': 'self-promotion', '登録のお願い': 'subscribe reminder',
    'イントロ': 'intro', 'エンドカード': 'end cards', '予告 / あらすじ': 'Preview / recap',
    '音楽以外の部分': 'non-music section', '余談': 'filler',

    /* ---- 時間・統計 ---- */
    '{0}時間{1}分': '{0}h {1}m',
    '{0}分{1}秒': '{0}m {1}s',
    '{0}秒': '{0}s',
    '{0}回 / {1}': '{0} / {1}',
    '{0}回': '{0}',
    '合計 {0}回 ・ 推定 {1} 短縮': 'Total {0} skips · about {1} saved',
    '（{0} から）': '(since {0})',
    'まだ記録はありません。': 'No records yet.',
    '統計をリセットしますか？': 'Reset statistics?',
    'すべての設定を初期値に戻しますか？': 'Reset all settings to defaults?',
    '読み込めませんでした: ': 'Could not import: ',
    '広告（倍速）': 'Ads (sped up)', '広告スキップボタン': 'Ad skip button', 'バナー広告': 'Banner ads',
    'イントロ / OP': 'Intro', 'あらすじ': 'Recap', '本編前映像': 'Pre-play', 'エンディング / 次へ': 'Credits / next',
    '視聴継続の確認': '"Still watching?"', '一時停止の確認': '"Video paused"', 'カスタム': 'Custom',
    'SB: スポンサー': 'SB: Sponsor', 'SB: 自己宣伝': 'SB: Self-promo', 'SB: 登録のお願い': 'SB: Interaction',
    'SB: イントロ': 'SB: Intro', 'SB: エンドカード': 'SB: Outro', 'SB: 予告 / あらすじ': 'SB: Preview',
    'SB: 音楽以外': 'SB: Non-music', 'SB: 余談': 'SB: Filler',

    /* ---- ポップアップ ---- */
    'Alt+Shift+K でも切り替えできます': 'You can also toggle with Alt+Shift+K',
    '{0} / {1} キーで再生速度を変更（{2}刻み）': 'Change speed with {0} / {1} keys (step {2})',
    'S / D キーで再生速度を変更': 'Change speed with S / D keys',
    '好みの速度を記憶して維持': 'Remember and keep my speed',
    '画面に通知を表示': 'Show on-screen notices',
    'YouTube で SponsorBlock を使う': 'Use SponsorBlock on YouTube',
    '回スキップ': 'skips',
    '短縮（推定）': 'saved (est.)',
    '閉じる': 'Close',
    '☕ Ko-fi で応援する': '☕ Support on Ko-fi',
    '詳細設定': 'Settings',
    '統計をリセット': 'Reset stats',
    '☕ 開発を応援する（Ko-fi）': '☕ Support development (Ko-fi)',
    'これまでに合計 {0} を短縮しました。役に立っていたら、コーヒー1杯分の応援をいただけると開発の励みになります。':
      "You've saved {0} so far. If SkipFlow helps you, buying me a coffee keeps development going.",

    /* ---- 設定画面 ---- */
    'SkipFlow 詳細設定': 'SkipFlow Settings',
    '全般': 'General', '再生速度': 'Playback speed', 'ボタンの文言': 'Button text',
    'カスタムセレクタ': 'Custom selectors', 'バックアップ・統計': 'Backup & stats', '☕ 応援する': '☕ Support',
    '保存しました': 'Saved',
    '表示言語': 'Language',
    '自動（ブラウザの言語）': 'Auto (browser language)',
    '拡張機能を有効にする': 'Enable the extension',
    'Alt+Shift+K でも切り替えできます（chrome://extensions/shortcuts で変更可）。':
      'You can also toggle with Alt+Shift+K (change it at chrome://extensions/shortcuts).',
    'スキップ時に画面上へ通知を表示': 'Show an on-screen notice when skipping',
    '通知の位置': 'Notice position',
    '右上': 'Top right', '左上': 'Top left', '右下': 'Bottom right', '左下': 'Bottom left',
    '通知の表示時間': 'Notice duration',
    '監視間隔': 'Check interval',
    '短いほど素早く反応しますが、わずかに負荷が増えます。': 'Shorter reacts faster but uses slightly more CPU.',
    'デバッグログをコンソールに出力': 'Write debug logs to the console',
    'YouTube・Netflix・Prime Video の動画で使えます。別の速度変更の拡張機能（Video Speed Controller など）と同じキーを使う場合は、そちらをオフにしてください（両方が反応して2段階変わります）。':
      'Works on YouTube, Netflix and Prime Video. If another speed extension (e.g. Video Speed Controller) uses the same keys, turn it off — otherwise both react and the speed changes twice.',
    '好みの速度を記憶して、サイトに 1.0 倍へ戻されたら自動で戻す': 'Remember my speed and restore it when the site resets to 1.0x',
    '次の動画やエピソードに移っても同じ速度で再生します。サイトの速度メニューで変えた場合はその速度を新しく記憶します。':
      "Keeps the same speed on the next video or episode. Choosing a speed in the site's own menu becomes the new remembered speed.",
    'キーボードで速度を変える': 'Change speed with the keyboard',
    '速くするキー': 'Faster key', '遅くするキー': 'Slower key', '1.0倍 ⇄ 直前の速度': '1.0x ⇄ previous speed',
    '1回で変わる幅': 'Step size', '0.25（1.25 など）': '0.25 (1.25 etc.)',
    '最低速度': 'Minimum speed', '最高速度': 'Maximum speed',
    '現在の速度の表示': 'Current speed indicator',
    '動画の隅に表示': 'Show in the video corner',
    '常に表示': 'Always', '1.0倍以外のときだけ': 'Only when not 1.0x', '表示しない': 'Never',
    '表示位置': 'Position', '濃さ': 'Opacity',
    '速度を変えた直後の1.5秒だけ、はっきり表示されます。': 'It becomes fully visible for 1.5 seconds after a speed change.',
    '速度を変えたときに通知も出す': 'Also show a notice when the speed changes',
    'Netflix では S キーが「イントロをスキップ」の操作キーですが、この拡張機能がイントロを自動スキップするので代わりになります。':
      'On Netflix the S key normally means "Skip Intro"; SkipFlow skips intros automatically, so nothing is lost.',
    '広告': 'Ads',
    '広告を倍速で再生する': 'Speed up ads',
    '広告の再生速度': 'Ad playback speed',
    '倍': 'x',
    '広告中はミュート': 'Mute during ads',
    'スキップが出たら画面を更新して、広告の前の位置から再生する': 'When Skip appears, reload the page and resume from before the ad',
    '広告が続くときは5回まで更新し、その後は早送りにします。全画面で見ていたときは、更新後も全画面に戻します（Esc で終了）。オンの間は、下の自動で押す機能は使いません。':
      'Reloads up to 5 times while ads keep appearing, then falls back to speeding them up. Full screen is restored after reloading (Esc to exit). While this is on, the automatic press below is not used.',
    '全画面を続けています（Esc で終了）': 'Staying in full screen (Esc to exit)',
    '広告の前の位置から再生します': 'Resuming from before the ad',
    '広告が続くため、早送りに切り替えます': 'Ads keep coming, so switching to fast playback',
    '「スキップ」ボタンを自動で押す': 'Press the "Skip" button automatically',
    'スキップするまでの待ち時間': 'Delay before skipping',
    '秒': 's',
    '動画上のバナー広告を閉じる': 'Close banner ads on the video',
    '広告の最後まで一気にシークする（強力・非推奨）': 'Seek straight to the end of ads (aggressive, not recommended)',
    'YouTube 側の広告ブロック検知に引っかかる可能性があります。': "May trigger YouTube's ad-block detection.",
    'YouTube の広告ブロック検知（「広告ブロッカーは YouTube の利用規約に違反しています」）が表示されることがあるため、初期設定はオフです。':
      'Off by default because it can trigger YouTube\'s "Ad blockers violate YouTube\'s Terms of Service" warning.',
    '広告をスキップできます。ボタンを押してください': 'You can skip this ad now. Press the button.',
    '広告をスキップできます（Enter キー）': 'You can skip this ad (press Enter)',
    '広告をスキップできます（決定ボタン）': 'You can skip this ad (press OK)',
    'YouTube に拒否されてスキップできないことや、警告が出ることがあります。警告が出たらオフにしてください。':
      'YouTube may reject the click or show a warning. Turn this off if you see the warning.',
    'スキップできるようになったら知らせる': 'Tell me when an ad can be skipped',
    'YouTube は拡張機能による自動クリックを受け付けないため、ボタンは自分で押してください（PC は Enter キー、テレビは決定ボタン）。':
      'YouTube does not accept clicks made by extensions, so please press the button yourself (Enter on PC, OK on TV).',
    '広告が終わった後の再生速度': 'Speed after ads',
    '広告前の速度に戻す': 'Restore the speed before the ad', '指定した速度にする': 'Use a fixed speed',
    '指定速度': 'Fixed speed',
    'その他': 'Other',
    '「動画が一時停止されました。続きを視聴しますか？」を自動で続行': 'Auto-continue "Video paused. Continue watching?"',
    '広告をスキップしないチャンネル（1行に1つ。チャンネル名 または @ハンドル）': "Channels whose ads aren't skipped (one per line: channel name or @handle)",
    '@応援したいチャンネル': '@channel-to-support',
    'SponsorBlock（動画内の宣伝・イントロなど）': 'SponsorBlock (in-video sponsors, intros, etc.)',
    'SponsorBlock を使う': 'Use SponsorBlock',
    '外部サービス sponsor.ajay.app に、動画IDのハッシュ先頭4文字だけを送って区間データを取得します（動画IDそのものは送りません）。':
      'Fetches segment data from sponsor.ajay.app by sending only the first 4 characters of a hash of the video ID (never the video ID itself).',
    'スポンサー（案件）': 'Sponsor', '自己宣伝・グッズ': 'Self-promotion / merch', '高評価・登録のお願い': 'Like / subscribe reminders',
    'イントロ / オープニング': 'Intro', 'エンドカード / エンディング': 'End cards / credits',
    '音楽動画の音楽以外の部分': 'Non-music parts of music videos', '余談・脱線': 'Filler / tangents',
    'これより短い区間はスキップしない': "Don't skip segments shorter than",
    '区間データ提供：': 'Segment data: ',
    '（CC BY-NC-SA 4.0）。SkipFlow は SponsorBlock の公式拡張機能ではありません。':
      ' (CC BY-NC-SA 4.0). SkipFlow is not an official SponsorBlock extension.',
    '広告（広告つきプラン）': 'Ads (ad-supported plan)',
    '高すぎると止まることがあります。4〜8倍がおすすめです。': 'Too high may stall playback; 4–8x is recommended.',
    '自動スキップ': 'Auto skip',
    'イントロ（オープニング曲）': 'Intro (opening song)',
    '本編前の映像': 'Pre-play video',
    'エンディング → 次のエピソードへ': 'Credits → next episode',
    '「視聴を続けますか？」を自動で続行': 'Auto-continue "Are you still watching?"',
    '1秒以上にすると、通知に「キャンセル」ボタンが出ます。': 'With 1 second or more, the notice shows a "Cancel" button.',
    '広告後の再生速度': 'Speed after ads',
    '広告の「スキップ」ボタンを自動で押す': 'Press the ad "Skip" button automatically',
    'サイトのデザインが変わってもボタンを見つけられるよう、ボタンに書かれた文言でも判定します。1行に1つ、部分一致で判定します。':
      'Buttons are also found by their text, so skipping keeps working when a site changes its design. One per line, partial match.',
    'エンディング / 次のエピソード': 'Credits / next episode',
    '広告のスキップ（広告中のみ使用）': 'Ad skip (used only during ads)',
    'カスタムセレクタ（上級者向け）': 'Custom selectors (advanced)',
    'CSS セレクタを1行に1つ。「広告の目印」が表示されている間は広告として倍速・ミュートします。「押すボタン」は見えた時点で自動クリックします。':
      'One CSS selector per line. While an "ad indicator" is visible the video is treated as an ad (sped up / muted). "Buttons to press" are clicked as soon as they appear.',
    'YouTube：広告の目印': 'YouTube: ad indicator', 'YouTube：押すボタン': 'YouTube: buttons to press',
    'Netflix：広告の目印': 'Netflix: ad indicator', 'Netflix：押すボタン': 'Netflix: buttons to press',
    'Prime Video：広告の目印': 'Prime Video: ad indicator', 'Prime Video：押すボタン': 'Prime Video: buttons to press',
    '設定を書き出す': 'Export settings', '設定を読み込む': 'Import settings', '設定を初期値に戻す': 'Reset to defaults',
    '統計': 'Statistics', 'サービス': 'Service', '種類': 'Type', '回数': 'Count',
    '開発を応援する': 'Support development',
    'SkipFlow は無料で使えます。役に立っていたら、Ko-fi からコーヒー1杯分の応援をいただけると、サイトの仕様変更への対応や新機能の励みになります。':
      'SkipFlow is free. If it helps you, a coffee on Ko-fi keeps it updated when sites change and helps fund new features.'
  };

  const uiLang = () => {
    try { return (chrome.i18n && chrome.i18n.getUILanguage()) || navigator.language || 'en'; }
    catch (e) { return 'en'; }
  };
  CMS.lang = /^ja/i.test(uiLang()) ? 'ja' : 'en';
  CMS.setLang = (pref) => {
    CMS.lang = pref === 'ja' || pref === 'en' ? pref : (/^ja/i.test(uiLang()) ? 'ja' : 'en');
    return CMS.lang;
  };

  // 日本語の原文（{0} などの差し込みあり）を現在の言語で返す
  CMS.t = (ja, ...args) => {
    let s = CMS.lang === 'en' && Object.prototype.hasOwnProperty.call(EN, ja) ? EN[ja] : ja;
    args.forEach((a, i) => { s = s.split(`{${i}}`).join(String(a)); });
    return s;
  };

  // ページ内の日本語テキストと title / placeholder / aria-label を置き換える
  CMS.translatePage = (root = document) => {
    document.documentElement.lang = CMS.lang;
    if (CMS.lang !== 'en') return;
    const swap = (txt) => {
      const key = txt.trim();
      if (!key || !Object.prototype.hasOwnProperty.call(EN, key)) return null;
      const lead = txt.match(/^\s*/)[0], tail = txt.match(/\s*$/)[0];
      return lead + EN[key] + tail;
    };
    const walker = document.createTreeWalker(root.body || root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const n of nodes) {
      if (n.parentNode && /^(SCRIPT|STYLE|TEXTAREA)$/.test(n.parentNode.nodeName)) continue;
      const r = swap(n.nodeValue);
      if (r != null) n.nodeValue = r;
    }
    for (const el of (root.body || root).querySelectorAll('[title],[placeholder],[aria-label]')) {
      for (const a of ['title', 'placeholder', 'aria-label']) {
        const v = el.getAttribute(a);
        const r = v && swap(v);
        if (r != null) el.setAttribute(a, r);
      }
    }
    const tr = swap(document.title);
    if (tr != null) document.title = tr;
  };
})(globalThis);

} catch (e) { window.__sfErrors.push('i18n: ' + (e && e.message)); }
try {
/* 設定の既定値とユーティリティ（content script / popup / options / background 共通） */
(function (g) {
  'use strict';

  const DEFAULTS = {
    version: 10,
    enabled: true,
    ui: {
      toast: true,               // 画面上に通知を出す
      toastPosition: 'top-right',
      toastDurationMs: 2500,
      pollMs: 250,               // 監視間隔
      debug: false,
      language: 'auto'           // 表示言語: auto（ブラウザに合わせる） / ja / en
    },
    speed: {
      enabled: true,             // 再生速度コントロール
      keys: true,                // キーで速度変更
      fasterKey: 'd',
      slowerKey: 's',
      resetKey: 'r',             // 1.0倍 ⇄ 直前の速度
      step: 0.25,
      min: 0.25,
      max: 4,
      remember: true,            // サイトに1.0へ戻されても好みの速度に戻す
      toast: true,               // 速度変更時に通知を表示
      indicator: 'always',       // 動画の隅に現在の速度: always / notNormal（1.0以外のみ） / off
      indicatorPosition: 'top-left',
      indicatorOpacity: 0.5
    },
    youtube: {
      enabled: true,
      ads: {
        speedUp: true,           // 広告を倍速再生
        speed: 16,               // 倍率（Chrome の上限は 16）
        mute: true,              // 広告中ミュート
        reloadOnSkip: true,      // スキップが出たら画面を更新し、広告前の位置から再生（オンの間は clickSkip を使わない）
        clickSkip: false,        // 「スキップ」ボタンを自動クリック（YouTube に拒否されることがある）
        skipDelaySec: 1.5,       // スキップボタンが出てから押すまでの待ち時間（秒）
        seekToEnd: false,        // 広告の末尾へシーク（強力だが検知されやすい）
        closeOverlay: true       // バナー広告を閉じる
      },
      restore: { mode: 'restore', rate: 1 },  // 広告後の速度: restore=元に戻す / fixed=指定値
      autoContinue: true,        // 「動画が一時停止されました」を自動で続行
      whitelistChannels: [],     // 広告スキップしないチャンネル（応援したいチャンネル）
      sponsorBlock: {
        enabled: false,          // SponsorBlock（外部サービス）を使う
        minLengthSec: 1,
        categories: {
          sponsor: true,
          selfpromo: false,
          interaction: false,
          intro: false,
          outro: false,
          preview: false,
          music_offtopic: false,
          filler: false
        }
      }
    },
    netflix: {
      enabled: true,
      ads: { speedUp: true, speed: 4, mute: true },
      skip: {
        intro: true,             // イントロ（オープニング曲）
        recap: true,             // あらすじ
        preplay: true,           // 本編前の映像
        credits: false,          // エンディング → 次のエピソード
        stillWatching: true      // 「視聴を続けますか？」
      },
      skipDelaySec: 0,
      restore: { mode: 'restore', rate: 1 }
    },
    prime: {
      enabled: true,
      ads: { speedUp: true, speed: 4, mute: true, clickSkip: true },
      skip: {
        intro: true,
        recap: true,
        credits: false           // 次のエピソードへ
      },
      skipDelaySec: 0,
      restore: { mode: 'restore', rate: 1 }
    },
    keywords: {
      intro: ['イントロをスキップ', 'オープニングをスキップ', 'OPをスキップ', 'Skip Intro', 'Skip Opening'],
      recap: ['あらすじをスキップ', '前回のあらすじをスキップ', '要約をスキップ', '振り返りをスキップ', 'Skip Recap', 'Skip Summary'],
      credits: ['次のエピソード', 'エンディングをスキップ', 'クレジットをスキップ', 'Next Episode', 'Skip Credits'],
      adSkip: ['広告をスキップ', 'スキップ', 'Skip Ad', 'Skip Ads', 'Skip']
    },
    customSelectors: {
      youtube: { adIndicator: [], skipButtons: [] },
      netflix: { adIndicator: [], skipButtons: [] },
      prime: { adIndicator: [], skipButtons: [] }
    }
  };

  const clone = (o) => JSON.parse(JSON.stringify(o));

  // 既定値の形を保ったまま保存値を重ねる（未知のキーや型違いは捨てる）
  function merge(base, over) {
    if (Array.isArray(base)) return Array.isArray(over) ? over.slice() : base.slice();
    if (base && typeof base === 'object') {
      const out = {};
      for (const k of Object.keys(base)) {
        out[k] = over && typeof over === 'object' && k in over ? merge(base[k], over[k]) : clone(base[k]);
      }
      return out;
    }
    if (over === undefined || over === null || typeof over !== typeof base) return base;
    return over;
  }

  const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
  function set(obj, path, val) {
    const ks = path.split('.');
    let o = obj;
    for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]] = o[ks[i]] || {};
    o[ks[ks.length - 1]] = val;
  }

  async function load() {
    const { settings } = await chrome.storage.sync.get('settings');
    const s = merge(DEFAULTS, settings || {});
    // v5 より前の設定：YouTube の広告は16倍速で流し、スキップボタンは1.5秒待って押す（以後は利用者の変更を尊重）
    if (settings && !(settings.version >= 5)) {
      s.youtube.ads.speedUp = true;
      s.youtube.ads.speed = 16;
      s.youtube.ads.clickSkip = true;
      s.youtube.ads.skipDelaySec = 1.5;
    } else if (settings && s.youtube.ads.skipDelaySec === { 5: 2, 6: 0.5, 7: 1 }[settings.version]) {
      s.youtube.ads.skipDelaySec = 1.5;   // 前の初期値（2秒 / 0.5秒 / 1秒）のままなら1.5秒にする
    }
    // v10 より前の設定：スキップは押さず、出たら画面を更新する。それまでは16倍速で流す
    // （共通ファイル。iPhone 版を作り直すときは、自動で押す設定もオフになる点に注意）
    if (settings && !(settings.version >= 10)) {
      s.youtube.ads.speedUp = true;
      s.youtube.ads.speed = 16;
      s.youtube.ads.clickSkip = false;
      s.youtube.ads.reloadOnSkip = true;
    }
    s.version = DEFAULTS.version;
    if (g.CMS.setLang) g.CMS.setLang(s.ui.language);
    return s;
  }
  async function save(s) {
    await chrome.storage.sync.set({ settings: s });
  }

  // 寄付リンク（Ko-fi）。YOUR_KOFI_ID のままだと非表示になります
  const DONATE_URL = 'https://ko-fi.com/dalong_dev';
  const donateUrl = () => (/YOUR_KOFI_ID/.test(DONATE_URL) ? null : DONATE_URL);
  // 寄付の案内を出す短縮時間の節目（時間）
  const DONATE_MILESTONES_H = [1, 5, 10, 24, 50, 100, 250, 500];

  const SERVICE_LABELS ={ youtube: 'YouTube', netflix: 'Netflix', prime: 'Prime Video' };
  const CATEGORY_LABELS = {
    ads: '広告（倍速）',
    adSkip: '広告スキップボタン',
    overlay: 'バナー広告',
    intro: 'イントロ / OP',
    recap: 'あらすじ',
    preplay: '本編前映像',
    credits: 'エンディング / 次へ',
    stillWatching: '視聴継続の確認',
    autoContinue: '一時停止の確認',
    custom: 'カスタム',
    sb_sponsor: 'SB: スポンサー',
    sb_selfpromo: 'SB: 自己宣伝',
    sb_interaction: 'SB: 登録のお願い',
    sb_intro: 'SB: イントロ',
    sb_outro: 'SB: エンドカード',
    sb_preview: 'SB: 予告 / あらすじ',
    sb_music_offtopic: 'SB: 音楽以外',
    sb_filler: 'SB: 余談'
  };

  function formatDuration(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const t = g.CMS.t || ((ja, ...a) => a.reduce((x, v, i) => x.split(`{${i}}`).join(v), ja));
    if (h) return t('{0}時間{1}分', h, m);
    if (m) return t('{0}分{1}秒', m, s);
    return t('{0}秒', s);
  }

  g.CMS = Object.assign(g.CMS || {}, {
    DEFAULTS, clone, merge, get, set, load, save, SERVICE_LABELS, CATEGORY_LABELS, formatDuration,
    DONATE_URL, donateUrl, DONATE_MILESTONES_H
  });
})(globalThis);

} catch (e) { window.__sfErrors.push('defaults: ' + (e && e.message)); }
try {
/* content script 共通処理：設定の読み込み、要素探索、クリック、倍速制御、通知 */
(function () {
  'use strict';
  const CMS = globalThis.CMS;
  let settings = CMS.clone(CMS.DEFAULTS);
  let ready = false;

  CMS.settings = () => settings;
  CMS.ready = () => ready;
  CMS.alive = () => {
    try { return !!(chrome.runtime && chrome.runtime.id); } catch (e) { return false; }
  };
  CMS.log = (...a) => { if (settings.ui.debug) console.log('[SkipFlow]', ...a); };

  /* ---------- 要素ユーティリティ ---------- */
  CMS.visible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0.05;
  };

  CMS.qsa = (selectors, root = document) => {
    const list = Array.isArray(selectors) ? selectors : [selectors];
    const out = [];
    for (const sel of list) {
      if (!sel || !sel.trim()) continue;
      try { out.push(...root.querySelectorAll(sel)); } catch (e) { CMS.log('不正なセレクタ', sel); }
    }
    return out;
  };
  CMS.visibleAll = (selectors, root) => CMS.qsa(selectors, root).filter(CMS.visible);
  CMS.anyVisible = (selectors, root) => CMS.qsa(selectors, root).some(CMS.visible);

  const norm = (t) => (t || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
  CMS.textOf = (el) => norm(`${el.innerText || el.textContent || ''} ${el.getAttribute('aria-label') || ''}`);
  CMS.matches = (text, keywords) => {
    const t = norm(text);
    return (keywords || []).some((k) => { const n = norm(k); return n && t.includes(n); });
  };
  // ボタンの文言から種類を判定
  CMS.categorize = (text) => {
    const k = settings.keywords;
    if (CMS.matches(text, k.recap)) return 'recap';
    if (CMS.matches(text, k.credits)) return 'credits';
    if (CMS.matches(text, k.intro)) return 'intro';
    return null;
  };
  CMS.buttonsByText = (root, keywords) =>
    CMS.qsa('button, [role="button"]', root || document)
      .filter((el) => CMS.visible(el) && CMS.matches(CMS.textOf(el), keywords));

  CMS.click = (el) => {
    const base = { bubbles: true, cancelable: true, view: window };
    try {
      el.dispatchEvent(new PointerEvent('pointerdown', base));
      el.dispatchEvent(new MouseEvent('mousedown', base));
      el.dispatchEvent(new PointerEvent('pointerup', base));
      el.dispatchEvent(new MouseEvent('mouseup', base));
    } catch (e) { /* noop */ }
    el.click();
  };

  /* ---------- 統計 ---------- */
  CMS.stat = (service, category, savedSec = 0) => {
    if (!CMS.alive()) return;
    try {
      chrome.runtime.sendMessage({ type: 'stat', service, category, savedSec }).catch(() => {});
    } catch (e) { /* 拡張機能の再読み込み後など */ }
  };

  /* ---------- 通知（トースト） ---------- */
  let host, box;
  function ensureToast() {
    const parent = document.fullscreenElement || document.documentElement;
    if (!host) {
      host = document.createElement('div');
      host.id = 'cm-skipper-toast';
      const sh = host.attachShadow({ mode: 'open' });
      // innerHTML を使わない（ページ側で Trusted Types が有効なサイトでも動くように）
      const style = document.createElement('style');
      style.textContent = `
        .wrap{position:fixed;z-index:2147483647;display:flex;flex-direction:column;gap:8px;pointer-events:none;
              font:13px/1.4 system-ui,"Segoe UI","Hiragino Sans","Yu Gothic UI",sans-serif}
        .top-right{top:72px;right:20px;align-items:flex-end}.top-left{top:72px;left:20px}
        .bottom-right{bottom:96px;right:20px;align-items:flex-end}.bottom-left{bottom:96px;left:20px}
        .t{pointer-events:auto;display:flex;align-items:center;gap:10px;background:rgba(20,20,24,.88);color:#fff;
           padding:9px 14px;border-radius:10px;box-shadow:0 4px 16px rgba(0,0,0,.35);border-left:4px solid #e53935;
           animation:in .18s ease-out;max-width:360px}
        .t button{all:unset;cursor:pointer;background:#fff;color:#111;font-weight:600;padding:3px 10px;border-radius:6px}
        .t button:hover{background:#ddd}
        @keyframes in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
        @media (max-width:600px){.top-right,.top-left{top:56px}.t{font-size:12px;max-width:80vw}}`;
      box = document.createElement('div');
      box.className = 'wrap';
      sh.append(style, box);
    }
    box.className = `wrap ${settings.ui.toastPosition}`;
    if (host.parentNode !== parent) parent.appendChild(host);
  }

  CMS.toast = (msg, opts = {}) => {
    if (!settings.ui.toast && !opts.force) return { remove() {} };
    ensureToast();
    const item = document.createElement('div');
    item.className = 't';
    const span = document.createElement('span');
    span.textContent = msg;
    item.append(span);
    const remove = () => item.remove();
    if (opts.action) {
      const b = document.createElement('button');
      b.textContent = opts.action.label;
      b.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); opts.action.onClick(); remove(); });
      item.append(b);
    }
    box.append(item);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(remove, opts.duration || settings.ui.toastDurationMs);
    return { remove };
  };

  /* ---------- ボタンを（必要なら遅延付きで）クリック ---------- */
  const clickState = new WeakMap();      // el -> {state, at, tries}
  const cancelledUntil = {};             // `${service}:${category}` -> 時刻
  const pendingKeys = {};                // 待ち時間中の種類（ボタンが作り直されても待ちを最初からやり直さない）

  CMS.trySkip = (el, o) => {
    // o: { service, category, label, delaySec, video: () => HTMLVideoElement,
    //      find: () => 今あるボタンの配列（待つ間に作り直される場合）, verify: () => 本当にスキップできたか }
    if (!CMS.visible(el)) return false;
    const key = `${o.service}:${o.category}`;
    const now = Date.now();
    if (cancelledUntil[key] && cancelledUntil[key] > now) return false;
    if (pendingKeys[key]) return false;
    const st = clickState.get(el);
    if (st) {
      if (st.state === 'pending') return false;
      if (st.state === 'done' && (now - st.at < 2500 || st.tries >= 3)) return false;
    }

    const doClick = () => {
      const targets = o.find ? o.find() : (el.isConnected ? [el] : []);
      if (!targets.length) return;
      el = targets[0];
      const prev = clickState.get(el);
      const tries = prev && prev.tries ? prev.tries : 0;
      const v = o.video ? o.video() : null;
      const t0 = v ? v.currentTime : null;
      for (const b of targets) if (b.isConnected) CMS.click(b);
      clickState.set(el, { state: 'done', at: Date.now(), tries: tries + 1 });
      if (o.verify) {                        // 結果を確かめてから通知・記録する
        setTimeout(() => {
          if (!o.verify()) return;
          CMS.toast(CMS.t('{0}しました', CMS.t(o.label)));
          CMS.stat(o.service, o.category, 0);
        }, 1000);
        return;
      }
      if (tries > 0) return;                 // 再試行時は通知・統計なし
      CMS.toast(CMS.t('{0}しました', CMS.t(o.label)));
      CMS.log('click', o.category, el);
      if (v && t0 != null && ['intro', 'recap', 'preplay', 'adSkip'].includes(o.category)) {
        // 再生位置の跳び幅から短縮時間を推定
        setTimeout(() => {
          const jump = v.currentTime - t0 - 1.5 * (v.playbackRate || 1);
          CMS.stat(o.service, o.category, jump > 1 ? jump : 0);
        }, 1500);
      } else {
        CMS.stat(o.service, o.category, 0);
      }
    };

    const delay = Math.max(0, (o.delaySec || 0) * 1000);
    if (delay > 0) {
      clickState.set(el, { state: 'pending', at: now, tries: 0 });
      pendingKeys[key] = true;
      let timer = null;
      const t = delay < 1000 ? { remove() {} } : CMS.toast(CMS.t('{0}秒後に{1}します', o.delaySec, CMS.t(o.label)), {
        force: true,
        duration: delay,
        action: {
          label: CMS.t('キャンセル'),
          onClick: () => {
            clearTimeout(timer);
            delete pendingKeys[key];
            cancelledUntil[key] = Date.now() + 60000;  // 1分間は同じ種類を再スキップしない
            clickState.set(el, { state: 'done', at: Date.now(), tries: 99 });
            CMS.toast(CMS.t('スキップを取り消しました'), { force: true });
          }
        }
      });
      timer = setTimeout(() => {
        t.remove();
        delete pendingKeys[key];
        const c = clickState.get(el);
        if (c && c.state === 'pending') { clickState.delete(el); doClick(); }
      }, delay);
    } else {
      doClick();
    }
    return true;
  };

  /* ---------- 広告中の倍速・ミュート制御 ---------- */
  CMS.AdSpeeder = class {
    constructor(service) {
      this.service = service;
      this.active = false;
      this.touched = new Map();   // video -> {rate, muted}
    }
    enter(video, rate, mute, restore) {
      if (!video) return;
      if (!this.active) {
        this.active = true;
        this.start = performance.now();
        this.rate = rate || 1;
        this.restore = restore;
        CMS.toast(rate ? CMS.t('広告を{0}倍速で再生中', rate) + (mute ? CMS.t('（ミュート）') : '') : CMS.t('広告をミュート中'));
      }
      if (!this.touched.has(video)) this.touched.set(video, { rate: video.playbackRate, muted: video.muted });
      if (rate && Math.abs(video.playbackRate - rate) > 0.01) {
        try { video.playbackRate = rate; } catch (e) { CMS.log('速度変更失敗', e); }
      }
      if (mute && !video.muted) video.muted = true;
    }
    exit() {
      if (!this.active) return;
      const elapsed = (performance.now() - this.start) / 1000;
      const pref = this.speed ? this.speed.preferred() : null;
      for (const [v, st] of this.touched) {
        try {
          let r = this.restore && this.restore.mode === 'fixed' ? this.restore.rate : st.rate;
          if (!r || (this.rate > 2 && Math.abs(r - this.rate) < 0.01)) r = 1;
          if (pref) r = pref;              // 好みの速度を記憶しているならそれを優先
          v.playbackRate = r;
          v.muted = st.muted;
        } catch (e) { /* noop */ }
      }
      CMS.stat(this.service, 'ads', elapsed * Math.max(0, this.rate - 1));
      this.touched.clear();
      this.active = false;
    }
  };

  /* ---------- 再生速度コントロール（S / D / R キー、速度の維持） ---------- */
  CMS.Speed = class {
    constructor(service, getVideo) {
      this.service = service;
      this.getVideo = getVideo;
      this.pref = null;          // 好みの速度（サービスごとに保存）
      this.lastUser = 0;         // 最後にユーザーが操作した時刻
      this.beforeReset = null;
      this.inAd = false;
      this.consumed = new Set();
      chrome.storage.local.get('speedPrefs').then(({ speedPrefs }) => {
        const p = speedPrefs && speedPrefs[service];
        if (typeof p === 'number' && this.pref == null) this.pref = p;
      }).catch(() => {});
      window.addEventListener('pointerdown', () => { this.lastUser = Date.now(); }, true);
      window.addEventListener('keydown', (e) => this.onKey(e), true);
      window.addEventListener('keyup', (e) => {
        if (this.consumed.delete(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); }
      }, true);
      // 速度表示：定期更新とスクロール・リサイズ時の追従
      CMS.run(() => this.updateIndicator());
      let raf = 0;
      const follow = () => {
        if (raf || !this.badge || this.badge.style.display === 'none') return;
        raf = requestAnimationFrame(() => { raf = 0; this.updateIndicator(); });
      };
      window.addEventListener('scroll', follow, { capture: true, passive: true });
      window.addEventListener('resize', follow, { passive: true });
      document.addEventListener('fullscreenchange', () => this.updateIndicator());
    }

    /* 動画の隅に小さく半透明で現在の速度を出す */
    updateIndicator() {
      const S = settings, c = S.speed;
      const v = this.active(S) && c.indicator !== 'off' ? this.getVideo() : null;
      const r = v && v.getBoundingClientRect();
      const show = v && r.width > 160 && r.height > 90 && r.bottom > 0 && r.top < innerHeight &&
        !(c.indicator === 'notNormal' && Math.abs(v.playbackRate - 1) < 0.01);
      if (!show) { if (this.badge) this.badge.style.display = 'none'; return; }

      if (!this.badge) {
        this.badge = document.createElement('div');
        this.badge.id = 'cm-skipper-speed';
        this.badge.style.cssText = 'all:initial;position:fixed;z-index:2147483646;pointer-events:none;' +
          'font:600 12px/1.6 system-ui,"Segoe UI","Hiragino Sans",sans-serif;color:#fff;' +
          'background:rgba(0,0,0,.45);padding:0 7px;border-radius:6px;letter-spacing:.02em;' +
          'transition:opacity .25s;white-space:nowrap;';
      }
      if (!this.rateWatched) this.rateWatched = new WeakSet();
      if (!this.rateWatched.has(v)) {
        this.rateWatched.add(v);
        v.addEventListener('ratechange', () => { this.flashUntil = Date.now() + 1500; this.updateIndicator(); });
      }
      const parent = document.fullscreenElement || document.documentElement;
      if (this.badge.parentNode !== parent) parent.appendChild(this.badge);

      const rate = Math.round(v.playbackRate * 100) / 100;
      const text = `${Number.isInteger(rate) && rate < 10 ? rate.toFixed(1) : rate}x`;
      if (this.badge.textContent !== text) this.badge.textContent = text;

      const pos = c.indicatorPosition, m = 10;
      const top = Math.max(r.top, 0), bottom = Math.min(r.bottom, innerHeight);
      const right = pos.endsWith('right');
      const atBottom = pos.startsWith('bottom');
      this.badge.style.left = `${right ? r.right - m : r.left + m}px`;
      this.badge.style.top = `${atBottom ? bottom - m : top + m}px`;
      this.badge.style.transform = `translate(${right ? '-100%' : '0'}, ${atBottom ? '-100%' : '0'})`;
      // 速度が変わった直後だけはっきり見せ、普段は控えめに
      this.badge.style.opacity = String(Date.now() < (this.flashUntil || 0) ? 1 : c.indicatorOpacity);
      this.badge.style.display = 'block';
    }

    active(S) { return S.enabled && S.speed.enabled && S[this.service].enabled; }
    preferred() {
      const S = settings;
      return this.active(S) && S.speed.remember && this.pref ? this.pref : null;
    }

    save() {
      clearTimeout(this.saveTimer);
      this.saveTimer = setTimeout(async () => {
        if (!CMS.alive()) return;
        try {
          const { speedPrefs } = await chrome.storage.local.get('speedPrefs');
          await chrome.storage.local.set({ speedPrefs: { ...(speedPrefs || {}), [this.service]: this.pref } });
        } catch (e) { /* noop */ }
      }, 400);
    }

    onKey(e) {
      this.lastUser = Date.now();
      const S = settings, c = S.speed;
      if (!this.active(S) || !c.keys) return;
      if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
      const t = e.composedPath ? e.composedPath()[0] : e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const k = (e.key || '').toLowerCase();
      const action = k === c.fasterKey ? 1 : k === c.slowerKey ? -1 : k === c.resetKey ? 0 : null;
      if (action === null) return;
      const v = this.getVideo();
      if (!v) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.consumed.add(e.code);
      if (this.inAd) { CMS.toast(CMS.t('広告中は速度を変更できません'), { force: c.toast, duration: 1200 }); return; }

      const r = v.playbackRate;
      let next;
      if (action === 0) {
        if (Math.abs(r - 1) < 0.01) next = this.beforeReset || 1;
        else { this.beforeReset = r; next = 1; }
      } else {
        const st = c.step > 0 ? c.step : 0.25;
        next = action > 0 ? (Math.floor(r / st + 1e-6) + 1) * st : (Math.ceil(r / st - 1e-6) - 1) * st;
      }
      next = Math.round(Math.min(c.max, Math.max(c.min, next)) * 100) / 100;
      try { v.playbackRate = next; } catch (err) { return; }
      this.pref = next;
      this.save();
      if (c.toast) CMS.toast(CMS.t('再生速度 {0}x', next), { force: true, duration: 1200 });
    }

    watchLoads(video) {
      if (!this.watched) this.watched = new WeakSet();
      if (this.watched.has(video)) return;
      this.watched.add(video);
      const mark = () => { this.lastLoad = Date.now(); };
      for (const ev of ['loadstart', 'emptied', 'loadedmetadata']) video.addEventListener(ev, mark);
    }

    tick(S, video, isAd) {
      if (this.inAd && !isAd) this.lastUser = 0;   // 広告明けの速度変化はユーザー操作扱いしない
      this.inAd = isAd;
      if (!this.active(S) || !S.speed.remember || isAd || !video) return;
      this.watchLoads(video);
      const now = Date.now();
      if (video.currentSrc !== this.lastSrc) { this.lastSrc = video.currentSrc; this.lastLoad = now; }
      const r = video.playbackRate;
      // 動画の読み込み直後の速度変化はサイトによるリセットとみなす
      const userRecent = now - this.lastUser < 2500 && !(now - (this.lastLoad || 0) < 3000);
      if (this.pref == null) {
        // まだ記憶がない：サイトのメニュー等で速度を選んだらそれを覚える
        if (userRecent && Math.abs(r - 1) > 0.01) { this.pref = r; this.save(); }
        return;
      }
      if (Math.abs(r - this.pref) < 0.01) return;
      if (userRecent) {
        // ユーザー（または別の拡張機能）が変えた → 新しい好みとして記憶
        this.pref = r;
        this.save();
      } else {
        // サイトが勝手に戻した → 好みの速度に戻す
        try { video.playbackRate = this.pref; CMS.log('速度を再適用', this.pref); } catch (e) { /* noop */ }
      }
    }
  };

  /* ---------- 起動 ---------- */
  const ticks = [];
  CMS.run = (fn) => { ticks.push(fn); };

  function loop() {
    if (!CMS.alive()) { clearInterval(timer); return; }
    if (!ready) return;
    for (const fn of ticks) {
      try { fn(settings); } catch (e) { CMS.log('tick error', e); }
    }
  }
  let timer = setInterval(loop, 250);

  function applyPoll() {
    clearInterval(timer);
    timer = setInterval(loop, Math.min(2000, Math.max(100, settings.ui.pollMs)));
  }

  CMS.load().then((s) => { settings = s; ready = true; applyPoll(); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.settings) {
      settings = CMS.merge(CMS.DEFAULTS, changes.settings.newValue || {});
      CMS.setLang(settings.ui.language);
      applyPoll();
    }
  });
})();

} catch (e) { window.__sfErrors.push('core: ' + (e && e.message)); }
try {
/* YouTube：広告の倍速・ミュート・スキップ、バナー広告、一時停止確認、SponsorBlock */
(function () {
  'use strict';
  const CMS = globalThis.CMS;
  const speeder = new CMS.AdSpeeder('youtube');
  const speed = new CMS.Speed('youtube', () => getVideo(getPlayer()));
  speeder.speed = speed;

  const SKIP_SEL = [
    '.ytp-skip-ad-button',
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    '.ytp-ad-skip-button-slot button',
    '.videoAdUiSkipButton',
    'button[id^="skip-button"]'
  ];
  const OVERLAY_SEL = ['.ytp-ad-overlay-close-button', '.ytp-ad-overlay-close-container button'];
  const SB_LABELS = {
    sponsor: 'スポンサー', selfpromo: '自己宣伝', interaction: '登録のお願い', intro: 'イントロ',
    outro: 'エンドカード', preview: '予告 / あらすじ', music_offtopic: '音楽以外の部分', filler: '余談'
  };

  const newSkip = () => ({ tries: 0, seenAt: 0 });
  let skip = newSkip();                    // 今の広告で自動スキップを試した状況
  let lastSeekSrc = null;
  let sb = { videoId: null, catKey: '', segments: [], skipped: new Set() };

  const getPlayer = () => document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
  const getVideo = (p) => p && (p.querySelector('video.html5-main-video') || p.querySelector('video'));

  function videoId() {
    const u = new URL(location.href);
    if (u.pathname === '/watch') return u.searchParams.get('v');
    const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/);
    return m ? m[1] : null;
  }

  function isWhitelisted(list) {
    if (!list.length) return false;
    const a = document.querySelector(
      'ytd-watch-metadata ytd-channel-name a, ytd-video-owner-renderer ytd-channel-name a, #owner ytd-channel-name a'
    );
    if (!a) return false;
    const name = a.textContent.trim().toLowerCase();
    const handle = ((a.getAttribute('href') || '').match(/\/@([^/?]+)/) || [])[1];
    return list.some((w) => {
      const x = w.trim().toLowerCase().replace(/^@/, '');
      return x && (x === name || (handle && x === decodeURIComponent(handle).toLowerCase()));
    });
  }

  function ensureSegments(cfg, vid) {
    const cats = Object.entries(cfg.categories).filter(([, v]) => v).map(([k]) => k);
    const catKey = cats.join(',');
    if (sb.videoId === vid && sb.catKey === catKey) return;
    sb = { videoId: vid, catKey, segments: [], skipped: new Set() };
    if (!cats.length || !CMS.alive()) return;
    chrome.runtime.sendMessage({ type: 'sb', videoId: vid, categories: cats }).then((res) => {
      if (sb.videoId !== vid || !res || !res.ok) return;
      sb.segments = res.segments.filter((s) => s.segment[1] - s.segment[0] >= cfg.minLengthSec);
      CMS.log('SponsorBlock', vid, sb.segments);
    }).catch(() => {});
  }

  function sponsorBlock(cfg, video) {
    const vid = videoId();
    if (!vid) return;
    ensureSegments(cfg, vid);
    const t = video.currentTime;
    for (const s of sb.segments) {
      const [a, b] = s.segment;
      if (sb.skipped.has(s.UUID)) continue;
      if (t >= a && t < b - 0.3) {
        sb.skipped.add(s.UUID);
        video.currentTime = b;
        CMS.toast(CMS.t('SponsorBlock：{0}をスキップしました', SB_LABELS[s.category] ? CMS.t(SB_LABELS[s.category]) : s.category));
        CMS.stat('youtube', `sb_${s.category}`, b - t);
      }
    }
  }

  /* ---------- スキップが出たら画面を更新し、広告前の位置から再生する ---------- */
  const RELOAD_KEY = 'skipflow_reload';
  const RELOAD_MAX = 5;                    // 続けて更新する上限。超えたら早送りだけにする
  const readReload = () => {
    try {
      const r = JSON.parse(sessionStorage.getItem(RELOAD_KEY));
      return r && r.vid === videoId() && Date.now() - r.at < 120000 ? r : null;
    } catch (e) { return null; }
  };
  const writeReload = (r) => {
    try {
      if (r) sessionStorage.setItem(RELOAD_KEY, JSON.stringify(r)); else sessionStorage.removeItem(RELOAD_KEY);
      return true;
    } catch (e) { return false; }
  };
  CMS.reloadPage = () => location.reload();
  let reloading = false, gaveUp = null;
  let pos = { vid: null, src: '', t: 0, prev: 0 };   // 本編の再生位置（prev は1つ前の記録）
  let mainSince = 0;

  function trackMain(video) {
    const vid = videoId(), t = video.currentTime, src = video.currentSrc;
    if (!vid) return;
    if (pos.vid !== vid) {
      // 次の動画へ移った直後は、前の動画の位置がまだ残っていることがある
      if (pos.vid && src === pos.src && t >= 5) return;
      pos = { vid, src, t, prev: t };
      mainSince = Date.now();
    } else {
      pos = { vid, src, t, prev: pos.t };
    }
    const r = readReload();
    if (!r) return;
    if (r.t != null) {                     // 更新後：広告前の位置へ戻す
      if (!isFinite(video.duration) || !(video.duration > 0) || video.readyState < 1) return;
      if (r.t < video.duration - 1 && Math.abs(t - r.t) > 2) {
        video.currentTime = r.t;
        pos.t = pos.prev = r.t;
        CMS.toast(CMS.t('広告の前の位置から再生します'));
      }
      writeReload({ ...r, t: null, at: Date.now() });
      mainSince = Date.now();
    } else if (Date.now() - mainSince > 20000) writeReload(null);   // 本編が続いたので回数を数え直す
  }

  /* ---------- 全画面で見ていたら、画面の更新後も全画面に戻す ----------
     ページからの全画面は人の操作が必要なので、ウィンドウを全画面にして、動画をその中いっぱいに広げる */
  const FILL_KEY = 'skipflow_fill';
  const readFill = () => { try { return JSON.parse(sessionStorage.getItem(FILL_KEY)); } catch (e) { return null; } };
  const writeFill = (o) => {
    try { if (o) sessionStorage.setItem(FILL_KEY, JSON.stringify(o)); else sessionStorage.removeItem(FILL_KEY); } catch (e) { /* noop */ }
  };
  const fill = { on: false, checked: false, wasFull: false };
  const askFullscreen = (on, prev) => {
    try { return Promise.resolve(chrome.runtime.sendMessage({ type: 'fullscreen', on, prev })).catch(() => null); }
    catch (e) { return Promise.resolve(null); }
  };

  function enterFill() {
    if (fill.on) return;
    fill.on = true;
    fill.wasFull = false;
    fill.retried = false;
    fill.at = Date.now();
    if (!fill.style) {
      fill.style = document.createElement('style');
      fill.style.textContent = 'html.skipflow-fill,html.skipflow-fill body{overflow:hidden!important}' +
        'html.skipflow-fill body{visibility:hidden!important}html.skipflow-fill #movie_player{visibility:visible!important}html.skipflow-fill tp-yt-app-drawer{display:none!important}' +   // 動画以外を隠す
        'html.skipflow-fill #movie_player{position:fixed!important;left:0!important;top:0!important;' +
        'width:100vw!important;height:100vh!important;z-index:2147483000!important;background:#000!important}';
      document.head.append(fill.style);
    }
    document.documentElement.classList.add('skipflow-fill');
    window.dispatchEvent(new Event('resize'));
    askFullscreen(true).then((res) => {
      if (!fill.on || !res || !res.ok) return;
      const saved = readFill() || {};
      if (!saved.prev) writeFill({ prev: res.prev });   // 続けて更新したときは最初の状態を残す
    });
    CMS.toast(CMS.t('全画面を続けています（Esc で終了）'));
  }

  function exitFill() {
    if (!fill.on) return;
    fill.on = false;
    const saved = readFill() || {};
    writeFill(null);
    document.documentElement.classList.remove('skipflow-fill');
    askFullscreen(false, saved.prev);
    window.dispatchEvent(new Event('resize'));
  }

  function tickFill() {
    if (!fill.checked) {
      fill.checked = true;
      if (readFill()) { if (location.pathname === '/watch') enterFill(); else writeFill(null); }
    }
    if (!fill.on) return;
    if (location.pathname !== '/watch') { exitFill(); return; }
    // F11 などでウィンドウの全画面が解除されたら、動画も元の大きさに戻す
    const full = window.outerHeight >= screen.height - 1;
    if (full) fill.wasFull = true;
    else if (fill.wasFull) exitFill();
    else if (!fill.retried && Date.now() - fill.at > 1500) { fill.retried = true; askFullscreen(true); }   // 全画面の解除と重なって効かなかった場合
  }

  const stopAndExit = (e) => { e.preventDefault(); e.stopImmediatePropagation(); exitFill(); };
  window.addEventListener('keydown', (e) => {
    if (!fill.on || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    const t = e.composedPath()[0];
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (e.key === 'Escape' || (e.key || '').toLowerCase() === 'f') stopAndExit(e);
  }, true);
  window.addEventListener('click', (e) => {
    if (fill.on && e.target.closest && e.target.closest('.ytp-fullscreen-button')) stopAndExit(e);
  }, true);
  window.addEventListener('dblclick', (e) => {
    if (fill.on && e.target.closest && e.target.closest('#movie_player video, #movie_player .html5-video-container')) stopAndExit(e);
  }, true);

  function reloadForAd() {
    const vid = videoId();
    if (!vid || location.pathname !== '/watch') return false;
    const r = readReload();
    const count = r ? r.count : 0;
    if (count >= RELOAD_MAX) {
      if (gaveUp !== vid) { gaveUp = vid; CMS.toast(CMS.t('広告が続くため、早送りに切り替えます')); }
      return false;
    }
    const t = r && r.t != null ? r.t : (pos.vid === vid && pos.prev >= 3 ? pos.prev : null);
    if (!writeReload({ vid, t, count: count + 1, at: Date.now() })) return false;   // 位置を残せないなら更新しない
    if (false) writeFill({});
    reloading = false;
    speeder.exit();                        // 音と速度を元に戻してから更新する
    CMS.reloadPage();
    return true;
  }

  // 応援チャンネルの設定があるのにチャンネル名がまだ出ていない間は判断を待つ
  const channelKnown = (list) => !list.length || !!document.querySelector(
    'ytd-watch-metadata ytd-channel-name a, ytd-video-owner-renderer ytd-channel-name a, #owner ytd-channel-name a');

  /* ---------- 広告の始まり・終わりにすぐ反応する（定期チェックを待たない） ---------- */
  const isAdNow = (S, player) => player.classList.contains('ad-showing') ||
    player.classList.contains('ad-interrupting') || CMS.anyVisible(S.customSelectors.youtube.adIndicator);

  function applyAdSpeed(S, player, video, isAd) {
    const s = S.youtube;
    if (isAd && !isWhitelisted(s.whitelistChannels)) {
      if (s.ads.speedUp || s.ads.mute) speeder.enter(video, s.ads.speedUp ? s.ads.speed : null, s.ads.mute, s.restore);
    } else if (!isAd) speeder.exit();
  }

  let burst = { at: 0, n: 0 };
  function onPlayerEvent() {
    if (!CMS.alive() || !CMS.ready() || reloading) return;
    const S = CMS.settings();
    if (!S.enabled || !S.youtube.enabled) return;
    const player = getPlayer(), video = getVideo(player);
    if (!player || !video) return;
    const now = Date.now();                // サイトと速度を取り合って処理が止まらなくなるのを防ぐ（残りは定期チェックが直す）
    if (now - burst.at > 1000) burst = { at: now, n: 0 };
    if (++burst.n > 20) return;
    applyAdSpeed(S, player, video, isAdNow(S, player));
  }
  const inPlayer = (e) => { const p = getPlayer(); if (p && p.contains(e.target)) onPlayerEvent(); };
  for (const ev of ['loadstart', 'loadedmetadata', 'playing', 'ratechange']) document.addEventListener(ev, inPlayer, true);
  const classWatch = new MutationObserver(onPlayerEvent);
  let watchedPlayer = null;

  CMS.run((S) => {
    if (reloading) return;
    if (!S.enabled || !S.youtube.enabled) exitFill(); else if (getPlayer()) tickFill();
    const s = S.youtube;
    if (!S.enabled || !s.enabled) { speeder.exit(); return; }
    const player = getPlayer();
    const video = getVideo(player);
    if (!player || !video) return;
    if (watchedPlayer !== player) {
      watchedPlayer = player;
      classWatch.disconnect();
      classWatch.observe(player, { attributes: true, attributeFilter: ['class'] });
    }

    const custom = S.customSelectors.youtube;
    const isAd = isAdNow(S, player);
    const allowed = isAd && !isWhitelisted(s.whitelistChannels);
    speed.tick(S, video, isAd);

    applyAdSpeed(S, player, video, isAd);

    if (!isAd) { skip = newSkip(); if (s.ads.reloadOnSkip) trackMain(video); }

    if (allowed) {
      if (s.ads.seekToEnd && isFinite(video.duration) && video.duration > 0 &&
          video.currentTime < video.duration - 0.5 && lastSeekSrc !== video.src) {
        lastSeekSrc = video.src;
        video.currentTime = video.duration - 0.1;
      }
      if (s.ads.reloadOnSkip || s.ads.clickSkip) {
        const find = () => {
          const p = getPlayer();
          if (!p || !(p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting') || CMS.anyVisible(custom.adIndicator))) return [];
          return [...new Set([...CMS.visibleAll(SKIP_SEL, p), ...CMS.buttonsByText(p, S.keywords.adSkip)])];
        };
        const el = find()[0];
        const now = Date.now();
        if (el) {
          skip.seenAt = now;
          if (s.ads.reloadOnSkip) {
            if (CMS.canReload() && channelKnown(s.whitelistChannels) && reloadForAd()) return;
          } else if (skip.tries < 2) {              // 1つの広告で2回まで。拒否されても延々と繰り返さない
            if (CMS.trySkip(el, { service: 'youtube', category: 'adSkip', label: '広告をスキップ', delaySec: 0.5, video: () => video, find, verify: () => !find().length })) {
              skip.tries++;
            }
          }
        } else if (now - skip.seenAt > 1000) skip = newSkip();
      }
    }

    if (s.ads.closeOverlay && !isWhitelisted(s.whitelistChannels)) {
      for (const el of CMS.visibleAll(OVERLAY_SEL, player)) {
        CMS.trySkip(el, { service: 'youtube', category: 'overlay', label: 'バナー広告を閉じ' });
      }
    }

    if (s.autoContinue) {
      for (const d of CMS.visibleAll('yt-confirm-dialog-renderer')) {
        if (/一時停止|続きを視聴|paused|continue watching|still watching/i.test(d.textContent)) {
          const btn = d.querySelector('#confirm-button button, #confirm-button');
          if (btn) CMS.trySkip(btn, { service: 'youtube', category: 'autoContinue', label: '再生を続行' });
        }
      }
    }

    for (const el of CMS.visibleAll(custom.skipButtons)) {
      CMS.trySkip(el, { service: 'youtube', category: 'custom', label: 'カスタムボタンを押', video: () => video });
    }

    if (!isAd && s.sponsorBlock.enabled) sponsorBlock(s.sponsorBlock, video);
  });
})();

} catch (e) { window.__sfErrors.push('youtube: ' + (e && e.message)); }
try {
/* iPhone（Safari / Userscripts）用：動画の上の速度ボタンと、簡易設定パネル */
(function () {
  'use strict';
  const CMS = globalThis.CMS;
  // 速度はボタンに表示するので、拡張機能版の速度バッジは既定で出さない
  CMS.DEFAULTS.speed.indicator = 'off';

  const getVideo = () => {
    const p = document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
    return p && (p.querySelector('video.html5-main-video') || p.querySelector('video'));
  };

  const el = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k in e) e[k] = v;
      else e.setAttribute(k, v);
    }
    for (const k of kids) if (k != null) e.append(k);
    return e;
  };

  /* ---------- 速度ボタン ---------- */
  const host = el('div', { id: 'skipflow-mobile' });
  const sh = host.attachShadow({ mode: 'open' });
  sh.append(el('style', null, `
    .pill{position:fixed;z-index:2147483646;display:flex;align-items:center;gap:2px;padding:2px;border-radius:999px;
      background:rgba(0,0,0,.55);color:#fff;font:600 13px/1 -apple-system,system-ui,sans-serif;
      transition:opacity .25s;opacity:.55;-webkit-user-select:none;user-select:none;touch-action:manipulation}
    .pill.on{opacity:1}
    button{all:unset;min-width:30px;height:30px;display:flex;align-items:center;justify-content:center;border-radius:999px;cursor:pointer}
    button:active{background:rgba(255,255,255,.25)}
    .rate{min-width:40px;text-align:center}
    .sheet{position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center}
    .panel{background:#1f1f22;color:#eee;width:100%;max-width:520px;max-height:82vh;overflow:auto;border-radius:16px 16px 0 0;
      padding:14px 18px 28px;font:15px/1.5 -apple-system,system-ui,sans-serif;box-sizing:border-box}
    .panel h2{font-size:17px;margin:4px 0 10px;display:flex;justify-content:space-between;align-items:center}
    .panel h3{font-size:13px;color:#9aa0a6;margin:16px 0 4px;font-weight:600}
    .row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid #2e2e33}
    .row input[type=checkbox]{width:22px;height:22px;accent-color:#e53935}
    select{font:inherit;background:#2d2d32;color:#fff;border:0;border-radius:8px;padding:4px 8px}
    .close{all:unset;font-size:15px;color:#8ab4f8;cursor:pointer;padding:4px 8px}
    .stats{color:#c4c7c5;font-size:14px;margin-top:12px}
    a{color:#ffb74d}
  `));
  const rate = el('span', { className: 'rate' }, '1.0x');
  const pill = el('div', { className: 'pill' },
    el('button', { onclick: () => press('slower'), 'aria-label': 'slower' }, '−'),
    rate,
    el('button', { onclick: () => press('faster'), 'aria-label': 'faster' }, '+'),
    el('button', { onclick: () => openPanel(), 'aria-label': 'settings' }, '⚙'));
  sh.append(pill);
  // プレーヤー側にタップが伝わって一時停止などが起きないようにする
  for (const ev of ['click', 'touchstart', 'touchend', 'mousedown', 'mouseup']) {
    host.addEventListener(ev, (e) => e.stopPropagation());
  }

  let flashTimer = 0;
  function flash() {
    pill.classList.add('on');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => pill.classList.remove('on'), 2000);
  }

  function press(which) {
    const S = CMS.settings();
    const key = which === 'faster' ? S.speed.fasterKey : S.speed.slowerKey;
    const o = { key, code: 'Key' + key.toUpperCase(), bubbles: true, cancelable: true };
    window.dispatchEvent(new KeyboardEvent('keydown', o));
    window.dispatchEvent(new KeyboardEvent('keyup', o));
    flash();
    setTimeout(update, 50);
  }

  function update() {
    const S = CMS.settings();
    const v = getVideo();
    const r = v && v.getBoundingClientRect();
    const show = S.enabled && S.speed.enabled && S.youtube.enabled && v &&
      r.width > 120 && r.height > 68 && r.bottom > 0 && r.top < innerHeight;
    const parent = document.fullscreenElement || document.documentElement;
    if (host.parentNode !== parent) parent.appendChild(host);
    pill.style.display = show ? '' : 'none';
    if (!show) return;
    const x = Math.round(v.playbackRate * 100) / 100;
    rate.textContent = `${Number.isInteger(x) && x < 10 ? x.toFixed(1) : x}x`;
    pill.style.top = `${Math.max(r.top, 0) + 6}px`;
    const vw = Math.min(innerWidth, document.documentElement.clientWidth || innerWidth);
    pill.style.left = `${Math.max(Math.min(r.right, vw) - 6, 130)}px`;
    pill.style.transform = 'translateX(-100%)';
  }
  CMS.run(update);
  window.addEventListener('scroll', update, { passive: true, capture: true });
  window.addEventListener('resize', update, { passive: true });

  /* ---------- スキップが出たら、ページは更新せず動画だけ読み込み直す ----------
     ページを更新すると、iPhone の Safari は人がタップするまで音を出せなくなる。
     プレーヤーへの直接の命令は YouTube の設定（CSP）で使えないので、同じ動画の「○秒から」のリンクをページ内で開く */
  const HOLD_MS = 4000;                    // 読み込み直しが終わるまで次を始めない（終わりを確認できたら短くする）
  const isAdOn = () => !!document.querySelector('#movie_player.ad-showing, #movie_player.ad-interrupting');
  let hold = 0, startedAt = 0, oldSrc = '', soundUntil = 0, soundOk = 0, touchedAt = 0;
  for (const ev of ['touchend', 'click']) window.addEventListener(ev, (e) => { if (e.isTrusted) touchedAt = Date.now(); }, { capture: true, passive: true });

  CMS.canReload = () => Date.now() > hold && location.pathname === '/watch' && !!new URL(location.href).searchParams.get('v');
  CMS.reloadPage = () => {
    const v = getVideo();
    startedAt = Date.now();
    hold = startedAt + HOLD_MS;
    oldSrc = v ? v.currentSrc : '';
    soundUntil = v && !v.muted ? startedAt + 10000 : 0;
    soundOk = 0;
    const url = new URL(location.href);    // 再生リストなどの指定は残す
    let t = null;
    try { t = JSON.parse(sessionStorage.getItem('skipflow_reload')).t; } catch (e) { /* noop */ }
    if (t != null) { url.searchParams.set('t', `${Math.floor(t)}s`); url.searchParams.delete('start'); }
    const a = document.createElement('a');
    a.href = url.pathname + url.search;
    a.style.display = 'none';
    document.body.append(a);
    a.click();
    a.remove();
  };

  CMS.run(() => {
    const now = Date.now(), v = getVideo();
    if (!v) return;
    if (hold > now && v.currentSrc && v.currentSrc !== oldSrc) hold = Math.min(hold, now + 800);
    // 読み込み直す前に音が出ていたら、広告が終わったところで音ありに戻っているか確かめる
    if (!soundUntil) return;
    if (now > soundUntil) { soundUntil = 0; return; }
    if (now < startedAt + 1000 || isAdOn()) { soundOk = 0; return; }
    if (touchedAt > startedAt) { soundUntil = 0; return; }           // 利用者が操作したら任せる
    if (v.muted) { v.muted = false; soundOk = 0; }
    if (v.paused) {
      soundOk = 0;
      // 音ありの再生を Safari に止められたら、止まったままにせず消音で続ける
      const p = v.play();
      if (p && p.catch) p.catch((e) => { if (e && e.name === 'NotAllowedError') { soundUntil = 0; v.muted = true; v.play().catch(() => {}); } });
    } else if (!v.muted && ++soundOk >= 5) soundUntil = 0;           // 音が出たのを確認できたら終わり
  });
  /* ---------- 設定パネル ---------- */
  let sheet = null;
  async function openPanel() {
    let S = await CMS.load();
    const t = CMS.t;
    const save = async () => { await CMS.save(S); };
    const check = (path, label) => {
      const c = el('input', { type: 'checkbox', checked: !!CMS.get(S, path) });
      c.addEventListener('change', () => { CMS.set(S, path, c.checked); save(); });
      return el('label', { className: 'row' }, el('span', null, t(label)), c);
    };
    const choose = (path, label, options, num) => {
      const s = el('select');
      for (const [v, txt] of options) s.append(el('option', { value: String(v), selected: String(CMS.get(S, path)) === String(v) }, txt));
      s.addEventListener('change', async () => {
        CMS.set(S, path, num ? Number(s.value) : s.value);
        await save();
        if (path === 'ui.language') { close(); openPanel(); }
      });
      return el('label', { className: 'row' }, el('span', null, t(label)), s);
    };
    const close = () => { if (sheet) { sheet.remove(); sheet = null; } };

    const { stats } = await chrome.storage.local.get('stats');
    const statLine = stats
      ? t('合計 {0}回 ・ 推定 {1} 短縮', stats.total.count, CMS.formatDuration(stats.total.savedSec))
      : t('まだ記録はありません。');
    const kofi = CMS.donateUrl();
    const cats = [['sponsor', 'スポンサー（案件）'], ['selfpromo', '自己宣伝・グッズ'], ['interaction', '高評価・登録のお願い'],
      ['intro', 'イントロ / オープニング'], ['outro', 'エンドカード / エンディング'], ['preview', '予告 / あらすじ'],
      ['music_offtopic', '音楽動画の音楽以外の部分'], ['filler', '余談・脱線']];

    const panel = el('div', { className: 'panel' },
      el('h2', null, 'SkipFlow', el('button', { className: 'close', onclick: close }, t('閉じる'))),
      check('enabled', '拡張機能を有効にする'),
      el('h3', null, t('広告')),
      check('youtube.ads.speedUp', '広告を倍速で再生する'),
      choose('youtube.ads.speed', '広告の再生速度', [[2, '2x'], [4, '4x'], [8, '8x'], [16, '16x']], true),
      check('youtube.ads.mute', '広告中はミュート'),
      check('youtube.ads.reloadOnSkip', 'スキップが出たら動画を読み込み直して、広告の前の位置から再生する'),
      check('youtube.ads.clickSkip', '「スキップ」ボタンを自動で押す'),
      el('h3', null, t('再生速度')),
      check('speed.remember', '好みの速度を記憶して維持'),
      choose('speed.step', '1回で変わる幅', [[0.1, '0.1'], [0.25, '0.25'], [0.5, '0.5']], true),
      el('h3', null, 'SponsorBlock'),
      check('youtube.sponsorBlock.enabled', 'SponsorBlock を使う'),
      ...cats.map(([k, label]) => check(`youtube.sponsorBlock.categories.${k}`, label)),
      el('h3', null, t('その他')),
      check('ui.toast', '画面に通知を表示'),
      choose('ui.language', '表示言語', [['auto', t('自動（ブラウザの言語）')], ['ja', '日本語'], ['en', 'English']]),
      el('div', { className: 'stats' }, statLine),
      kofi ? el('p', null, el('a', { href: kofi, target: '_blank', rel: 'noopener' }, t('☕ Ko-fi で応援する'))) : null);
    sheet = el('div', { className: 'sheet', onclick: (e) => { if (e.target === sheet) close(); } }, panel);
    sh.append(sheet);
  }
})();

} catch (e) { window.__sfErrors.push('mobile: ' + (e && e.message)); }
})();
