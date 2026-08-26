FROM node:18-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --only=prod
COPY . .
EXPOSE 3000
CMD ["node", "server.js"]
