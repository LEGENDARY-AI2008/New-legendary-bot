FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl git gh procps xz-utils ripgrep python3 python3-psycopg python3-cryptography
RUN curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash -s -- --skip-setup --skip-browser --commit a6a705983d77be85fa50121eb5f7768f4f6c321d
ENV PATH="/root/.local/bin:/usr/local/bin:/usr/bin:/bin"
COPY patch_pairing.py /tmp/patch_pairing.py
# Install the WhatsApp bridge during build so it does not eat memory at startup
RUN set -e; \
    N=/root/.hermes/node/bin/node; [ -x "$N" ] || N=$(find / -name node -path '*/bin/node' -not -path '/proc/*' -not -path '*/node_modules/*' | head -n1); \
    D=$(dirname "$(find / -type f -path '*whatsapp-bridge/bridge.js' -not -path '/proc/*' -not -path '*/node_modules/*' | head -n1)"); \
    cd "$D"; PATH="$(dirname "$N"):$PATH" npm install; \
    python3 /tmp/patch_pairing.py "$D/bridge.js"; \
    "$N" --check "$D/bridge.js"; \
    ln -sf "$N" /usr/local/bin/bridge-node; ln -s "$D" /opt/wa-bridge
WORKDIR /app
COPY start.sh sync.py groups.py keys.py SOUL.md ./
CMD ["bash", "/app/start.sh"]
