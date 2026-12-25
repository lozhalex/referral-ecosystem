import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useToast } from '../../hooks/useToast';
import { CalendarPlus } from 'lucide-react';

const inputCls = 'w-full bg-dark-900 border border-white/20 focus:border-neon-cyan rounded-xl px-4 py-3 text-white outline-none transition text-sm';
const labelCls = 'text-sm text-slate-400 block mb-1';

export default function ClubEventCreate({ clubId }: { clubId: number }) {
  const navigate = useNavigate();
  const { success, error: showError } = useToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('19:00');
  const [location, setLocation] = useState('');
  const [ticketPrice, setTicketPrice] = useState('0');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (title.trim().length < 3) { showError('Название: минимум 3 символа'); return; }
    if (!date) { showError('Укажите дату события'); return; }
    const eventDate = new Date(`${date}T${time || '00:00'}`);
    if (eventDate.getTime() <= Date.now()) { showError('Дата события должна быть в будущем'); return; }
    const price = Number(ticketPrice);
    if (!Number.isInteger(price) || price < 0) { showError('Цена билета: целое число ≥ 0'); return; }
    setBusy(true);
    try {
      const res = await apiClient.post(`/api/clubs/${clubId}/events`, {
        title: title.trim(),
        description: description.trim() || null,
        date: eventDate.toISOString(),
        location: location.trim() || null,
        ticketPrice: price,
      });
      if (res.data.success) {
        success('Событие создано, участники уведомлены');
        navigate(`/tickets/clubs/${clubId}`);
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      showError(e.response?.data?.message || 'Ошибка создания события');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate(`/tickets/clubs/${clubId}`)} className="text-slate-400 hover:text-white text-sm">← Назад</button>
        <h2 className="text-lg font-bold text-white font-display flex items-center gap-2">
          <CalendarPlus className="w-5 h-5 text-neon-cyan" /> Событие клуба
        </h2>
      </div>

      <div className="glass rounded-xl p-5 border border-white/5 space-y-4">
        <div>
          <label className={labelCls}>Название *</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Например: Встреча клуба настольных игр" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Описание</label>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} placeholder="Что будет на событии..." className={`${inputCls} resize-none`} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Дата *</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Время</label>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div>
          <label className={labelCls}>Место</label>
          <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Антикафе «Кубик», ул. Ленина, 5" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Цена билета, ₽ (0 = бесплатно)</label>
          <input type="number" min="0" step="50" value={ticketPrice} onChange={(e) => setTicketPrice(e.target.value)} className={inputCls} />
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Событие будет видно только участникам клуба. Участники получат push-уведомление.
      </p>

      <button
        onClick={submit}
        disabled={busy}
        className="w-full py-4 bg-gradient-to-r from-purple-600 to-cyan-600 text-white font-bold rounded-xl hover:shadow-lg transition disabled:opacity-50"
      >
        {busy ? 'Создание...' : 'Создать событие'}
      </button>
    </div>
  );
}