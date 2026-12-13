<p align="center">
  <img src="assets/icon/icon.svg" width="120" alt="TouRyou">
</p>

<h1 align="center">TouRyou（統領）</h1>

<p align="center">
  <b>たくさんの Claude を、1 つの窓口から。</b><br>
  並列に進む実装・レビュー・調査を、あなたは統合セッションとだけ話して束ねます。
</p>

<p align="center">
  <img alt="macOS" src="https://img.shields.io/badge/macOS-Apple%20Silicon-black?logo=apple">
  <img alt="Claude Code" src="https://img.shields.io/badge/Claude%20Code-plugin-d97757">
  <img alt="license" src="https://img.shields.io/badge/license-MIT-blue">
</p>

<p align="center">
  <img src="docs/images/ui-graph-light.png" width="860" alt="状態画面の関係図">
</p>

## しくみ

```mermaid
flowchart LR
  you(["👤 あなた"]) --> root["🧭 統合セッション"]
  root --> a["🔨 作業 A<br>実装"]
  root --> b["🔍 作業 B<br>調査"]
  root --> c["📝 作業 C<br>レビュー"]
  a -. 報告・確認 .-> root
  b -. 報告・確認 .-> root
  c -. 報告・確認 .-> root
  root -. 要約・判断待ち .-> you
```

## はじめる

Claude Code で 3 行。

```text
claude plugin marketplace add comcreate/touryou
/plugin install touryou@touryou
/touryou:setup
```

終わったら、統合セッションで `/touryou:start`。画面を見るなら `/touryou:ui`。

`/touryou:setup` は、同意を取ったうえで、`$HOME/.local/bin/touryou` に本体へのリンクを 1 本だけ置き、ターミナルで `touryou` を呼べるようにします（版を上げても、そのまま使えます）。シェルの設定ファイルは書き換えません。`$HOME/.local/bin` が PATH になければ、`~/.zshrc` に足す 1 行を案内します。すでに別の `touryou` があるときは、上書きしません。

> 必要なもの: macOS（Apple Silicon）・Claude Code・`git`（なければ `xcode-select --install`）。GitHub アカウントは不要です。

## できること

| | |
|:--|:--|
| 🌳 **木で束ねる** | 統合 1 に作業 n。進み具合が一目でわかる |
| 🔔 **判断だけ聞く** | あなたの答えが要るものだけ、受信箱に集まる |
| 🖥️ **状態画面** | 明るい・暗い、日本語・英語。ブラウザで開く |
| 🧹 **片付けも任せる** | 止める・回収する・消すまで、統合セッションが進める |

<table>
  <tr>
    <td><img src="docs/images/ui-light.png" alt="明るい画面"></td>
    <td><img src="docs/images/ui-dark.png" alt="暗い画面"></td>
  </tr>
</table>

状態画面の「あなたの番」の窓にある、たたむ欄「自動承認した記録」で、`autoApprove` の規則で daemon が承認したものを一覧で見て、「取り消す」で取り消せます（人間だけ。確認の窓を挟みます）。取り消しても、同じ頼みが規則に一致すれば、また自動承認されます。止めるなら、`autoApprove` の規則を外します。

## コマンド

| コマンド | はたらき |
|:--|:--|
| `/touryou:setup` | 本体を入れる（最初の 1 回） |
| `/touryou:start` | 接続を確かめる |
| `/touryou:status` | 木の状態と未解決の項目を要約 |
| `/touryou:ui` | 状態画面を開く |
| `/touryou:service` | 常駐（supervisor）と daemon の確認・再起動・停止・外す |

ターミナルの `touryou` コマンドでは、次も使えます。

- `touryou permissions suggest`: 人間の deny のうち、子に足されるものと、反映できないものを表示します（読み取りだけ）。
- `touryou config migrate`: daemon の設定から外した項目を除いた案を、標準出力に出します（ファイルは書き換えません）。

## 常駐（supervisor）

常駐の項目は、macOS のログイン項目に出る **supervisor の 1 つだけ**です（Label `touryou.supervisor`）。supervisor が、登録簿（`$HOME/.touryou/registry.json`）に載った設定ごとに daemon を起こして見張ります。同じ設定の daemon がすでに動いていれば、起こしません（先勝ち）。supervisor を止めても、起こした daemon は止まりません。

- daemon の設定・状態・ログは、リポジトリごとの `<repoRoot>/.touryou/` に置きます。設定ファイルは、実行した場所から上へ `.touryou/config.json` を探して見つけます。
- 操作は `/touryou:service`、または `touryou supervisor`（`status`・`restart`・`stop`・`register`・`unregister`・`uninstall`。対象は `--config <設定>` か `--all`）。
- 常駐の daemon は、`/touryou:setup`（`touryou supervisor register`）を実行したときの `CLAUDE_CONFIG_DIR` を引き継ぎます（引き継ぐのは `CLAUDE_CONFIG_DIR` だけ）。値を変えたら、そのリポジトリで `/touryou:setup` を実行し直し、`touryou supervisor restart` で動いている daemon を起こし直してください。
- 版を上げる（`/touryou:setup`。同意を 1 回取る）と、supervisor を読み込み直し、登録簿のすべての daemon を、新しい版で起こし直します（30 秒以内）。手で起こした daemon は止めないので、端末で止めてから、supervisor に起こさせてください（`/touryou:service restart`）。


## 更新

```text
claude plugin marketplace update touryou
claude plugin update touryou@touryou --scope user
```

Claude Code を開き直して、もう一度 `/touryou:setup`。

新しい版が見えない（`already at the latest version` のまま）ときは、marketplace が古い tag に固定されているかもしれません。

1. **確かめる**: `claude plugin marketplace list` で touryou の Source を見ます。末尾が `@marketplace-v0.1.6` のように `@marketplace-v<版>` なら、固定されています（その tag を取り直すだけで、上がりません）。
2. **直す**: user の設定（既定は `$HOME/.claude/settings.json`）の `extraKnownMarketplaces.touryou.source` に、`"ref": "marketplace-v<新しい版>"` を 1 項目書き、`claude plugin marketplace add "comcreate/touryou#marketplace-v<新しい版>"` をし直します。
3. **新しい版は、GitHub の [Releases](https://github.com/comcreate/touryou/releases) で調べます**（いちばん新しい `v<版>`）。


## 知っておくこと

- 1 人で使う Mac 専用です。
- Desktop の子（`childRuntime: "desktop"`）は実験的です。信頼できない入力は読ませないでください。
- 新しく足した機能（`touryou permissions suggest`・`touryou config migrate`・自動承認した記録の一覧・`CLAUDE_CONFIG_DIR` の引き継ぎ・`touryou` コマンドのリンク）には、実機での確認が済んでいない部分があります。
- TouRyou はセッションの起動も Anthropic の認証も扱いません。Anthropic の公式製品ではなく、Anthropic とは関係がありません。

## もっと

⚖️ [MIT](LICENSE)
