FROM node:22-alpine
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY backend/ ./
COPY frontend/ ../frontend/
RUN mkdir /data && chown node /data
ENV DB=/data/petitions.db PORT=3000
USER node
EXPOSE 3000
CMD ["npm","start"]
