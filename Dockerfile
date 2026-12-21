FROM node:22-slim
WORKDIR /app

# 依存関係を先に入れる（ソース変更時にキャッシュが効く）
COPY package.json package-lock.json ./
RUN npm ci

# ソースをコピーして本番ビルドする（next build）
COPY . .
RUN npm run build

ENV NODE_ENV=production
EXPOSE 3000

# 本番サーバーを起動する（next start）
CMD ["npm", "start"]
