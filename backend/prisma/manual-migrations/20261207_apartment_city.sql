-- Аддитивная миграция: привязка квартиры к городу
-- SQLite не поддерживает FK в ALTER TABLE ADD COLUMN — связь обеспечивает Prisma
-- Существующие квартиры получат cityId = NULL (безопасно, nullable)

ALTER TABLE "Apartment" ADD COLUMN "cityId" INTEGER;

CREATE INDEX "Apartment_cityId_idx" ON "Apartment"("cityId");