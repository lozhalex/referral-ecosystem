import { useNavigate } from 'react-router-dom';
import { Key, Plus, Search, User, Home, Users } from 'lucide-react';

export default function RentalsDashboard() {
  const navigate = useNavigate();

  return (
    <div className="space-y-5">
      <div className="glass rounded-xl p-6 border border-white/5 text-center">
        <div className="w-16 h-16 bg-teal-500/10 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-teal-500/30">
          <Key className="w-8 h-8 text-teal-400" />
        </div>
        <h2 className="text-2xl font-bold text-white font-display mb-2">Аренда жилья и коливинг</h2>
        <p className="text-slate-400 text-sm leading-relaxed">
          Долгосрочная аренда от физлиц и социальный формат коливинга — поиск соседей для совместного проживания.
          Договор аренды формируется в PDF, а учёт счётчиков переносится из «Домового» по новому адресу.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="glass rounded-xl p-4 border border-white/5 text-center">
          <Home className="w-6 h-6 text-teal-400 mx-auto mb-2" />
          <div className="text-sm font-bold text-white">Квартиры</div>
          <div className="text-xs text-slate-500 mt-1">Целиком, от собственника</div>
        </div>
        <div className="glass rounded-xl p-4 border border-white/5 text-center">
          <User className="w-6 h-6 text-teal-400 mx-auto mb-2" />
          <div className="text-sm font-bold text-white">Комнаты</div>
          <div className="text-xs text-slate-500 mt-1">В квартире с соседями</div>
        </div>
        <div className="glass rounded-xl p-4 border border-teal-500/30 text-center bg-gradient-to-br from-teal-500/10 to-purple-500/10">
          <Users className="w-6 h-6 text-teal-300 mx-auto mb-2" />
          <div className="text-sm font-bold text-white">Коливинг</div>
          <div className="text-xs text-slate-400 mt-1">Только СМАРТ</div>
        </div>
      </div>

      <div className="glass rounded-xl p-5 border border-white/5">
        <h3 className="text-sm font-bold text-white mb-3">Правила размещения</h3>
        <ul className="text-sm text-slate-400 space-y-2 list-disc list-inside">
          <li>Просмотр объявлений доступен всем тарифам.</li>
          <li>Размещение и контакты — в тарифе ФРИ или СМАРТ.</li>
          <li>Коливинг создаётся только в тарифе СМАРТ, с обязательными правилами дома.</li>
          <li>ФРИ — 1 активное объявление, СМАРТ — без лимита и приоритет в выдаче.</li>
          <li>До 10 фото на объявление, первое — обложка.</li>
          <li>Модерация пост-фактум: жалобы через техподдержку и отзывы сторон сделки.</li>
        </ul>
      </div>

      <button
        onClick={() => navigate('/rentals/create')}
        className="w-full py-4 bg-gradient-to-r from-teal-600 to-cyan-600 text-white font-bold rounded-xl hover:shadow-lg transition flex items-center justify-center gap-2"
      >
        <Plus className="w-5 h-5" /> Разместить объявление
      </button>
      <button
        onClick={() => navigate('/rentals/list')}
        className="w-full py-3 bg-white/5 border border-white/10 text-slate-300 rounded-xl font-medium hover:bg-white/10 transition flex items-center justify-center gap-2"
      >
        <Search className="w-4 h-4" /> Смотреть объявления
      </button>
    </div>
  );
}