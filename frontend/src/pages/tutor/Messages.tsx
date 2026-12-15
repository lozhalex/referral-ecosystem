import { useState } from 'react';
import { MessageCircle, Send, ArrowLeft } from 'lucide-react';
import { apiClient } from '../../api/client';

export interface Dialog {
  userId: number;
  phone: string;
  subjectId: number | null;
  subject: string | null;
  lastMessage: string;
  lastCreatedAt: string;
  messagesCount: number;
  hasUnread: boolean;
  hasReply: boolean;
}

interface FeedMessage {
  id: number;
  text: string;
  isFromTutor: boolean;
  fromUserId: number;
  subject: string | null;
  createdAt: string;
}

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

// Панель переписки: mode='tutor' — вкладка репетитора (с ответами),
// mode='student' — блок ученика (только просмотр, статус Отправлено/Ответ получен).
export default function MessagesPanel({ mode, dialogs, myUserId, onChanged }: {
  mode: 'tutor' | 'student';
  dialogs: Dialog[];
  myUserId: number | null;
  onChanged: () => void;
}) {
  const [openDialog, setOpenDialog] = useState<Dialog | null>(null);
  const [feed, setFeed] = useState<FeedMessage[]>([]);
  const [feedLoading, setFeedLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const openFeed = async (d: Dialog) => {
    setOpenDialog(d);
    setReplyText('');
    setError('');
    setFeedLoading(true);
    try {
      const res = await apiClient.get(`/api/tutor/${d.userId}/messages`);
      if (res.data.success) setFeed(res.data.messages || []);
      else setError(res.data.message || 'Ошибка загрузки диалога');
    } catch {
      setError('Не удалось загрузить диалог');
    } finally { setFeedLoading(false); }
  };

  const sendReply = async () => {
    if (!openDialog || myUserId == null) return;
    if (replyText.trim().length < 10) { setError('Ответ: минимум 10 символов'); return; }
    setSending(true);
    setError('');
    try {
      const res = await apiClient.post(`/api/tutor/${myUserId}/messages/reply`, {
        text: replyText.trim(),
        studentId: openDialog.userId,
      });
      if (res.data.success) {
        setReplyText('');
        await openFeed(openDialog);
        onChanged();
      } else setError(res.data.message || 'Ошибка отправки');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setSending(false); }
  };

  if (dialogs.length === 0) {
    return (
      <div className="glass rounded-xl p-8 border border-white/5 text-center space-y-2">
        <MessageCircle className="w-10 h-10 text-slate-600 mx-auto" />
        <p className="text-sm text-slate-400">
          {mode === 'tutor' ? 'Сообщений от учеников пока нет.' : 'Вы ещё не писали репетиторам.'}
        </p>
        <p className="text-xs text-slate-500">
          {mode === 'tutor'
            ? 'Ученики могут написать Вам из публичного профиля репетитора.'
            : 'Откройте профиль репетитора и нажмите «Связаться с репетитором».'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {dialogs.map((d) => (
        <button
          key={d.userId}
          onClick={() => openFeed(d)}
          className="w-full glass rounded-xl border border-white/5 p-4 text-left hover:border-emerald-500/30 transition space-y-1"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-white flex items-center gap-2">
              {mode === 'tutor' && d.hasUnread && <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />}
              {d.phone}
            </span>
            {mode === 'student' ? (
              <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium shrink-0 ${
                d.hasReply ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' : 'bg-white/5 text-slate-400 border-white/10'
              }`}>
                {d.hasReply ? 'Ответ получен' : 'Отправлено'}
              </span>
            ) : (
              <span className="text-[10px] text-slate-500 shrink-0">{fmtDateTime(d.lastCreatedAt)}</span>
            )}
          </div>
          <div className="text-xs text-slate-500">
            {d.subject ? `Предмет: ${d.subject}` : 'Без предмета'} · сообщений: {d.messagesCount}
            {mode === 'student' && ` · ${fmtDateTime(d.lastCreatedAt)}`}
          </div>
          <div className="text-xs text-slate-400 truncate">{d.lastMessage.slice(0, 50)}{d.lastMessage.length > 50 ? '…' : ''}</div>
        </button>
      ))}

      {/* Лента диалога */}
      {openDialog && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[100] p-4" onClick={() => setOpenDialog(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="p-4 border-b border-white/10 flex items-center justify-between gap-2">
              <button onClick={() => setOpenDialog(null)} className="text-slate-400 hover:text-white text-sm flex items-center gap-1">
                <ArrowLeft className="w-4 h-4" /> Назад к списку
              </button>
              <div className="text-right">
                <div className="text-sm font-bold text-white">{openDialog.phone}</div>
                {openDialog.subject && <div className="text-[10px] text-slate-500">{openDialog.subject}</div>}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[200px]">
              {feedLoading ? (
                <div className="text-center text-slate-400 text-sm py-6">Загрузка...</div>
              ) : (
                feed.map((m) => {
                  const own = mode === 'tutor' ? m.isFromTutor : !m.isFromTutor;
                  return (
                    <div key={m.id} className={`flex ${own ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap ${
                        own ? 'bg-emerald-600/30 border border-emerald-500/30 text-white' : 'bg-white/5 border border-white/10 text-slate-300'
                      }`}>
                        {m.text}
                        <div className={`text-[10px] mt-1 ${own ? 'text-emerald-300/60' : 'text-slate-500'}`}>{fmtDateTime(m.createdAt)}</div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {error && <div className="mx-4 mb-2 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg p-2 text-xs">{error}</div>}

            {mode === 'tutor' ? (
              <div className="p-4 border-t border-white/10 space-y-2">
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value.slice(0, 500))}
                  rows={2}
                  placeholder="Ваш ответ ученику (10–500 символов)"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-emerald-500 transition text-sm resize-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-600">{replyText.length}/500</span>
                  <button
                    onClick={sendReply}
                    disabled={sending || replyText.trim().length < 10}
                    className="px-5 py-2.5 bg-emerald-600 text-white text-sm font-bold rounded-lg disabled:opacity-50 hover:bg-emerald-700 transition flex items-center gap-2"
                  >
                    <Send className="w-4 h-4" /> {sending ? 'Отправка…' : 'Отправить'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-3 border-t border-white/10 text-center text-[11px] text-slate-500">
                Режим просмотра. Ответ репетитора придёт сюда и в push-уведомлении.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
