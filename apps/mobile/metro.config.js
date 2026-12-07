// Expo's default Metro config already understands npm workspaces.
// On top of it, always load react and react-native from the copy that
// apps/mobile resolves, never from the web app's React 18.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const config = getDefaultConfig(projectRoot);

// Metro watches the whole monorepo. Skip the web app's generated test output (Playwright
// screenshots and reports): it is never part of the mobile bundle, and files OneDrive keeps
// only in the cloud there make Metro's crawl fail with "readlink EINVAL".
const generatedOutput = /[\\/]apps[\\/]web[\\/](test-results|playwright-report)[\\/].*/;
const blockList = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(blockList) ? blockList : blockList ? [blockList] : []),
  generatedOutput,
];

const pinned = ["react", "react-native"];
const upstreamResolve = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const isPinned = pinned.some(
    (name) => moduleName === name || moduleName.startsWith(`${name}/`)
  );
  const origin = isPinned
    ? { ...context, originModulePath: path.join(projectRoot, "index.ts") }
    : context;
  return (upstreamResolve ?? origin.resolveRequest)(
    origin,
    moduleName,
    platform
  );
};

module.exports = config;
