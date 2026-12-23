# Prima si costruisce l'interfaccia, poi resta solo quello che serve a girare. Va bene su Arm (Oracle) e su x86 (Azure).
FROM node:24-slim AS costruzione
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=costruzione /app/node_modules ./node_modules
COPY --from=costruzione /app/sito ./sito
COPY package.json version.json links.json ./
COPY src/server ./src/server
COPY src/condiviso ./src/condiviso
COPY migrazioni ./migrazioni
# Il volume delle copie nasce di «node»: il processo non è mai root.
RUN mkdir /copie && chown node:node /copie
USER node
EXPOSE 3100
CMD ["node", "src/server/avvio.ts"]
