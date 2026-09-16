FROM python:3.12-slim AS builder

ENV PIP_NO_CACHE_DIR=1
WORKDIR /worker

# gcc/g++/libxml2-dev/libxslt1-dev solo hacen falta para COMPILAR extensiones
# nativas (lxml, vía scrapy/extruct/trafilatura) durante pip install — nunca
# más, una vez instaladas. Viven solo en esta etapa "builder", que se
# descarta entera; la imagen final de abajo nunca los ve.
RUN apt-get update \
    && apt-get install -y --no-install-recommends gcc g++ libxml2-dev libxslt1-dev \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /worker

# Solo las librerías de RUNTIME (sin -dev, sin compilador) que las
# extensiones nativas instaladas en /install necesitan para cargar en
# tiempo de ejecución (ELF linkeado contra libxml2.so/libxslt.so).
RUN apt-get update \
    && apt-get install -y --no-install-recommends libxml2 libxslt1.1 \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /install /usr/local
RUN playwright install --with-deps chromium

COPY app ./app

CMD ["python", "-m", "app.main"]
