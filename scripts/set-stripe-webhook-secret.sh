#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ ! -f .env.local ]; then
  echo "未找到 .env.local，请先运行 scripts/setup-stripe-env.sh"
  exit 1
fi

printf "粘贴 Stripe CLI 输出的 Webhook Secret（whsec_...，输入时不显示）: "
IFS= read -rs WEBHOOK_SECRET
printf "\n"

case "$WEBHOOK_SECRET" in
  whsec_*) ;;
  *) echo "错误：Webhook Secret 应该以 whsec_ 开头。"; exit 1 ;;
esac

TMP="$(mktemp)"
awk -F= -v value="$WEBHOOK_SECRET" '
  BEGIN { OFS="="; found=0 }
  $1 == "STRIPE_WEBHOOK_SECRET" { print $1, value; found=1; next }
  { print }
  END { if (!found) print "STRIPE_WEBHOOK_SECRET", value }
' .env.local > "$TMP"
mv "$TMP" .env.local
chmod 600 .env.local
unset WEBHOOK_SECRET

echo "Webhook Secret 已更新到 .env.local（未显示密钥）。"
