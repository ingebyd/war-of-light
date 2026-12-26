# The site imports the 3D scene from ../src, so both package folders are installed.
FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY web/package.json web/package-lock.json ./web/
RUN npm ci --no-audit --no-fund && npm ci --prefix web --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
COPY public ./public
COPY web ./web
WORKDIR /app/web
# Next.js fixes rewrites at build time.
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 ARENA_API=http://arena:8080
RUN npm run build && mkdir -p /data && chown -R node:node /data .next
USER node
EXPOSE 3000
CMD ["npx", "next", "start", "--hostname", "0.0.0.0", "--port", "3000"]
