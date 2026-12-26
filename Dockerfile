FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/srv/backend \
    OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 DG_DATABASE_URL=sqlite:////var/lib/dataguard/dataguard.sqlite
WORKDIR /srv
COPY backend/requirements.txt /srv/backend/requirements.txt
ARG DEEP=0
RUN pip install --no-cache-dir -r backend/requirements.txt && \
    if [ "$DEEP" = 1 ]; then pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch==2.8.0; fi && \
    useradd --system --uid 10001 dataguard && mkdir -p /var/lib/dataguard && chown dataguard /var/lib/dataguard
COPY backend /srv/backend
COPY alembic.ini .
USER dataguard
EXPOSE 8000
CMD ["sh","-c","umask 077 && alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --no-access-log --limit-concurrency 8"]
