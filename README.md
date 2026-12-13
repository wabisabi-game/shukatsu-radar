# 就活レーダー

29卒の就活日程・選抜コミュニティ・必要スキル・奨学金の条件と期限を、ひとつの画面で追う自分専用のWebアプリ。

- **今やること**：30日以内に動く予定、始めどきのスキル、新着、奨学金の締切、漏れの数
- **カレンダー**：業界・種類で絞り込み。日付未定のものは「目安」として月の一覧に出す。`.ics` で手持ちのカレンダーアプリに取り込める
- **ロードマップ**：2029年3月までの全予定を業界ごとに並べた横棒の図
- **スキル**：どのスキルが、いつの何に必要か。必要な日から準備期間を逆算した「始める日」と進み具合
- **コミュニティ／奨学金**：条件・期限・自分の応募状況。奨学金は学年・GPA・都道府県で対象を判定
- **漏れチェック**：ウォッチ中の企業ごとに、29卒向けの情報が取れているか

すべての情報に確度（公式／報道・記事／推定／目標）と出典・確認日が付きます。

## しくみ

```
クラウド定期タスク（Claude, COLLECTOR.md に従う）
   └─ Web検索 → public/data/*.json を更新 → validate → git push
GitHub（非公開リポジトリ wabisabi-game/shukatsu-radar）
   └─ push のたびに Workers Builds が自動で wrangler deploy
Cloudflare Workers（KonnyakuTraining と同じ「静的ファイル＋Worker」構成）
   ├─ public/ をそのまま配信（ビルド手順なし、noindex）
   ├─ Cloudflare Access：自分のメールアドレスだけがログインできる
   └─ /api/state（server/state.js）：Access の JWT を検証し、本人だけ KV（STATE）に進捗を保存・同期
```

`/api/state` は ACCESS_TEAM・ACCESS_AUD（wrangler.jsonc の vars）と OWNER_EMAIL（secret）が揃うまで 503 を返し、
アプリは「この端末だけに保存」で動きます。URL を知られても進捗データには触れられません。

## 手元で動かす

```
npm run serve      # http://localhost:8787/ （同期なし、この端末のブラウザに保存）
npm test           # 日付計算・判定・同期API（JWT検証）のテスト
npm run validate   # データの形のチェック（収集エージェントも push 前に実行）
npm run e2e        # Edge で全画面を PC・iPhone 幅で開いて確認。スクショは e2e-out/
npm run deploy     # テストと検証を通してから wrangler deploy
```

## 公開の手順（初回だけ）

1. `npx wrangler kv namespace create shukatsu-state` で KV を作り、出てきた id を wrangler.jsonc の `KV_ID_PLACEHOLDER` と置き換える。
2. `npm run deploy`。`https://shukatsu-radar.<サブドメイン>.workers.dev` に公開される。
3. **Access**：ダッシュボードの Workers & Pages → shukatsu-radar → Settings → Domains & Routes で、workers.dev の
   「Cloudflare Access」を有効にする。Zero Trust → Access → Applications に出来たアプリの Policy を、
   Allow・Include Emails に自分のメールアドレスだけにする（ログインはメールに届くコード）。
4. そのアプリの **AUD タグ** と Zero Trust の **チーム名** を wrangler.jsonc の `ACCESS_AUD`・`ACCESS_TEAM` に入れ、
   PowerShell で `npx.cmd wrangler secret put OWNER_EMAIL`（自分のメールアドレス）。もう一度 `npm run deploy`。
5. **自動デプロイ**：Workers & Pages → shukatsu-radar → Settings → Builds → Connect で GitHub のこのリポジトリをつなぐ
   （Deploy command は `npx wrangler deploy`）。収集エージェントの push で自動的に公開が更新される。
6. スマホで開いて「ホーム画面に追加」。右上が「PC・スマホ同期中」になれば完了。

## 定期収集

Claude Code のクラウド定期タスクが、このリポジトリを clone して `COLLECTOR.md` の手順で収集し、`main` に push します。
タスクの一覧と停止は https://claude.ai/code/routines から。収集が8日以上止まると「今やること」に警告が出ます。

## 限界（正直に）

- 主要な就活サイトは自動取得を禁止しているため、公開ページと公式サイトから集めます。会員限定の情報や口コミでしか出回らない選抜コミュニティは漏れます。
- 初期データの多くは28卒の実績から推定したものです。収集が進むと公式情報に置き換わります。
- 大学独自や自治体の奨学金は、`public/data/profile.json` に大学名と都道府県を入れるまで探しません。
- iPhone のホーム画面アイコンは SVG のため、機種によっては汎用アイコンになります。
