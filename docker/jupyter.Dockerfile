FROM python:3.12-slim AS runtime

COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_NO_CACHE=1 \
    UV_SYSTEM_PYTHON=1

WORKDIR /workspace/notebooks

RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*

# Full-quality AI / RAG / Vector Search / Visualization stack
RUN uv pip install --index-url https://download.pytorch.org/whl/cpu torch \
 && uv pip install \
      jupyterlab>=4.3.0 \
      ipykernel>=6.29.0 \
      numpy>=1.26.0 \
      scipy>=1.14.0 \
      scikit-learn>=1.5.0 \
      pandas>=2.2.0 \
      matplotlib>=3.9.0 \
      seaborn>=0.13.2 \
      plotly>=5.24.0 \
      networkx>=3.3 \
      requests>=2.32.0 \
      openai>=1.55.0 \
      tiktoken>=0.8.0 \
      rank-bm25>=0.2.2 \
      faiss-cpu>=1.9.0 \
      umap-learn>=0.5.7 \
      sentence-transformers>=3.3.0

COPY docker/seed_notebooks.py /opt/seed/seed_notebooks.py

RUN useradd --create-home --shell /bin/bash nbuser \
 && mkdir -p /workspace/notebooks \
 && chown -R nbuser:nbuser /workspace /home/nbuser /opt/seed \
 && chmod 0777 /workspace/notebooks

USER nbuser

EXPOSE 8888

CMD ["sh", "-c", "python /opt/seed/seed_notebooks.py && exec jupyter lab --ip=0.0.0.0 --port=8888 --no-browser --ServerApp.root_dir=/workspace/notebooks --ServerApp.base_url=${JUPYTER_BASE_URL:-/jupyter/} --ServerApp.token=${JUPYTER_TOKEN:-} --ServerApp.password='' --ServerApp.allow_origin='*' --ServerApp.disable_check_xsrf=True"]
