#!/usr/bin/env node
// Fails when any package that the mobile app depends on would load a React
// (or React Native) other than the copy installed under apps/mobile.
// The web app uses React 18, the mobile app React 19; npm can hoist a mobile
// dependency next to the web app's React and silently break the app.
const fs = require("fs");
const path = require("path");
const { createRequire } = require("module");

const mobileDir = path.resolve(__dirname, "..");
const mobilePkg = require(path.join(mobileDir, "package.json"));
const SKIPPED = ["react-dom", "react-native-web"];
const PINNED = ["react", "react-native", "react-test-renderer"];

function resolvePackageDir(name, fromDir) {
  try {
    const req = createRequire(path.join(fromDir, "noop.js"));
    return fs.realpathSync(path.dirname(req.resolve(`${name}/package.json`)));
  } catch {
    return null;
  }
}

const expected = {};
for (const name of PINNED) {
  expected[name] = resolvePackageDir(name, mobileDir);
}
const problems = [];

const webDir = path.resolve(mobileDir, "..", "web");
for (const name of ["react", "react-native"]) {
  const dir = expected[name];
  if (!dir) {
    problems.push(`${name} cannot be resolved from apps/mobile`);
    continue;
  }
  const version = require(path.join(dir, "package.json")).version;
  if (version !== mobilePkg.dependencies[name]) {
    problems.push(
      `${name} resolves to ${version} from apps/mobile but package.json asks for ${mobilePkg.dependencies[name]}`
    );
  }
}
// The web app must keep its own React; both apps sharing one copy would break one of them.
const webReact = resolvePackageDir("react", webDir);
if (webReact && webReact === expected.react) {
  problems.push("apps/web and apps/mobile resolve the same react copy");
}

const seen = new Set();
const queue = Object.keys({
  ...mobilePkg.dependencies,
  ...mobilePkg.devDependencies,
}).map((name) => [name, mobileDir, "apps/mobile"]);

while (queue.length) {
  const [name, fromDir, parent] = queue.shift();
  const dir = resolvePackageDir(name, fromDir);
  if (!dir) continue; // optional or platform-specific package that is not installed
  if (PINNED.includes(name) && expected[name] && dir !== expected[name]) {
    problems.push(
      `${parent} loads ${name} from ${path.relative(process.cwd(), dir)} instead of ${path.relative(process.cwd(), expected[name])}`
    );
  }
  if (seen.has(dir)) continue;
  seen.add(dir);
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  } catch {
    continue;
  }
  const optionalPeers = Object.entries(pkg.peerDependenciesMeta ?? {})
    .filter(([, meta]) => meta && meta.optional)
    .map(([peer]) => peer);
  const deps = {
    ...pkg.dependencies,
    ...Object.fromEntries(
      Object.entries(pkg.peerDependencies ?? {}).filter(
        ([peer]) => !optionalPeers.includes(peer)
      )
    ),
  };
  for (const dep of Object.keys(deps)) {
    // Web-only renderers are never bundled for iOS.
    if (SKIPPED.includes(dep)) continue;
    queue.push([dep, dir, pkg.name]);
  }
}

if (problems.length) {
  console.error("Duplicate React problems in the mobile app:");
  for (const p of [...new Set(problems)]) console.error(`  - ${p}`);
  console.error(
    "Fix: see the 'Pinning React' section in apps/mobile/README.md, then reinstall."
  );
  process.exit(1);
}
console.log(
  `OK: ${seen.size} packages checked, react ${require(path.join(expected.react, "package.json")).version} and react-native ${require(path.join(expected["react-native"], "package.json")).version} come from apps/mobile.`
);
