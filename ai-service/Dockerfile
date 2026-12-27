FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Build with --build-arg INSTALL_ML=true to install local open-source ML models
ARG INSTALL_ML=false
COPY requirements-ml.txt .
RUN if [ "$INSTALL_ML" = "true" ]; then pip install --no-cache-dir -r requirements-ml.txt; fi

# Create an unprivileged system user and writable HuggingFace cache directory
RUN groupadd --system appgroup \
  && useradd --system --gid appgroup --create-home --home-dir /home/appuser --shell /usr/sbin/nologin appuser \
  && mkdir -p /home/appuser/.cache/huggingface \
  && chown -R appuser:appgroup /home/appuser

COPY --chown=appuser:appgroup app ./app

ENV HOME=/home/appuser
ENV HF_HOME=/home/appuser/.cache/huggingface
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV ENABLE_TRANSFORMERS=false
ENV HOST=0.0.0.0
ENV PORT=8000

USER appuser
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
