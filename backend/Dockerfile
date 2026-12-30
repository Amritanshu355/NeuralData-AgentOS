FROM python:3.12-slim
WORKDIR /service
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -m service && mkdir data && chown service data
COPY app ./app
USER service
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","8000"]
