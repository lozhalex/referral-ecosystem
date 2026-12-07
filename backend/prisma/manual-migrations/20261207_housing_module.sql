-- ============================================================================
-- Миграция модуля «Обслуживание жилья» + ModuleVote (Спринты 1–4, 4.docx)
-- Дата: 2026-12-07
-- ТОЛЬКО АДДИТИВНАЯ: создаёт новые таблицы и индексы. Ничего не удаляет и не
-- изменяет в существующих таблицах (User, Wallet, Apartment, Meter и т.д.).
-- Потери данных нет. Предполагается, что этих таблиц ещё нет на проде.
--
-- Применение на проде (ПОСЛЕ бэкапа БД):
--   npx prisma db execute --file prisma/manual-migrations/20261207_housing_module.sql --schema prisma/schema.prisma
--
-- Примечание: поле User.phoneShareConsent должно уже существовать на проде
-- (добавлено вместе с модулем Домовой). Данная миграция его НЕ трогает.
-- ============================================================================

-- CreateTable
CREATE TABLE "ModuleVote" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "moduleId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "City" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true
);

-- CreateTable
CREATE TABLE "HousingServiceCategory" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true
);

-- CreateTable
CREATE TABLE "HousingServiceRequest" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "cityId" INTEGER NOT NULL,
    "categoryId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "budget" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'created',
    "acceptedMasterId" INTEGER,
    "confirmDeadline" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "HousingServiceRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "HousingServiceRequest_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "HousingServiceRequest_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "HousingServiceCategory" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HousingServiceResponse" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "requestId" INTEGER NOT NULL,
    "masterId" INTEGER NOT NULL,
    "message" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HousingServiceResponse_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "HousingServiceRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "HousingServiceResponse_masterId_fkey" FOREIGN KEY ("masterId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HousingServicePhoto" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "requestId" INTEGER NOT NULL,
    "filename" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HousingServicePhoto_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "HousingServiceRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HousingMasterProfile" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "cityId" INTEGER NOT NULL,
    "ratePerHour" INTEGER NOT NULL,
    "experience" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "lastEditedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HousingMasterProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "HousingMasterProfile_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HousingMasterCategory" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "profileId" INTEGER NOT NULL,
    "categoryId" INTEGER NOT NULL,
    "pricePerHour" INTEGER NOT NULL DEFAULT 100,
    CONSTRAINT "HousingMasterCategory_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "HousingMasterProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "HousingMasterCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "HousingServiceCategory" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HousingCategoryRequest" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HousingCategoryRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HousingMasterApplication" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "cityId" INTEGER NOT NULL,
    "categoryIds" TEXT NOT NULL,
    "ratePerHour" INTEGER NOT NULL,
    "experience" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejectReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HousingMasterApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "HousingMasterApplication_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "City" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HousingServiceDispute" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "requestId" INTEGER NOT NULL,
    "raisedBy" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "resolution" TEXT,
    "resolvedBy" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HousingServiceDispute_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "HousingServiceRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ModuleVote_moduleId_idx" ON "ModuleVote"("moduleId");
CREATE UNIQUE INDEX "ModuleVote_userId_moduleId_key" ON "ModuleVote"("userId", "moduleId");
CREATE UNIQUE INDEX "City_name_key" ON "City"("name");
CREATE UNIQUE INDEX "HousingServiceCategory_name_key" ON "HousingServiceCategory"("name");
CREATE INDEX "HousingServiceRequest_userId_idx" ON "HousingServiceRequest"("userId");
CREATE INDEX "HousingServiceRequest_cityId_status_idx" ON "HousingServiceRequest"("cityId", "status");
CREATE INDEX "HousingServiceResponse_masterId_idx" ON "HousingServiceResponse"("masterId");
CREATE UNIQUE INDEX "HousingServiceResponse_requestId_masterId_key" ON "HousingServiceResponse"("requestId", "masterId");
CREATE INDEX "HousingServicePhoto_requestId_idx" ON "HousingServicePhoto"("requestId");
CREATE UNIQUE INDEX "HousingMasterProfile_userId_key" ON "HousingMasterProfile"("userId");
CREATE UNIQUE INDEX "HousingMasterCategory_profileId_categoryId_key" ON "HousingMasterCategory"("profileId", "categoryId");
CREATE INDEX "HousingCategoryRequest_status_idx" ON "HousingCategoryRequest"("status");
CREATE INDEX "HousingMasterApplication_userId_idx" ON "HousingMasterApplication"("userId");
CREATE INDEX "HousingServiceDispute_status_idx" ON "HousingServiceDispute"("status");
