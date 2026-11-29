# Goral's local Base mainnet fork: Base's own Foundry build (base/base-anvil v1.1.0, anvil with Base's precompiles
# such as the Coinbase B20 stock tokens). Chain id stays 8453 so USDC's EIP-3009 domain (x402) matches mainnet; every
# key the fork uses is generated for the fork and holds nothing on Base.
FROM node:24-slim
ARG TARGETARCH
ARG BASE_FOUNDRY=v1.1.0
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git && rm -rf /var/lib/apt/lists/* \
 && arch=$([ "$TARGETARCH" = "arm64" ] && echo arm64 || echo amd64) \
 && curl -fsSL "https://github.com/base/base-anvil/releases/download/${BASE_FOUNDRY}/foundry_${BASE_FOUNDRY}_linux_${arch}.tar.gz" | tar -xz -C /usr/local/bin anvil forge cast \
 && anvil --version
ENV FOUNDRY_BASE=true
EXPOSE 8783
CMD ["sh", "-c", "exec anvil --base --fork-url \"${BASE_RPC_URL:-https://mainnet.base.org}\" --host 0.0.0.0 --port 8783 --silent --retries 20 --fork-retry-backoff 1500"]
