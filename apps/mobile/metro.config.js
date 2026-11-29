// Expo's default Metro config already understands npm workspaces.
// On top of it, always load react and react-native from the copy that
// apps/mobile resolves, never from the web app's React 18.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const config = getDefaultConfig(projectRoot);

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
