const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { mkdir, mkdtemp, readFile, rm, writeFile } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const authorize = require("../scripts/authorize-renderer-bootstrap.cjs");

test("authorizes only the exported Turbopack bootstrap in a React-escaped CSP", async (t) => {
  const projectDir = await mkdtemp(path.join(os.tmpdir(), "proxlyte-csp-"));
  t.after(() => rm(projectDir, { recursive: true, force: true }));
  const app = path.join(projectDir, "app");
  await mkdir(app);
  const page = path.join(app, "home.html");
  const policy = '<meta http-equiv="Content-Security-Policy" content="default-src &#x27;self&#x27;; script-src &#x27;self&#x27;; object-src &#x27;none&#x27;"/>';
  const bootstrap = '(globalThis["TURBOPACK"] || (globalThis["TURBOPACK"] = [])).push({});';
  const data = '<script type="application/json">{"value":"data"}</script>';
  await writeFile(page, policy + "<script>" + bootstrap + "</script>" + data);

  const packager = { projectDir };
  await authorize({ packager });
  const first = await readFile(page, "utf8");
  const digest = createHash("sha256").update(bootstrap).digest("base64");
  assert.ok(first.includes("script-src &#x27;self&#x27; &#x27;sha256-" + digest + "&#x27;;"));
  assert.ok(first.includes(data));
  assert.ok(!first.includes("unsafe-inline"));
  await authorize({ packager });
  assert.equal(await readFile(page, "utf8"), first);

  await writeFile(page, policy + '<script>console.log("unidentified script")</script>');
  await assert.rejects(authorize({ packager }), /Unexpected inline script/);
});
