-- Fix drift: EventOrganizer.userId UNIQUE создан inline (sqlite_autoindex_EventOrganizer_1),
-- а схема Prisma ожидает именованный индекс EventOrganizer_userId_key.
-- SQLite не позволяет DROP autoindex, поэтому пересоздаём таблицу с сохранением данных.
-- Запускать локально и на сервере ПЕРЕД npx prisma db push (см. scripts/fix-eventorganizer-index.ts).

PRAGMA foreign_keys=OFF;

CREATE TABLE "EventOrganizer_new" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "userId" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'approved',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "EventOrganizer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

INSERT INTO "EventOrganizer_new" ("id", "userId", "status", "createdAt", "updatedAt")
SELECT "id", "userId", "status", "createdAt", "updatedAt" FROM "EventOrganizer";

DROP TABLE "EventOrganizer";

ALTER TABLE "EventOrganizer_new" RENAME TO "EventOrganizer";

CREATE UNIQUE INDEX "EventOrganizer_userId_key" ON "EventOrganizer"("userId");
CREATE INDEX "EventOrganizer_status_idx" ON "EventOrganizer"("status");

PRAGMA foreign_keys=ON;
