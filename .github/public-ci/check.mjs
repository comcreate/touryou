// 公開リポジトリ（comcreate/touryou）の CI が使う検査。依存なし（Node だけ）。
// 公開側の CI（scripts/public-ci/ci.yml を、公開側の .github/workflows/ci.yml に置いたもの）が、開発リポジトリを読まずに動くよう、
// この script と同じディレクトリの plugin-allowlist.txt・top-level-allowlist.txt・check-public-leaks.sh を、公開側の .github/public-ci/ に写して使う。
//
// 使い方（公開リポジトリの根で）:
//   node .github/public-ci/check.mjs marketplace [--root <根>]
//     全 plugin の source が `./plugins/` で始まる文字列であること、plugin.json・marketplace.json・checksums.json の name・版の一致。
//   node .github/public-ci/check.mjs files [--root <根>]
//     最上位に置いてよいものの一覧（top-level-allowlist.txt）と、plugins/touryou/ が許可リスト（plugin-allowlist.txt）の中であること。
//   node .github/public-ci/check.mjs zip --zip <touryou-<版>.zip> --sha256 <その .sha256> [--root <根>]
//     Release の zip の sha256 を .sha256 と照合し、展開した中身が plugins/touryou/ と同じ（内容・実行ビット）であること。
// 失敗は終了コード 1（理由を標準エラーへ 1 行ずつ）。使い方の誤りは 2。
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

export const PLUGIN_NAME = "touryou";
export const PLUGIN_DIR = `plugins/${PLUGIN_NAME}`;
export const SOURCE_PREFIX = "./plugins/";

/**
 * 許可リスト（1 行 1 つの正規表現）を読む。空行・`#` で始まる行は書けない（エラー）。
 * grep -f（scripts/check-plugin-allowlist.sh）は、空行をすべてに一致する行、`#` の行をただの文字として読むので、
 * どの読み手でも同じになるよう、読み飛ばさずに断る。
 */
export function parseAllowlist(text) {
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop(); // 最後の改行
  return lines.map((l, i) => {
    if (l === "" || l.startsWith("#")) {
      throw new Error(`許可リストに、空行・# で始まる行は書けない（${i + 1} 行目）`);
    }
    return new RegExp(l);
  });
}

/** 最上位の許可リスト（1 行 1 つの名前。`#` で始まる行は注釈）を読む。 */
export function parseTopLevel(text) {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && !l.startsWith("#"));
}

/** marketplace.json の全 plugin の source が、`./plugins/` で始まる文字列（`..` を含まない）であること。 */
export function checkSources(marketplace) {
  const errors = [];
  const plugins = marketplace?.plugins;
  if (!Array.isArray(plugins) || plugins.length === 0) {
    return ["marketplace.json に plugins がない"];
  }
  for (const p of plugins) {
    const s = p?.source;
    const who = p?.name ?? "(名前なし)";
    if (typeof s !== "string") {
      errors.push(`${who}: source が文字列でない（相対パスだけを許す）: ${JSON.stringify(s)}`);
    } else if (!s.startsWith(SOURCE_PREFIX)) {
      errors.push(`${who}: source が ${SOURCE_PREFIX} で始まらない: ${s}`);
    } else if (s.split("/").includes("..")) {
      errors.push(`${who}: source に .. を含む: ${s}`);
    }
  }
  return errors;
}

/** plugin.json・marketplace.json・checksums.json の name・版の一致。 */
export function checkVersions({ plugin, marketplace, checksums }) {
  const errors = [];
  const version = plugin?.version;
  if (plugin?.name !== PLUGIN_NAME) {
    errors.push(`plugin.json の name が ${PLUGIN_NAME} でない: ${plugin?.name}`);
  }
  if (typeof version !== "string" || version === "") {
    return [...errors, "plugin.json に version がない"];
  }
  const entry = (marketplace?.plugins ?? []).find((p) => p?.name === plugin.name);
  if (entry === undefined) {
    errors.push(`marketplace.json に name が ${plugin.name} の項目がない`);
  } else {
    if (entry.version !== version) {
      errors.push(`版が違う: marketplace.json ${entry.version} / plugin.json ${version}`);
    }
    if (entry.source !== `./${PLUGIN_DIR}`) {
      errors.push(
        `source が ./${PLUGIN_DIR} でない（検査の対象と別の場所を指す）: ${entry.source}`,
      );
    }
  }
  if (checksums?.version !== version) {
    errors.push(`版が違う: checksums.json ${checksums?.version} / plugin.json ${version}`);
  }
  const arm64 = checksums?.assets?.["darwin-arm64"]?.name;
  if (arm64 !== `touryou-${version}-darwin-arm64.tar.gz`) {
    errors.push(`checksums.json の assets.darwin-arm64.name が版と合わない: ${arm64}`);
  }
  const mcpb = checksums?.extensions?.mcpb?.name;
  if (mcpb !== `touryou-mcp-${version}.mcpb`) {
    errors.push(`checksums.json の extensions.mcpb.name が版と合わない: ${mcpb}`);
  }
  return errors;
}

