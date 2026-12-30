#!/bin/bash
set -e # Останавливаем выполнение при любой ошибке

echo "🛑 Остановка PM2 (освобождаем RAM)..."
pm2 stop refpro-backend || true
pm2 delete refpro-backend 2>/dev/null || true

echo "📥 Обновление кода..."
cd /root/referral-ecosystem
git fetch origin && git reset --hard origin/main

echo "🔨 Сборка бэкенда (ОБЯЗАТЕЛЬНО)..."
cd backend
npm install
npx prisma db push
npm run build
cd ..

echo "🎨 Сборка фронтенда..."
cd frontend
NODE_OPTIONS=--max-old-space-size=1024 npm run build
cd ..

echo "📦 Копирование статики и пересоздание symlink..."
sudo rm -rf /var/www/refpro/*
sudo cp -r frontend/dist/* /var/www/refpro/
sudo ln -sf /var/www/uploads /var/www/refpro/uploads
sudo chown -R www-data:www-data /var/www/refpro
sudo chown -R www-data:www-data /var/www/uploads

echo "🚀 Запуск бэкенда и Nginx..."
pm2 start backend/dist/server.js --name refpro-backend
sudo systemctl restart nginx

echo "📊 Свободная память:"
free -h

echo "✅ Деплой успешно завершён!"
pm2 logs refpro-backend --lines 20