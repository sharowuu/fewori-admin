#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "Morrow Stripe 沙箱配置"
echo "========================"
echo "密钥只写入本机 .env.local，不会上传，也不会显示在终端。"
echo

if [ -f .env.local ]; then
  printf ".env.local 已存在。覆盖它？(y/N) "
  read -r overwrite
  case "$overwrite" in
    y|Y|yes|YES) ;;
    *) echo "已取消。"; exit 0 ;;
  esac
  cp .env.local ".env.local.backup.$(date +%Y%m%d%H%M%S)"
  echo "已备份原文件。"
  echo
fi

printf "1) 粘贴 Stripe 测试 Secret Key（sk_test_...，输入时不显示）: "
IFS= read -rs STRIPE_SECRET_KEY
printf "\n"
case "$STRIPE_SECRET_KEY" in
  sk_test_*) ;;
  *) echo "错误：Secret Key 应该以 sk_test_ 开头。"; exit 1 ;;
esac

printf "2) 粘贴 Stripe 测试 Publishable Key（pk_test_...）: "
IFS= read -rs STRIPE_PUBLISHABLE_KEY
printf "\n"
case "$STRIPE_PUBLISHABLE_KEY" in
  pk_test_*) ;;
  *) echo "错误：Publishable Key 应该以 pk_test_ 开头。"; exit 1 ;;
esac

printf "3) 粘贴 Stripe CLI Webhook Secret（whsec_...，可先留空）: "
IFS= read -rs STRIPE_WEBHOOK_SECRET
printf "\n"
if [ -n "$STRIPE_WEBHOOK_SECRET" ]; then
  case "$STRIPE_WEBHOOK_SECRET" in
    whsec_*) ;;
    *) echo "错误：Webhook Secret 应该以 whsec_ 开头。"; exit 1 ;;
  esac
fi

printf "4) 平台佣金百分比 [默认 5]: "
read -r STRIPE_PLATFORM_FEE_PERCENT
STRIPE_PLATFORM_FEE_PERCENT="${STRIPE_PLATFORM_FEE_PERCENT:-5}"

printf "5) 本地应用地址 [默认 http://127.0.0.1:3000]: "
read -r APP_URL
APP_URL="${APP_URL:-http://127.0.0.1:3000}"

umask 077
cat > .env.local <<ENVEOF
STRIPE_SECRET_KEY=$STRIPE_SECRET_KEY
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=$STRIPE_PUBLISHABLE_KEY
STRIPE_WEBHOOK_SECRET=$STRIPE_WEBHOOK_SECRET
STRIPE_CONNECT_COUNTRY=US
STRIPE_PLATFORM_FEE_PERCENT=$STRIPE_PLATFORM_FEE_PERCENT
NEXT_PUBLIC_APP_URL=$APP_URL
MORROW_SECURE_COOKIE=0
ENVEOF

chmod 600 .env.local
unset STRIPE_SECRET_KEY STRIPE_PUBLISHABLE_KEY STRIPE_WEBHOOK_SECRET

echo
echo "已写入：$ROOT/.env.local"
echo "权限：仅当前用户可读写（600）"
echo
echo "下一步："
echo "  1. 启动应用：npm run dev"
echo "  2. 运行 Stripe CLI："
echo "     stripe listen --forward-connect-to http://127.0.0.1:3000/api/stripe/webhook"
echo "  3. 如果 Webhook Secret 留空，把 CLI 输出的 whsec_... 重新运行本脚本填入。"
