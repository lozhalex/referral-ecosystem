-- Миграция: модуль "Репетиторы" + общая таблица споров
-- Безопасная: только CREATE TABLE, данные HousingServiceDispute мигрируются

-- 1. Общая таблица споров
CREATE TABLE IF NOT EXISTS "ServiceDispute" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "moduleId" TEXT NOT NULL,
  "requestId" INTEGER NOT NULL,
  "raisedBy" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'open',
  "resolution" TEXT,
  "resolvedBy" INTEGER,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "ServiceDispute_moduleId_status_idx" ON "ServiceDispute"("moduleId", "status");

-- 2. Миграция данных из HousingServiceDispute
INSERT INTO "ServiceDispute" ("moduleId", "requestId", "raisedBy", "reason", "status", "resolution", "resolvedBy", "createdAt")
SELECT 'housing', "requestId", "raisedBy", "reason", "status", "resolution", "resolvedBy", "createdAt"
FROM "HousingServiceDispute";

-- 3. Таблицы модуля "Репетиторы"
CREATE TABLE IF NOT EXISTS "TutorSubject" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "name" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "parentId" INTEGER,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE("name")
);

CREATE INDEX IF NOT EXISTS "TutorSubject_parentId_idx" ON "TutorSubject"("parentId");

CREATE TABLE IF NOT EXISTS "TutorProfile" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "userId" INTEGER NOT NULL UNIQUE,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "education" TEXT,
  "experience" TEXT,
  "about" TEXT,
  "formatOnline" BOOLEAN NOT NULL DEFAULT true,
  "formatOffline" BOOLEAN NOT NULL DEFAULT false,
  "offlineCityId" INTEGER,
  "offlineDistricts" TEXT,
  "ratePerHour" INTEGER NOT NULL DEFAULT 1000,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "TutorProfile_userId_idx" ON "TutorProfile"("userId");
CREATE INDEX IF NOT EXISTS "TutorProfile_status_idx" ON "TutorProfile"("status");

CREATE TABLE IF NOT EXISTS "TutorSubjectProfile" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "profileId" INTEGER NOT NULL,
  "subjectId" INTEGER NOT NULL,
  "ratePerHour" INTEGER NOT NULL DEFAULT 1000,
  UNIQUE("profileId", "subjectId")
);

CREATE TABLE IF NOT EXISTS "TutorRequest" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "userId" INTEGER NOT NULL,
  "subjectId" INTEGER NOT NULL,
  "grade" INTEGER,
  "goal" TEXT,
  "format" TEXT NOT NULL DEFAULT 'online',
  "address" TEXT,
  "description" TEXT NOT NULL,
  "budget" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'created',
  "completedAt" DATETIME,
  "confirmedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "TutorRequest_userId_idx" ON "TutorRequest"("userId");
CREATE INDEX IF NOT EXISTS "TutorRequest_subjectId_status_idx" ON "TutorRequest"("subjectId", "status");
CREATE INDEX IF NOT EXISTS "TutorRequest_status_idx" ON "TutorRequest"("status");

CREATE TABLE IF NOT EXISTS "TutorResponse" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "requestId" INTEGER NOT NULL,
  "tutorId" INTEGER NOT NULL,
  "message" TEXT,
  "rate" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE("requestId", "tutorId")
);

CREATE INDEX IF NOT EXISTS "TutorResponse_tutorId_idx" ON "TutorResponse"("tutorId");