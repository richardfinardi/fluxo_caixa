FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home --uid 10001 muse && mkdir /data && chown muse:muse /data
COPY flow.py server.py demo_public.py ./
ENV MUSE_MODE=demo MUSE_DB_PATH=/data/drafts.db PORT=8000
USER muse
EXPOSE 8000
CMD ["python","server.py"]
