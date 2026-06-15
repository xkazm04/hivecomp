FROM nvidia/cuda:12.6.0-runtime-ubuntu24.04 AS runtime

# Install minimal dependencies
RUN apt-get update && \
    apt-get install -y --no-install-recommends ca-certificates libgomp1 && \
    rm -rf /var/lib/apt/lists/*

# Create app directories
RUN mkdir -p /opt/hive/bin /opt/hive/models /tmp/hive-outputs

# Copy the sd.cpp binary (must be pre-built with CUDA support)
COPY sd /opt/hive/bin/sd
RUN chmod +x /opt/hive/bin/sd

# Copy the headless worker binary
COPY hive-headless /opt/hive/bin/hive-headless
RUN chmod +x /opt/hive/bin/hive-headless

# Models are mounted as a volume at runtime
VOLUME /opt/hive/models

# Health check port
EXPOSE 9090

# Environment defaults
ENV HIVE_BIN_DIR=/opt/hive/bin \
    HIVE_MODELS_DIR=/opt/hive/models \
    HIVE_OUTPUTS_DIR=/tmp/hive-outputs \
    HIVE_HEALTH_PORT=9090 \
    RUST_LOG=hive_headless=info

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:9090/health || exit 1

ENTRYPOINT ["/opt/hive/bin/hive-headless"]
