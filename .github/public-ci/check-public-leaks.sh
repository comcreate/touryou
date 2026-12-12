#!/usr/bin/env bash
# 公開される文書（README・plugin の文書 *.md）に、開発側の情報が混ざっていないかを調べる（#468）。
# scripts/public-readme.sh（README の変換）と、公開側 CI（scripts/public-ci）が、同じ検査を使う。
# 使い方: bash scripts/check-public-leaks.sh [--name <報告の頭に付ける名前>] <文書>...
#   --name は文書が 1 つのときだけ（既定は、文書のパス）。
# 見つけるもの（行ごとに、標準エラーへ「<名前>: 開発側の情報が残っている: <行番号>:<行>」と出す）:
#   - 非公開のリポジトリ名（touryou-dev）、.sdd、開発側の文書名（DEVELOPMENT・CONTRIBUTING・SECURITY・CHANGELOG）
#   - issue・PR の番号（`#` と数字。`&#128512;` のような文字参照と、`foo#12` のような語の中は数えない）
#   - 内部のパス（packages/・scripts/・.claude/・.github/・.touryou/worktrees）。直前が `/`・英数字・`_` のものは数えない
#     （利用者のホームの `$HOME/.claude/settings.json`・`${CLAUDE_PLUGIN_ROOT}/scripts/x` を、誤って失敗にしないため）
#     plugin に実在する配布物の script（scripts/touryou-mcp-shim.sh・scripts/install-runtime.sh・scripts/runtime-version-notice.sh）の名前は、
#     plugin の根からの相対でも、内部のパスとして数えない（ほかの scripts/ は数える）。
# README だけの検査（docs/ の参照・壊れる相対リンク・画像）は、public-readme.sh にある。
# 終了コード: 見つかれば 1。なければ 0。使い方の誤り（文書がない・読めない）は 2。
set -euo pipefail

PATTERN='touryou-dev|\.sdd|DEVELOPMENT|CONTRIBUTING|SECURITY|CHANGELOG|(^|[^A-Za-z0-9_&/])#[0-9]+|(^|[^A-Za-z0-9_/])(packages/|scripts/|\.claude/|\.github/|\.touryou/worktrees)'

# plugin の根からの相対の、配布物（plugin に実在する script）のパス。内部のパスとして数えない。
# 許すのは、この 3 つだけ（後ろが語の続き〔.bak・x など〕のものは許さない）。plugin に実在することは、scripts/check-public-leaks.test.mjs が確かめる。
ALLOWED_DIST='scripts/(touryou-mcp-shim|install-runtime|runtime-version-notice)\.sh'
ALLOWED_SED="s#(^|[^A-Za-z0-9_/])${ALLOWED_DIST}([^A-Za-z0-9_./-]|\$)#\\1\\3#g"

usage() {
  echo "使い方: $0 [--name <名前>] <文書>..." >&2
  exit 2
}

name=""
if [ "${1:-}" = "--name" ]; then
  [ "$#" -ge 2 ] || usage
  name="$2"
  shift 2
  [ "$#" -eq 1 ] || usage
fi
[ "$#" -ge 1 ] || usage

# 配布物のパス（ALLOWED_DIST）を除いた行（隣り合う 2 つ目も除けるよう、変わらなくなるまで繰り返す）
strip_allowed() {
  local text="$1" prev
  while :; do
    prev="${text}"
    text="$(printf '%s\n' "${text}" | sed -E "${ALLOWED_SED}")"
    [ "${text}" != "${prev}" ] || break
  done
  printf '%s\n' "${text}"
}

bad=0
for file in "$@"; do
  [ -f "${file}" ] || { echo "check-public-leaks: ファイルがない: ${file}" >&2; exit 2; }
  label="${name:-${file}}"
  while IFS= read -r line; do
    [ -n "${line}" ] || continue
    # 行番号の接頭辞（<番号>:）を除いた本文を、配布物のパスを除いてから、もう一度かける
    # （パイプにすると、grep -q の早い終了で pipefail が働くので、here-string にする）
    stripped="$(strip_allowed "${line#*:}")"
    if ! grep -qE "${PATTERN}" <<<"${stripped}"; then
      continue
    fi
    echo "${label}: 開発側の情報が残っている: ${line}" >&2
    bad=1
  done < <(grep -nE "${PATTERN}" "${file}" || true)
done
exit "${bad}"
