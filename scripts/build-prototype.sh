#!/usr/bin/env bash
# Builds design/prototype/index.html: src.html plus the real packages/core code, unminified.
set -euo pipefail
cd "$(dirname "$0")/.."
ESBUILD=$(find node_modules/.pnpm/node_modules/.bin node_modules/.pnpm/*/node_modules/esbuild/bin -name esbuild 2>/dev/null | sort | tail -1)
CORE=$("$ESBUILD" packages/core/src/index.ts --bundle --format=iife --global-name=MulluCore --target=es2022)
CORE="$CORE" node -e '
const fs = require("fs")
const mark = fs.readFileSync("design/brand/mark-on-plum.svg", "utf8").trim()
fs.writeFileSync("design/prototype/index.html", fs.readFileSync("design/prototype/src.html", "utf8")
  .replace("/*CORE*/", () => process.env.CORE).replace("<!--MARK-->", () => mark))'
echo "design/prototype/index.html"
