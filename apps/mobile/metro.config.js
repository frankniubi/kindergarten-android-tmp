const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

// Watch monorepo packages (e.g. packages/shared)
config.watchFolders = [path.resolve(workspaceRoot, "packages")];

// Resolve packages from both apps/mobile/node_modules and root node_modules
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];

// pnpm symlinks support
config.resolver.unstable_enableSymlinks = true;

module.exports = config;
