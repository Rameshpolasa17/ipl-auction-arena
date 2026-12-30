FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
# Writable folder for saved rooms (works for non-root hosts such as Hugging Face Spaces). Mount a volume here to keep rooms across restarts.
ENV IPL_DATA_DIR=/tmp/ipl-data
RUN mkdir -p /tmp/ipl-data && chmod 777 /tmp/ipl-data
# The server listens on $PORT. Hugging Face expects 7860, Koyeb injects its own PORT, Render injects PORT too.
ENV PORT=7860
EXPOSE 7860
CMD ["node", "server.js"]
