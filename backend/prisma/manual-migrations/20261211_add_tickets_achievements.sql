-- Ачивки модуля «Билеты»
INSERT OR IGNORE INTO "Achievement" ("code", "title", "description", "icon", "moduleId", "condition") VALUES
  ('FIRST_TICKET', 'Первый билет', 'Куплен 1-й билет', '🎟️', 'tickets', '{"type":"ticket_count","threshold":1}'),
  ('CULTURE_VULTURE', 'Культурный человек', 'Куплено 10 билетов', '🎭', 'tickets', '{"type":"ticket_count","threshold":10}'),
  ('EARLY_ACCESS', 'Ранний птах', 'Использовал ранний доступ (СМАРТ)', '⏰', 'tickets', '{"type":"early_access"}'),
  ('ORGANIZER', 'Организатор', 'Создал мероприятие', '🎪', 'tickets', '{"type":"event_created"}'),
  ('SAVVY_BUYER', 'Выгодный покупатель', 'Получил скидку за рефералов', '💰', 'tickets', '{"type":"referral_discount"}'),
  ('FREE_TICKET', 'Халявщик', 'Бесплатный билет за 5 СМАРТ-рефералов', '🎁', 'tickets', '{"type":"free_ticket"}');