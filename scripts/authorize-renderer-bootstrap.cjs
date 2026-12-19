const { createHash } = require("node:crypto");
const { readFile, readdir, writeFile } = require("node:fs/promises");
const path = require("node:path");

const policyTag = /<meta\b[^>]*http-equiv="Content-Security-Policy"[^>]*>/i;
const scriptTag = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
const scriptPolicy = /\bscript-src (&#x27;|')self\1(?: \1sha256-[\w+/=]+\1)*(?=;|")/;

function authorizeBootstrap(html, filename) {
  const hashes = new Set();
  for (const [, attributes, script] of html.matchAll(scriptTag)) {
    if (!script.trim() || /\btype="application\/json"/i.test(attributes)) continue;
    if (!/^\s*\(globalThis\["TURBOPACK"\]/.test(script)) {
      throw new Error("Unexpected inline script in " + filename);
    }
    // HTML parsers normalize carriage returns before hashing inline scripts.
    const hash = createHash("sha256").update(script.replace(/\r\n?/g, "\n")).digest("base64");
    hashes.add(hash);
  }

  const policy = html.match(policyTag)?.[0];
  if (!policy || !scriptPolicy.test(policy)) {
    throw new Error("Renderer script policy missing in " + filename);
  }
  const updated = policy.replace(scriptPolicy, (directive, quote) => [
    "script-src " + quote + "self" + quote,
    ...Array.from(hashes, (hash) => quote + "sha256-" + hash + quote),
  ].join(" "));
  return html.replace(policy, updated);
}

async function updateDirectory(directory) {
  let pages = 0;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isDirectory() && entry.name !== "_next") {
      pages += await updateDirectory(filename);
    } else if (entry.isFile() && entry.name.endsWith(".html")) {
      const html = await readFile(filename, "utf8");
      const authorized = authorizeBootstrap(html, filename);
      if (authorized !== html) await writeFile(filename, authorized);
      pages += 1;
    }
  }
  return pages;
}

module.exports = async ({ packager }) => {
  const pages = await updateDirectory(path.join(packager.projectDir, "app"));
  if (!pages) throw new Error("No exported renderer pages were found.");
  console.log("Authorized the Next.js bootstrap in " + pages + " exported pages.");
};
