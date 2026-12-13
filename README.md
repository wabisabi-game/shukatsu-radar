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
GitHub（非公開リポジトリ）
   └─ push のたびに Cloudflare Pages が自動デプロイ
Cloudflare Pages（静的ページ＋ functions/api/state.js）
   ├─ Cloudflare Access：自分のメールアドレスだけがログインできる
   └─ KV（STATE）：自分の進捗・メモ・奨学金用プロフィールを PC とスマホで同期
```

ビルド手順はありません。`public/` をそのまま配信します。

## 手元で動かす

```
npm run serve      # http://localhost:8787/ （同期なし、この端末のブラウザに保存）
npm test           # 日付計算・判定・同期APIのテスト
npm run validate   # データの形のチェック（収集エージェントも push 前に実行）
npm run e2e        # Edge で全画面を PC・iPhone 幅で開いて確認（初回は npm install）。スクショは e2e-out/
```

## 公開の手順（初回だけ）

1. **GitHub**：非公開リポジトリ `shukatsu-radar` を作って push する。
2. **Cloudflare Pages**：Workers & Pages → Create → Pages → Connect to Git でこのリポジトリを選ぶ。
   Framework preset は None、Build command は空、Build output directory は `public`。
3. **KV**：Workers & Pages → KV で名前空間（例 `shukatsu-state`）を作り、Pages プロジェクトの
   Settings → Bindings で **変数名 `STATE`** として結び付ける。
4. **Cloudflare Access**：Zero Trust → Access → Applications → Add（Self-hosted）。
   ドメインに `<project>.pages.dev` と `*.<project>.pages.dev` を入れ、Policy は Allow・Include Emails に自分のメールだけ。
   ログイン方法は One-time PIN（メールに届くコード）でよい。
5. （任意）Pages の環境変数 `OWNER_EMAIL` に同じメールを入れると、API 側でもログイン者を照合する。
6. 設定後に再デプロイし、スマホで開いて「ホーム画面に追加」。右上が「PC・スマホ同期中」になれば完了。

## 定期収集

Claude Code のクラウド定期タスクが、このリポジトリを clone して `COLLECTOR.md` の手順で収集し、`main` に push します。
タスクの一覧と停止は https://claude.ai/code/routines から。収集が8日以上止まると「今やること」に警告が出ます。

## 限界（正直に）

- 主要な就活サイトは自動取得を禁止しているため、公開ページと公式サイトから集めます。会員限定の情報や口コミでしか出回らない選抜コミュニティは漏れます。
- 初期データの多くは28卒の実績から推定したものです。収集が進むと公式情報に置き換わります。
- 大学独自や自治体の奨学金は、`public/data/profile.json` に大学名と都道府県を入れるまで探しません。
- iPhone のホーム画面アイコンは SVG のため、機種によっては汎用アイコンになります。