/** plugin の根からの相対パスが、許可リストの中であること（`/` で終わるディレクトリは見ない）。 */
export function checkAllowlist(paths, patterns) {
  return paths
    .filter((p) => !p.endsWith("/") && !patterns.some((re) => re.test(p)))
    .map((p) => `許可リストにないファイル: ${p}`);
}

/** リポジトリの根のファイル一覧（git ls-files）が、最上位の許可リストの中であること。plugins/ の下は touryou だけ。 */
export function checkTopLevel(files, allowed) {
  const errors = [];
  const tops = new Set(files.map((f) => f.split("/")[0]));
  for (const t of [...tops].sort()) {
    if (!allowed.includes(t)) errors.push(`最上位に置いてよいものの一覧にない: ${t}`);
  }
  for (const f of files) {
    if (f.startsWith("plugins/") && !f.startsWith(`${PLUGIN_DIR}/`)) {
      errors.push(`plugins/ の下は ${PLUGIN_NAME}/ だけ: ${f}`);
    }
  }
  return errors;
}

/** `<64 桁の 16 進>  <名前>` の .sha256 を読む。 */
export function parseSha256File(text) {
  const m = /^([0-9a-f]{64}) [ *]?([^\s/\\]+)\n?$/.exec(text);
  if (m === null) throw new Error("sha256 のファイルの形が正しくない");
  return { sha256: m[1], name: m[2] };
}

/** zip の中身の sha256 が、.sha256 の値と、zip の名前の両方で合うこと。 */
export function checkZipSha256({ zipName, zipBytes, sha256Text }) {
  let parsed;
  try {
    parsed = parseSha256File(sha256Text);
  } catch (e) {
    return [`${zipName}.sha256: ${e.message}`];
  }
  const errors = [];
  if (parsed.name !== zipName) {
    errors.push(`.sha256 の中のファイル名が違う: ${parsed.name}（${zipName} のはず）`);
  }
  const actual = createHash("sha256").update(zipBytes).digest("hex");
  if (actual !== parsed.sha256) {
    errors.push(`zip の sha256 が .sha256 と違う: ${actual} / ${parsed.sha256}`);
  }
  return errors;
}

/** ディレクトリの中身を、相対パス → { type, exec, bytes | link } にする。 */
function snapshot(dir) {
  const out = new Map();
  const walk = (rel) => {
    for (const ent of readdirSync(join(dir, rel)).sort()) {
      const r = rel === "" ? ent : `${rel}/${ent}`;
      const st = lstatSync(join(dir, r));
      if (st.isDirectory()) walk(r);
      else if (st.isSymbolicLink()) out.set(r, { type: "link", link: readlinkSync(join(dir, r)) });
      else
        out.set(r, {
          type: "file",
          exec: (st.mode & 0o111) !== 0,
          bytes: readFileSync(join(dir, r)),
        });
    }
  };
  walk("");
  return out;
}

