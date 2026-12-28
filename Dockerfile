FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node server.mjs bench-server.mjs portal.mjs sharing.mjs ./
COPY --chown=node:node public ./public
RUN mkdir -p /app/local && chown node:node /app/local
USER node
ENV PUBLIC_DEMO=true PUBLIC_PORT=8080 PORT=3001 ENABLE_LIVE_API=false
EXPOSE 8080
VOLUME ["/app/local"]
HEALTHCHECK --interval=30s CMD node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","server.mjs"]
