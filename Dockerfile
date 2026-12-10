FROM node:22-slim

WORKDIR /app

# Install minimal libs for sharp / @napi-rs/canvas & fonts
RUN apt-get update && apt-get install -y --no-install-recommends \
    fontconfig \
    fonts-dejavu-core \
    fonts-liberation \
    && rm -rf /var/lib/apt/lists/*

ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1

COPY package*.json ./
RUN npm install

COPY . .
RUN npm run build

ENV HOST=0.0.0.0
ENV PORT=10000
ENV EASYALBUM_DATA_DIR=/tmp/easyalbum-cloud-data
ENV NODE_OPTIONS="--max-old-space-size=360"

RUN mkdir -p /tmp/easyalbum-cloud-data && chmod 777 /tmp/easyalbum-cloud-data

EXPOSE 10000

CMD ["npm", "start"]
