// Отправка сообщений админу через Telegram Bot API (19.docx).
// TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID пользователь добавляет в .env самостоятельно после деплоя.
export const sendTelegramMessage = async (text: string): Promise<void> => {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    console.error('Telegram не настроен: отсутствуют TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID в .env');
    return;
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    if (!res.ok) {
      console.error(`Telegram send failed (${res.status}):`, await res.text());
    }
  } catch (err) {
    console.error('Telegram send error:', err);
  }
};