/** 2 つのディレクトリが同じこと（`diff -r` と同じ内容の比較に、実行ビットとシンボリックリンクの先を足す）。 */
export function compareTrees(left, right, names = { left: "zip", right: "plugins" }) {
  const errors = [];
  const a = snapshot(left);
  const b = snapshot(right);
  for (const p of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    const x = a.get(p);
    const y = b.get(p);
    if (x === undefined) errors.push(`${names.right} にだけある: ${p}`);
    else if (y === undefined) errors.push(`${names.left} にだけある: ${p}`);
    else if (x.type !== y.type) errors.push(`種類が違う（ファイルとリンク）: ${p}`);
    else if (x.type === "link") {
      if (x.link !== y.link) errors.push(`リンクの先が違う: ${p}`);
    } else {
      if (!x.bytes.equals(y.bytes)) errors.push(`内容が違う: ${p}`);
      if (x.exec !== y.exec) {
        errors.push(
          `実行ビットが違う: ${p}（${names.left} ${x.exec ? "あり" : "なし"} / ${names.right} ${y.exec ? "あり" : "なし"}）`,
        );
      }
    }
  }
  return errors;
}

const here = dirname(fileURLToPath(import.meta.url));

/** 同じディレクトリ（公開側へ写したとき）か、1 つ上（開発側の scripts/）にある一覧を探す。 */
function findList(name) {
  for (const p of [join(here, name), join(here, "..", name)]) if (existsSync(p)) return p;
  throw new Error(`${name} が見つからない`);
}

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

function gitFiles(root) {
  const r = spawnSync("git", ["-C", root, "ls-files", "-z"], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ls-files が失敗: ${r.stderr}`);
  return r.stdout.split("\0").filter(Boolean);
}

/** 公開リポジトリの根での検査の本体。失敗の理由を配列で返す。 */
export function run(cmd, { root, zip, sha256, allowlist, topLevel }) {
  switch (cmd) {
    case "marketplace": {
      const marketplace = readJson(join(root, ".claude-plugin", "marketplace.json"));
      const plugin = readJson(join(root, PLUGIN_DIR, ".claude-plugin", "plugin.json"));
      const checksums = readJson(join(root, PLUGIN_DIR, "checksums.json"));
      return [...checkSources(marketplace), ...checkVersions({ plugin, marketplace, checksums })];
    }
    case "files": {
      const files = gitFiles(root);
      let patterns;
      try {
        patterns = parseAllowlist(
          readFileSync(allowlist ?? findList("plugin-allowlist.txt"), "utf8"),
        );
      } catch (e) {
        return [e.message];
      }
      const allowed = parseTopLevel(
        readFileSync(topLevel ?? findList("top-level-allowlist.txt"), "utf8"),
      );
      const inPlugin = files
        .filter((f) => f.startsWith(`${PLUGIN_DIR}/`))
        .map((f) => f.slice(PLUGIN_DIR.length + 1));
      return [...checkTopLevel(files, allowed), ...checkAllowlist(inPlugin, patterns)];
    }
    case "zip": {
      const zipName = zip.split("/").pop();
      const errors = checkZipSha256({
        zipName,
        zipBytes: readFileSync(zip),
        sha256Text: readFileSync(sha256, "utf8"),
      });
      if (errors.length > 0) return errors;
      const tmp = mkdtempSync(join(tmpdir(), "touryou-public-ci-"));
      try {
        const r = spawnSync("unzip", ["-q", zip, "-d", tmp], { encoding: "utf8" });
        if (r.status !== 0) return [`zip を展開できない: ${r.stderr}`];
        return compareTrees(tmp, join(root, PLUGIN_DIR), { left: "zip", right: PLUGIN_DIR });
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    }
    default:
      throw new Error(`知らないコマンド: ${cmd}`);
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const usage = () => {
    process.stderr.write(
      "使い方: node check.mjs marketplace|files [--root <根>] | zip --zip <zip> --sha256 <.sha256> [--root <根>]\n",
    );
    process.exit(2);
  };
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      root: { type: "string", default: "." },
      zip: { type: "string" },
      sha256: { type: "string" },
      allowlist: { type: "string" },
      "top-level": { type: "string" },
    },
  });
  const [cmd] = positionals;
  if (!["marketplace", "files", "zip"].includes(cmd) || positionals.length !== 1) usage();
  if (cmd === "zip" && (values.zip === undefined || values.sha256 === undefined)) usage();
  const errors = run(cmd, {
    root: values.root,
    zip: values.zip,
    sha256: values.sha256,
    allowlist: values.allowlist,
    topLevel: values["top-level"],
  });
  if (errors.length > 0) {
    for (const e of errors) process.stderr.write(`public-ci ${cmd}: ${e}\n`);
    process.exit(1);
  }
  process.stdout.write(`public-ci ${cmd}: OK\n`);
}
