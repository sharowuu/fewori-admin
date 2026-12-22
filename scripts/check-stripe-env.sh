#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ ! -f .env.local ]; then
  echo "未找到 .env.local"
  exit 1
fi

check_key() {
  local name="$1"
  local prefix="$2"
  local value
  value="$(awk -F= -v key="$name" '$1 == key {print substr($0, index($0, "=") + 1); exit}' .env.local)"
  if [ -z "$value" ]; then
    echo "$name：未填写"
  elif [ "$prefix" != "" ] && [[ "$value" != "$prefix"* ]]; then
    echo "$name：格式不对（应以 $prefix 开头）"
  else
    echo "$name：已填写"
  fi
}

check_key STRIPE_SECRET_KEY sk_test_
check_key NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY pk_test_
check_key STRIPE_WEBHOOK_SECRET whsec_

echo "STRIPE_CONNECT_COUNTRY：$(awk -F= '$1 == "STRIPE_CONNECT_COUNTRY" {print $2}' .env.local)"
echo "STRIPE_PLATFORM_FEE_PERCENT：$(awk -F= '$1 == "STRIPE_PLATFORM_FEE_PERCENT" {print $2}' .env.local)"
echo "NEXT_PUBLIC_APP_URL：$(awk -F= '$1 == "NEXT_PUBLIC_APP_URL" {print $2}' .env.local)"
echo "FEWORI_SECURE_COOKIE：$(awk -F= '$1 == "FEWORI_SECURE_COOKIE" {print $2}' .env.local)"
