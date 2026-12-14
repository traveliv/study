# Учебная игра: Vite в режиме разработки с перезагрузкой при изменении файлов
FROM node:26-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

EXPOSE 5173
CMD ["npm", "run", "dev"]
