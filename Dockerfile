# syntax=docker/dockerfile:1

# 构建参数：
#   APP_BASE_PATH  部署子路径（如部署在 https://v2b.imar.xin/drama 用 /drama/；默认 /）
#   NPM_REGISTRY   npm 镜像源（国内可用 https://registry.npmmirror.com）
ARG APP_BASE_PATH=/
ARG NPM_REGISTRY=https://registry.npmjs.org

########## 阶段 1：构建前端 ##########
FROM node:22-bookworm-slim AS web-builder
ARG APP_BASE_PATH
ARG NPM_REGISTRY
ENV APP_BASE_PATH=${APP_BASE_PATH}
WORKDIR /build/web
COPY frontweb/package.json frontweb/package-lock.json ./
RUN npm config set registry ${NPM_REGISTRY} && npm ci --no-fund --no-audit
COPY frontweb/ ./
RUN npm run build

########## 阶段 2：安装后端生产依赖 ##########
# 单独一层并带上编译工具链：better-sqlite3 若预编译二进制下载失败可回退源码编译
# 注意：@mastra/* 要求 node >= 22.13，不要用 node:20
FROM node:22-bookworm-slim AS backend-deps
ARG NPM_REGISTRY
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend-node
COPY backend-node/package.json backend-node/package-lock.json ./
RUN npm config set registry ${NPM_REGISTRY} && npm ci --omit=dev --no-fund --no-audit

########## 阶段 3：运行时 ##########
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    PORT=5679 \
    WEB_DIST_PATH=/app/web-dist
# ffmpeg：视频合并/尾帧功能依赖（镜像内走 PATH，不用仓库里的 Windows 版 ffmpeg.exe）
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend-node
COPY --from=backend-deps /app/backend-node/node_modules ./node_modules
COPY backend-node/ ./
COPY --from=web-builder /build/web/dist /app/web-dist
# 示例项目（「新手？试试导入示例项目」入口读取 /app/example_drama/*.zip）
# 因 .dockerignore 排除该目录（体积大、属内容资产），改由 docker-compose.yml 挂载：
#   ./example_drama:/app/example_drama:ro
# 后端按 src/routes 上溯三级定位到 /app/example_drama
EXPOSE 5679
VOLUME ["/app/backend-node/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:5679/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server.js"]
