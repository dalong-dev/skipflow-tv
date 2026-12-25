# SkipFlow TV

Fire TV / Google TV / Android TV 用の個人向けアプリです（ストア非公開）。
アプリ内のブラウザで YouTube・Netflix・Prime Video を開き、SkipFlow（イントロ・あらすじの自動スキップ、再生速度の維持）を使えるようにします。

## ダウンロード URL（テレビの Downloader などに入力）

```
https://dalong-dev.github.io/skipflow-tv/tv.apk
```

## インストール方法

### Fire TV
1. Amazon アプリストアで「Downloader」をインストール
2. 設定 → マイ Fire TV → 開発者オプション → 不明ソースからのアプリ → Downloader をオン
   （開発者オプションがない場合：設定 → マイ Fire TV → バージョン情報 → 端末名を 7 回押す）
3. Downloader を開き、上の URL を入力 → ダウンロード後「インストール」

### Google TV / Android TV
1. Google Play で「Downloader by AFTVnews」をインストール
2. Downloader で上の URL を入力 → ダウンロード
3. 「提供元不明のアプリ」の許可を求められたら Downloader を許可して「インストール」

## リモコン
- 十字キー：カーソル移動（端で押し続けるとスクロール）／決定：クリック
- 決定を長押し・メニュー：動画操作モード（上下＝速度、左右＝戻し・送り、決定＝再生・停止）
- 早送り／巻き戻し：速度を上げる／下げる
- 戻る：前のページ（長押しでホーム）

## 注意
- 各動画サービスの公式アプリではありません。各サービスとは無関係です。
- Netflix / Prime Video は画質が制限されたり、再生できない場合があります。
- 自己責任でご利用ください。
---

# iPhone（Safari）で YouTube を使う

Safari の拡張機能「Userscripts」を使って、iPhone の Safari で見る YouTube に SkipFlow を入れられます
（広告のミュート・スキップ可能のお知らせ、SponsorBlock、好みの速度の維持）。Netflix / Prime Video は iPhone のブラウザでは再生できないため対象外です。

## 入れ方
1. App Store で「**Userscripts**」（無料）をインストール
2. iPhone の 設定 → アプリ → Safari → 拡張機能 → Userscripts をオンにし、「すべての Web サイト」を許可
3. Safari で次の URL を開く
   ```
   https://dalong-dev.github.io/skipflow-tv/ios/skipflow-youtube.user.js
   ```
4. アドレスバーの「ぁあ」（または拡張機能アイコン）→ Userscripts → 「**インストール**」を押す
5. YouTube（m.youtube.com）を開き直すと、動画の右上に「− 1.0x ＋ ⚙」のボタンが出ます

## 使い方
- 「−」「＋」：再生速度を変更（次の動画でも同じ速度を維持）
- 「⚙」：設定（広告の倍速・ミュート、SponsorBlock のカテゴリ、通知、表示言語など）
- 動画を全画面にした iPhone 標準のプレーヤーでは、ボタンは表示されません