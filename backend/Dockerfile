FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY backend/requirements*.txt backend/
RUN pip install --no-cache-dir 'pip>=26.3' 'setuptools>=84.2.1' \
    && pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu --extra-index-url https://pypi.org/simple torch==2.15.0+cpu \
    && pip install --no-cache-dir -r backend/requirements.txt
COPY backend backend
COPY evaluation/dataset evaluation/dataset
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1"]
