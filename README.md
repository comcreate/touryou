# TouRyou（統領）

**たくさんの Claude を、1 つの窓口から。**
並列に進む実装・レビュー・調査を、あなたは統合セッションとだけ話して束ねます。

このリポジトリは、TouRyou の配布用です（plugin の取得元 `marketplace.json` と、本体の Release を置いています）。開発は非公開のリポジトリで行っています。

## はじめる

Claude Code で 3 行。

```text
claude plugin marketplace add comcreate/touryou
/plugin install touryou@touryou
/touryou:setup
```

終わったら、統合セッションで `/touryou:start`。画面を見るなら `/touryou:ui`。

> 必要なもの: macOS（Apple Silicon）・Claude Code・`git`（なければ `xcode-select --install`）。GitHub アカウントは不要です。

## コマンド

| コマンド | はたらき |
|:--|:--|
| `/touryou:setup` | 本体を入れる（最初の 1 回） |
| `/touryou:start` | 接続を確かめる |
| `/touryou:status` | 木の状態と未解決の項目を要約 |
| `/touryou:ui` | 状態画面を開く |
| `/touryou:service` | 常駐（supervisor）と daemon の確認・再起動・停止・外す |

## 更新

```text
claude plugin marketplace update touryou
claude plugin update touryou@touryou --scope user
```

Claude Code を開き直して、もう一度 `/touryou:setup`。

新しい版が見えない（`already at the latest version` のまま）ときは、marketplace が古い tag に固定されているかもしれません。

1. **確かめる**: `claude plugin marketplace list` で touryou の Source を見ます。末尾が `@marketplace-v0.1.6` のように `@marketplace-v<版>` なら、固定されています。
2. **直す**: user の設定（既定は `$HOME/.claude/settings.json`）の `extraKnownMarketplaces.touryou.source` に、`"ref": "marketplace-v<新しい版>"` を 1 項目書き、`claude plugin marketplace add "comcreate/touryou#marketplace-v<新しい版>"` をし直します。
3. **新しい版は、[Releases](https://github.com/comcreate/touryou/releases) で調べます**（いちばん新しい `v<版>`）。

## 知っておくこと

- 1 人で使う Mac 専用です。
- Desktop の子（`childRuntime: "desktop"`）は実験的です。信頼できない入力は読ませないでください。
- TouRyou はセッションの起動も Anthropic の認証も扱いません。Anthropic の公式製品ではなく、Anthropic とは関係がありません。

## ライセンス

[MIT](LICENSE)
