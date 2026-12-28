# Small enough for free hosts (their usual limit is 4 GB): Python, Chromium's headless build and Redis.
FROM python:3.12-slim-bookworm

ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PIP_NO_CACHE_DIR=1 PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
WORKDIR /srv

COPY requirements.txt .
RUN pip install -r requirements.txt \
  && apt-get update \
  && apt-get install -y --no-install-recommends redis-server tini fonts-noto-core fonts-noto-cjk fonts-noto-color-emoji \
  && playwright install --with-deps --only-shell chromium \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --create-home pwuser && install -d -o pwuser /data

COPY app ./app
COPY start.sh .

# Never run a browser that opens arbitrary websites as root.
USER pwuser

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD python -c "import os,urllib.request as u; u.urlopen(f'http://127.0.0.1:{os.getenv(\"PORT\",\"8000\")}/health', timeout=4)"

# tini (-s: also when it is not the first process) cleans up after Chromium's helper processes and passes SIGTERM on.
ENTRYPOINT ["tini", "-s", "--"]
CMD ["sh", "start.sh"]
