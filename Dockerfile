FROM docker.n8n.io/n8nio/n8n:latest

USER root

COPY --chmod=755 entrypoint.sh /usr/local/bin/n8n-cloud-entrypoint.sh

RUN mkdir -p /home/node/.n8n /opt/custom-certificates \
    && chown -R 1000:1000 /home/node/.n8n /opt/custom-certificates

USER 1000

ENV N8N_LISTEN_ADDRESS=0.0.0.0 \
    NODE_OPTIONS="--max-old-space-size=384"

EXPOSE 5678 7860

ENTRYPOINT ["tini", "--", "/usr/local/bin/n8n-cloud-entrypoint.sh"]

HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
    CMD node -e "const p=process.env.N8N_PORT||process.env.PORT||5678;fetch('http://127.0.0.1:'+p+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
