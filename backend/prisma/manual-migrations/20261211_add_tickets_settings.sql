-- Таблица настроек модуля Билеты
CREATE TABLE IF NOT EXISTS "UserTicketsSettings" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "userId" INTEGER NOT NULL UNIQUE,
  "pushEnabled" BOOLEAN NOT NULL DEFAULT true,
  "cityId" INTEGER,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE,
  FOREIGN KEY ("cityId") REFERENCES "City"("id") ON DELETE SET NULL
);

-- Индекс для быстрого поиска
CREATE INDEX IF NOT EXISTS "idx_user_tickets_settings_userId" ON "UserTicketsSettings"("userId");