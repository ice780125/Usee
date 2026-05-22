#!/usr/bin/env bash
# 只打包 Git 已跟踪的源码（约 14 个文件），不含 node_modules / dist / .env
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="see-upload.zip"
git archive --format=zip -o "$OUT" HEAD
echo "Created $OUT ($(unzip -l "$OUT" | tail -1))"
