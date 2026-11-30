import { useNavigate } from 'react-router-dom';
import { Gift, Gem, Users, ArrowLeft } from 'lucide-react';

export default function SmartBenefits() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-slate-950 text-gray-100">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-gray-400 hover:text-white mb-8 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Назад
        </button>

        <div className="text-center mb-12">
          <div className="w-20 h-20 mx-auto mb-4 bg-neon-purple/20 rounded-full flex items-center justify-center border border-neon-purple/30">
            <Gem className="w-10 h-10 text-purple-400" />
          </div>
          <h1 className="text-4xl font-bold text-white mb-3 font-display">Тариф СМАРТ</h1>
          <p className="text-xl text-gray-400">1990 ₽ разово — доступ ко всем платным функциям</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-12">
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6">
            <Users className="w-8 h-8 text-cyan-400 mb-3" />
            <h3 className="text-lg font-bold text-white mb-2">Реферальная система</h3>
            <p className="text-gray-400 text-sm">Получайте бонус 500 ₽ за каждого реферала, оплатившего тариф СМАРТ</p>
          </div>
          <div className="bg-slate-900 border border-white/10 rounded-2xl p-6">
            <Gift className="w-8 h-8 text-pink-400 mb-3" />
            <h3 className="text-lg font-bold text-white mb-2">Партнёрские скидки</h3>
            <p className="text-gray-400 text-sm">Скидки у партнёров за активных рефералов (уровень 2+)</p>
          </div>
        </div>

        <div className="text-center">
          <button
            onClick={() => navigate('/register')}
            className="px-10 py-4 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-xl font-bold text-lg hover:shadow-xl hover:shadow-purple-500/30 transition-all transform hover:scale-105"
          >
            Оформить СМАРТ
          </button>
        </div>
      </div>
    </div>
  );
}