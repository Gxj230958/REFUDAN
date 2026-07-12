#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports */

const path = require("node:path");

const majorNodeVersion = Number(process.versions.node.split(".")[0] || "0");
const guardScriptPath = path.resolve(__dirname, "node-webstorage-guard.cjs");
const normalizedGuardScriptPath = guardScriptPath.replace(/\\/g, "/");
const requireGuardOption = `--require=${normalizedGuardScriptPath}`;

if (!(process.env.NODE_OPTIONS || "").includes(normalizedGuardScriptPath)) {
  process.env.NODE_OPTIONS = [process.env.NODE_OPTIONS, requireGuardOption].filter(Boolean).join(" ");
}

require(guardScriptPath);

if (majorNodeVersion >= 25) {
  console.warn(
    `[REFUDAN] Detected Node ${process.versions.node}. Next.js 15 is more stable on Node 20 or Node 22 LTS. ` +
      `A compatibility guard is active for broken server-side web storage across Next workers.`,
  );
}

require("next/dist/bin/next");
