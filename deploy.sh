#!/usr/bin/env bash
# 一键部署：构建镜像 + 启动 + 健康检查（幂等，可反复执行）
# 用法：
#   bash deploy.sh                 # 默认 APP_BASE_PATH=/（直接 IP:5679 访问）
#   APP_BASE_PATH=/drama/ bash deploy.sh   # 部署到子路径（需 Nginx 转发 /drama/ → 5679）
#   NPM_REGISTRY=https://registry.npmmirror.com bash deploy.sh   # 国内加速
set -euo pipefail
cd "$(dirname "$0")"

APP_BASE_PATH="${APP_BASE_PATH:-/}"
NPM_REGISTRY="${NPM_REGISTRY:-https://registry.npmjs.org}"
PORT="${PORT:-5679}"

echo "== 1/6 环境检查 =="
command -v docker >/dev/null 2>&1 || { echo "✗ 未安装 docker，请先安装：curl -fsSL https://get.docker.com | sudo sh"; exit 1; }
if ! docker compose version >/dev/null 2>&1; then
  echo "✗ 需要 docker compose v2（docker compose 命令）"; exit 1
fi
DOCKER="docker"
if ! docker ps >/dev/null 2>&1; then
  echo "→ 当前用户无 docker 权限，改用 sudo"
  DOCKER="sudo docker"
fi
echo "✓ docker $($DOCKER --version | awk '{print $3}')"
df -h . | tail -1 | awk '{print "→ 当前磁盘可用: "$4}'

echo "== 2/6 准备 .env =="
if [ ! -f .env ]; then
  {
    echo "APP_BASE_PATH=${APP_BASE_PATH}"
    echo "AUTH_CENTER_URL=https://v2b.imar.xin"
    echo "V2B_EMBED_PUBLIC_URL=https://v2b.imar.xin"
    echo "NPM_REGISTRY=${NPM_REGISTRY}"
  } > .env
  echo "✓ 已生成 .env"
else
  echo "→ 已存在 .env，沿用（如需改子路径请编辑 APP_BASE_PATH）"
fi
grep -q '^NPM_REGISTRY=' .env || echo "NPM_REGISTRY=${NPM_REGISTRY}" >> .env
echo "--- .env ---"; sed 's/^/  /' .env

echo "== 3/6 构建镜像（首次约 3-6 分钟）=="
$DOCKER compose build

echo "== 4/6 启动容器 =="
$DOCKER compose up -d

echo "== 5/6 等待健康检查（最多 90 秒）=="
ok=0
for i in $(seq 1 45); do
  if curl -fsS "http://127.0.0.1:${PORT}/health" >/dev/null 2>&1; then ok=1; break; fi
  sleep 2
done
if [ "$ok" = "1" ]; then
  echo "✓ 服务已就绪"
else
  echo "✗ 健康检查未通过，最近日志："
  $DOCKER compose logs --tail=60
  exit 1
fi

echo "== 6/6 当前状态 =="
$DOCKER compose ps
IP=$(hostname -I 2>/dev/null | awk '{print $1}')
echo ""
echo "访问地址: http://${IP:-127.0.0.1}:${PORT}${APP_BASE_PATH}"
echo "首次打开：首页 → 生成一张图验证；AI 配置里检查厂商 Key。"
echo "查看日志: $DOCKER compose logs -f --tail=100"
