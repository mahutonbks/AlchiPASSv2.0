FROM node:24.24.0-trixie-slim AS dependances
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/admin/package.json apps/admin/
COPY apps/commun/package.json apps/commun/
COPY apps/kiosque/package.json apps/kiosque/
COPY apps/mobile/package.json apps/mobile/
COPY apps/server/package.json apps/server/

# --ignore-scripts : better-sqlite3 fournit son binaire, npm voudrait le recompiler.
FROM dependances AS interfaces
RUN npm ci --ignore-scripts
COPY apps apps
RUN npm run build

FROM dependances
ENV NODE_ENV=production HOTE=0.0.0.0 PORT=3000 DB_PATH=/donnees/alchipass.db
RUN npm ci --ignore-scripts --omit=dev -w @alchipass/server && npm cache clean --force \
  && install -d -o node -g node -m 700 /donnees
COPY apps/server/src apps/server/src
COPY apps/commun/public apps/commun/public
COPY --from=interfaces /app/apps/admin/dist apps/admin/dist
COPY --from=interfaces /app/apps/kiosque/dist apps/kiosque/dist
COPY --from=interfaces /app/apps/mobile/dist apps/mobile/dist
WORKDIR /app/apps/server
USER node
VOLUME /donnees
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --start-interval=1s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/sante').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/index.ts"]
