import { useNavigate } from 'react-router-dom';
import { UserPlus, Crown, Share2, TrendingUp, ArrowRight, ArrowDown } from 'lucide-react';

export default function Rcb() {
  const navigate = useNavigate();
  const token = localStorage.getItem('token');

  const handleBecomeSmart = () => {
    if (!token) {
      localStorage.setItem('redirectAfterLogin', '/rcb');
      navigate('/login');
    } else {
      navigate('/smart-benefits');
    }
  };

  const steps = [
    { icon: UserPlus, title: 'Регистрация', desc: 'Создаёте аккаунт за 1 минуту' },
    { icon: Crown, title: 'Активация СМАРТ', desc: 'Оплачиваете тариф 1990₽' },
    { icon: Share2, title: 'Приглашение', desc: 'Делитесь ссылкой с друзьями' },
    { icon: TrendingUp, title: 'Масштабирование', desc: 'Получаете бонусы за каждого платного реферала' },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-gray-100">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
        <h1 className="text-3xl sm:text-4xl font-bold text-white mb-8 font-display text-center">
          Инвестиция, которая возвращается
        </h1>

        {/* Блок 1: Что такое Бумеранг */}
        <section className="bg-slate-900/80 border border-white/10 rounded-2xl p-6 sm:p-8 mb-6">
          <h2 className="text-xl font-bold text-white mb-3 font-display">Что такое Бумеранг</h2>
          <p className="text-slate-300 leading-relaxed">
            Бумеранг — это экосистема взаимопомощи, где каждый модуль решает конкретную жизненную задачу.
            Мы создали платформу, где люди кооперируются, экономят и поддерживают друг друга.
            Здесь добро возвращается — как бумеранг.
          </p>
        </section>

        {/* Блок 2: Сила сообщества */}
        <section className="bg-slate-900/80 border border-purple-500/20 rounded-2xl p-6 sm:p-8 mb-6">
          <h2 className="text-xl font-bold text-white mb-3 font-display">Сила сообщества</h2>
          <p className="text-slate-300 leading-relaxed">
            Каждый СМАРТ — это не просто пользователь с расширенными возможностями. Это соавтор экосистемы.
            Чем больше нас — тем сильнее Бумеранг. Больше модулей, больше партнёров, больше возможностей для каждого.
            Мы растём вместе, и каждый новый СМАРТ усиливает платформу для всех.
            Это не тариф. Это вклад в общее дело, которое возвращается к вам сторицей.
          </p>
        </section>

        {/* Блок 3: Математика выгоды */}
        {/* TODO: математика выгоды */}

        {/* Блок 4: Как это работает */}
        <section className="bg-slate-900/80 border border-white/10 rounded-2xl p-6 sm:p-8 mb-6">
          <h2 className="text-xl font-bold text-white mb-6 font-display text-center">Как это работает</h2>
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2">
            {steps.map((s, idx) => (
              <div key={s.title} className="flex flex-col md:flex-row items-center gap-2 flex-1">
                <div className="flex flex-col items-center text-center flex-1">
                  <div className="w-14 h-14 bg-cyan-500/10 border border-cyan-500/30 rounded-full flex items-center justify-center mb-3">
                    <s.icon className="w-6 h-6 text-cyan-400" />
                  </div>
                  <div className="font-semibold text-white text-sm">{s.title}</div>
                  <div className="text-xs text-slate-400 mt-1">{s.desc}</div>
                </div>
                {idx < steps.length - 1 && (
                  <>
                    <ArrowRight className="hidden md:block w-5 h-5 text-purple-400 flex-shrink-0" />
                    <ArrowDown className="md:hidden w-5 h-5 text-purple-400 flex-shrink-0" />
                  </>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Блок 5: CTA */}
        <section className="text-center space-y-3">
          <button onClick={handleBecomeSmart} className="w-full sm:w-auto px-10 py-3 btn-neon font-bold text-lg">
            Стать СМАРТ
          </button>
          <div>
            <a
              href="https://rcpay.ru"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block w-full sm:w-auto px-10 py-3 bg-white/5 border border-white/10 text-slate-300 rounded-xl font-medium hover:bg-white/10 transition"
            >
              Узнать больше о РЦБ
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}