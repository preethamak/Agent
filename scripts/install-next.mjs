import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  constants,
  rmdirSync,
  lstatSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  renameSync,
  unlinkSync,
} from "node:fs";
import { join, relative, resolve, dirname, basename } from "node:path";
import ts from "typescript";

const routes = {
  "auth/agent/start": ["GET"],
  "auth/agent/callback": ["GET"],
  "auth/agent/logout": ["POST"],
  workspace: ["GET", "POST"],
  pending: ["GET"],
};
const root = resolve(import.meta.dirname, "..");
const info = (path) => lstatSync(path, { throwIfNoEntry: false });
function requireSafe(valid, message) {
  if (!valid) throw new Error(message);
}
function existing(path) {
  const file = info(path);
  if (!file) return;
  requireSafe(
    file.isFile() && file.nlink === 1 && file.size < 2000000,
    "Review " + path + " before installing.",
  );
  return readFileSync(path, "utf8");
}
function checkDir(path) {
  if (path === ".") return;
  checkDir(dirname(path));
  const file = info(path);
  requireSafe(
    !file || file.isDirectory(),
    "Review linked or conflicting directory " + path,
  );
}
function pageWithButton(page, source) {
  const file = ts.createSourceFile(
    page,
    source,
    ts.ScriptTarget.Latest,
    true,
    page.endsWith("tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.JSX,
  );
  requireSafe(
    !file.parseDiagnostics.length &&
      !/ContinueWithAgent|Continue with Agent|@agent\/react|\/auth\/agent\/start/.test(
        source,
      ),
    "Review existing login code or page syntax before proceeding.",
  );
  const mains = [];
  function inspect(node) {
    if (
      ts.isJsxElement(node) &&
      node.openingElement.tagName.getText(file) === "main"
    )
      mains.push(node);
    ts.forEachChild(node, inspect);
  }
  inspect(file);
  requireSafe(
    mains.length === 1,
    "Expected one main element on the home page. Place the button manually.",
  );
  const main = mains[0];
  const marker = "{/* continue-with-agent */}";
  const index = source.indexOf(marker);
  requireSafe(
    index === -1 ||
      (index === source.lastIndexOf(marker) &&
        main.children.some((child) => child.getText(file) === marker)),
    "Place a single insertion comment directly inside main.",
  );
  const at = index === -1 ? main.closingElement.getStart(file) : index;
  const first = file.statements.find(
    (node) =>
      !(ts.isExpressionStatement(node) && ts.isStringLiteral(node.expression)),
  );
  const start = first.getStart(file);
  const imports =
    'import { ContinueWithAgent } from "@agent/react";\nimport "@agent/react/button.css";\n';
  return (
    source.slice(0, start) +
    imports +
    source.slice(start, at) +
    "<ContinueWithAgent />" +
    (index === -1 ? "\n" : "") +
    source.slice(at + (index === -1 ? 0 : marker.length))
  );
}

export function applyNext(pkg, servers, gradle, frameworks, dryRun = false) {
  requireSafe(
    servers.length === 1 &&
      servers[0] === "node" &&
      !gradle &&
      frameworks.length === 1 &&
      frameworks[0] === "next" &&
      !pkg.workspaces &&
      (!pkg.packageManager || pkg.packageManager.startsWith("npm@")) &&
      ![
        "pnpm-lock.yaml",
        "yarn.lock",
        "bun.lock",
        "bun.lockb",
        "npm-shrinkwrap.json",
        "pages",
        "src/pages",
        "middleware.ts",
        "middleware.js",
        "proxy.ts",
        "proxy.js",
        "src/proxy.ts",
        "src/proxy.js",
        "src/middleware.ts",
        "src/middleware.js",
      ].some(info),
    "Automatic setup requires one standalone npm Next.js App Router backend with no conflicting routing layer.",
  );
  requireSafe(
    /^([~^])?16\./.test(pkg.dependencies?.next) &&
      /^([~^])?19\./.test(pkg.dependencies?.react) &&
      /^([~^])?19\./.test(pkg.dependencies?.["react-dom"]),
    "Expected Next.js 16 and React 19 dependencies.",
  );
  const roots = ["app", "src/app"].filter(info);
  requireSafe(roots.length === 1, "Choose a single App Router directory.");
  const app = roots[0];
  checkDir(app);
  checkDir("node_modules/@agent");
  checkDir(".local");
  const pages = ["js", "jsx", "tsx"]
    .map((ext) => join(app, "page." + ext))
    .filter(info);
  requireSafe(pages.length === 1, "Expected one home page in " + app + ".");
  const page = pages[0],
    source = existing(page);
  const files = new Map();
  for (const module of [
    "store.mjs",
    "website.mjs",
    "members.mjs",
    "usage.mjs",
    "outbox.mjs",
    "hooks.mjs",
    "traffic.mjs",
  ])
    files.set(
      join(app, "_agent", module),
      existing(join(root, "scripts/next", module)),
    );
  for (const [path, methods] of Object.entries(routes)) {
    const from = relative(join(app, path), join(app, "_agent/website.mjs"));
    const code =
      'import { handle } from "' +
      from +
      '";\nexport const runtime = "nodejs";\nexport const dynamic = "force-dynamic";\n' +
      methods
        .map((method) => "export const " + method + " = handle;\n")
        .join("");
    files.set(join(app, path, "route.js"), code);
  }
  for (const path of files.keys()) checkDir(dirname(path));
  const ignore = existing(".gitignore") ?? "";
  const installed = [...files].every(([path, code]) => existing(path) === code);
  const archives = ["identity", "react"].map((name) =>
    join(root, ".local/sdk/agent-" + name + "-0.1.0.tgz"),
  );
  if (
    installed &&
    source.includes("<ContinueWithAgent />") &&
    source.includes('from "@agent/react"') &&
    ignore.includes("/.local/")
  ) {
    for (const name of ["identity", "react"]) {
      const location = "node_modules/@agent/" + name;
      checkDir(location);
      requireSafe(
        JSON.parse(existing(location + "/package.json") ?? "{}").version ===
          "0.1.0",
        "Review installed SDK versions.",
      );
    }
    return { status: "unchanged", app };
  }
  for (const name of ["auth/agent", "workspace", "pending", "_agent"])
    requireSafe(
      !info(join(app, name)),
      "Existing " + name + " left unchanged. Integrate manually.",
    );
  requireSafe(
    !info(".local") &&
      !Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).some(
        (name) => name.startsWith("@agent/"),
      ),
    "Review existing local data or SDKs before installing.",
  );
  requireSafe(
    dryRun || archives.every((archive) => info(archive)?.isFile()),
    "Run npm run sdk:pack in the Agent checkout first.",
  );
  requireSafe(
    !info("agent-sdk"),
    "Existing agent-sdk directory left unchanged.",
  );
  const updated = pageWithButton(page, source);
  if (dryRun)
    return {
      status: "planned",
      app,
      page,
      routes: Object.keys(routes).map((path) => "/" + path),
      files: [
        ...files.keys(),
        page,
        ".gitignore",
        "package.json",
        "package-lock.json",
        ...archives.map((file) => join("agent-sdk", basename(file))),
      ],
      sdkReady: archives.every((file) => info(file)?.isFile() === true),
      nextSteps: [
        "Build missing SDK archives in the Agent checkout",
        "Run --apply from this project",
        "Register your exact callback and verify HTTPS ownership",
        "Connect the server key and test a returning agent",
      ],
    };
  const saved = ["package.json", "package-lock.json"].map((path) => [
    path,
    existing(path),
  ]);
  // Keep file: dependencies portable when the site is cloned without the provider.
  const copies = [];
  mkdirSync("agent-sdk");
  try {
    for (const archive of archives) {
      const copy = join("agent-sdk", basename(archive));
      copyFileSync(archive, copy, constants.COPYFILE_EXCL);
      copies.push(copy);
    }
    execFileSync(
      "npm",
      [
        "install",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        "--workspaces=false",
        "--prefer-offline",
        ...copies.map((path) => "./" + path),
      ],
      { timeout: 120000, stdio: "pipe" },
    );
  } catch {
    for (const copy of copies) unlinkSync(copy);
    rmdirSync("agent-sdk");
    for (const [path, contents] of saved) {
      if (contents !== undefined) writeFileSync(path, contents);
      else if (info(path)?.isFile()) unlinkSync(path);
    }
    throw Error(
      "SDK install failed. Check npm and the cache, then inspect node_modules. Login files were left alone.",
    );
  }
  requireSafe(
    existing(page) === source && (existing(".gitignore") ?? "") === ignore,
    "Files changed during installation. Review the dependency changes.",
  );
  const added = [];
  try {
    for (const [path, body] of files) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, body, { flag: "wx" });
      added.push(path);
    }
    const temp = page + ".agent-tmp";
    writeFileSync(temp, updated, { flag: "wx", mode: info(page).mode });
    added.push(temp);
    writeFileSync(
      ".gitignore",
      ignore + (ignore && !ignore.endsWith("\n") ? "\n" : "") + "/.local/\n",
    );
    renameSync(temp, page);
  } catch (error) {
    for (const path of added.reverse()) unlinkSync(path);
    throw error;
  }
  return {
    status: "installed",
    app,
    page,
    routes: Object.keys(routes).map((path) => "/" + path),
  };
}
