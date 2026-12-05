import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Crown, Users, TrendingUp, Share2, UserPlus,
  ExternalLink, Sparkles, ArrowRight, RotateCcw,
  Clock, Wallet, CheckCircle2, Zap
} from 'lucide-react';
import Header from '../components/Header';
import BoomerangEffect from '../components/BoomerangEffect';

export default function Rcb() {
  const navigate = useNavigate();
  const token = localStorage.getItem('token');
  const user = token ? JSON.parse(atob(token.split('.')[1])) : null;

  const handleLogout = () => {
    localStorage.removeItem('token');
    window.location.reload();
  };

  const handleBecomeSmart = () => {
    if (!user) {
      localStorage.setItem('redirectAfterLogin', '/rcb');
      navigate('/login');
    } else {
      navigate('/profile');
    }
  };

  const handleGoToRcb = () => {
    window.open('https://rcpay.ru', '_blank');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-gray-100 relative overflow-x-hidden">
      {/* Фоновые неоновые пятна */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-purple-600/10 rounded-full mix-blend-screen filter blur-3xl pointer-events-none" />
      <div className="absolute top-1/3 right-1/4 w-96 h-96 bg-cyan-600/10 rounded-full mix-blend-screen filter blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-1/3 w-96 h-96 bg-purple-600/5 rounded-full mix-blend-screen filter blur-3xl pointer-events-none" />

      <Header user={user} onLogout={handleLogout} />

      <main className="relative z-10">
        {/* ==========================================
            БЛОК 1: HERO
        ========================================== */}
        <section className="relative min-h-[70vh] flex items-center justify-center px-4 py-20">
          <div className="max-w-4xl mx-auto text-center space-y-8">
            <div className="inline-flex items-center gap-2 px-4 py-2 bg-purple-500/10 border border-purple-500/30 rounded-full">
              <Crown className="w-4 h-4 text-purple-400" />
              <span className="text-sm text-purple-300 font-medium">Тариф СМАРТ · 1990 ₽ разово</span>
            </div>

            <h1 className="text-4xl md:text-6xl font-bold font-display tracking-tight bg-gradient-to-r from-purple-400 via-white to-cyan-400 bg-clip-text text-transparent">
              Инвестиция, которая возвращается
            </h1>

            <p className="text-lg md:text-xl text-gray-400 max-w-2xl mx-auto leading-relaxed">
              Один раз оплатил — получаешь постоянно. Доступ ко всем модулям экосистемы и бонусы за каждого приглашённого друга.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
              <button
                onClick={handleBecomeSmart}
                className="w-full sm:w-auto px-8 py-4 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-xl font-bold text-lg hover:shadow-lg hover:shadow-purple-500/25 transition-all transform hover:scale-105"
              >
                {user ? 'Активировать СМАРТ' : 'Стать СМАРТ'}
              </button>
              <button
                onClick={handleGoToRcb}
                className="w-full sm:w-auto px-8 py-4 bg-white/5 border border-white/10 text-gray-300 rounded-xl font-medium text-lg hover:bg-white/10 hover:border-white/20 transition-all flex items-center justify-center gap-2"
              >
                Узнать больше о РЦБ
                <ExternalLink className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* ==========================================
            БЛОК 2: Что такое Бумеранг
        ========================================== */}
        <section className="py-20 px-4 bg-slate-900/30 border-y border-white/5">
          <div className="max-w-4xl mx-auto text-center space-y-6">
            <h2 className="text-3xl md:text-4xl font-bold font-display text-white">
              Что такое Бумеранг
            </h2>
            <p className="text-lg text-gray-300 leading-relaxed max-w-3xl mx-auto">
              Бумеранг — это экосистема взаимопомощи, где каждый модуль решает конкретную жизненную задачу.
              Мы создали платформу, где люди кооперируются, экономят и поддерживают друг друга.
            </p>
            <p className="text-xl text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-cyan-400 font-display font-bold">
              Здесь добро возвращается — как бумеранг.
            </p>
          </div>
        </section>

        {/* ==========================================
            БЛОК 3: Сила сообщества
        ========================================== */}
        <section className="py-20 px-4">
          <div className="max-w-4xl mx-auto">
            <div className="glass p-8 md:p-12 border border-white/10 rounded-3xl relative overflow-hidden">
              {/* Декоративное пятно */}
              <div className="absolute -top-20 -right-20 w-64 h-64 bg-purple-600/10 rounded-full filter blur-3xl pointer-events-none" />
              <div className="absolute -bottom-20 -left-20 w-64 h-64 bg-cyan-600/10 rounded-full filter blur-3xl pointer-events-none" />

              <div className="relative z-10 space-y-6">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-12 h-12 bg-gradient-to-br from-purple-500 to-cyan-500 rounded-xl flex items-center justify-center">
                    <Users className="w-6 h-6 text-white" />
                  </div>
                  <h2 className="text-3xl md:text-4xl font-bold font-display text-white">
                    Сила сообщества
                  </h2>
                </div>

                <p className="text-lg text-gray-300 leading-relaxed">
                  Каждый СМАРТ — это не просто пользователь с расширенными возможностями.
                  Это <strong className="text-white">соавтор экосистемы</strong>.
                </p>

                <p className="text-lg text-gray-300 leading-relaxed">
                  Чем больше нас — тем сильнее Бумеранг. Больше модулей, больше партнёров,
                  больше возможностей для каждого. Мы растём вместе, и каждый новый СМАРТ
                  усиливает платформу для всех.
                </p>

                <div className="pt-4 border-t border-white/10">
                  <p className="text-xl text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-cyan-400 font-display font-bold italic">
                    Это не тариф. Это вклад в общее дело, которое возвращается к вам сторицей.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ==========================================
            БЛОК 4: Математика выгоды
        ========================================== */}
        <section className="py-20 px-4 bg-slate-900/30 border-y border-white/5">
          <div className="max-w-4xl mx-auto space-y-10">
            <div className="text-center space-y-4">
              <h2 className="text-3xl md:text-4xl font-bold font-display text-white">
                Один раз оплатил — получаешь постоянно
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Левая колонка — текст */}
              <div className="space-y-5">
                <div className="glass p-6 border border-white/10 rounded-2xl">
                  <div className="flex items-start gap-3">
                    <Wallet className="w-6 h-6 text-purple-400 flex-shrink-0 mt-1" />
                    <div>
                      <h3 className="text-white font-bold mb-2">Не подписка, а инвестиция</h3>
                      <p className="text-gray-400 text-sm leading-relaxed">
                        Тариф СМАРТ — это не подписка. Вы платите <strong className="text-white">1990 ₽ один раз</strong> и
                        получаете доступ ко всем модулям навсегда.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="glass p-6 border border-white/10 rounded-2xl">
                  <div className="flex items-start gap-3">
                    <TrendingUp className="w-6 h-6 text-cyan-400 flex-shrink-0 mt-1" />
                    <div>
                      <h3 className="text-white font-bold mb-2">Главная выгода — реферальная система</h3>
                      <p className="text-gray-400 text-sm leading-relaxed">
                        Каждый друг, который активирует СМАРТ по вашей ссылке, приносит вам
                        <strong className="text-white"> 500 ₽</strong>. Без лимитов, без ежемесячных взносов,
                        без скрытых условий.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="glass p-6 border border-white/10 rounded-2xl">
                  <div className="flex items-start gap-3">
                    <Clock className="w-6 h-6 text-green-400 flex-shrink-0 mt-1" />
                    <div>
                      <h3 className="text-white font-bold mb-2">Пассивный бонус</h3>
                      <p className="text-gray-400 text-sm leading-relaxed">
                        Это не доход «здесь и сейчас». Это пассивный бонус, который растёт
                        вместе с вашей сетью.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Правая колонка — цифры */}
              <div className="glass p-6 border border-purple-500/30 rounded-2xl bg-gradient-to-br from-purple-500/5 to-cyan-500/5">
                <h3 className="text-xl font-bold text-white mb-6 font-display">Точка окупаемости</h3>

                <div className="space-y-4">
                  {[
                    { friends: 4, profit: 0, label: 'Тариф окупился', highlight: true },
                    { friends: 10, profit: 3010, label: '+3 010 ₽ чистыми', highlight: false },
                    { friends: 20, profit: 8010, label: '+8 010 ₽ чистыми', highlight: false },
                    { friends: 50, profit: 23010, label: '+23 010 ₽ чистыми', highlight: false }
                  ].map((item, idx) => (
                    <div
                      key={idx}
                      className={`flex items-center justify-between p-4 rounded-xl border transition ${
                        item.highlight
                          ? 'bg-purple-500/10 border-purple-500/30'
                          : 'bg-white/5 border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold ${
                          item.highlight
                            ? 'bg-gradient-to-br from-purple-500 to-cyan-500 text-white'
                            : 'bg-white/10 text-slate-300'
                        }`}>
                          {item.friends}
                        </div>
                        <div>
                          <p className="text-sm text-slate-400">друг{item.friends === 1 ? '' : item.friends < 5 ? 'а' : ''}</p>
                          <p className={`font-bold ${item.highlight ? 'text-white' : 'text-slate-300'}`}>
                            {item.label}
                          </p>
                        </div>
                      </div>
                      {item.highlight && (
                        <CheckCircle2 className="w-6 h-6 text-green-400" />
                      )}
                    </div>
                  ))}
                </div>

                <p className="text-xs text-slate-500 mt-4 text-center">
                  Расчёт: 1990 ₽ вход + 500 ₽ × N друзей − 1990 ₽ = чистая прибыль
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ==========================================
            БЛОК 5: Эффект бумеранга
        ========================================== */}
        <section className="py-20 px-4">
          <div className="max-w-6xl mx-auto">
            <div className="text-center mb-12 space-y-4">
              <h2 className="text-3xl md:text-4xl font-bold font-display text-white">
                Эффект бумеранга в действии
              </h2>
              <p className="text-gray-400 max-w-2xl mx-auto">
                Посмотри, как одно действие запускает цепочку взаимопомощи внутри экосистемы
              </p>
            </div>
            <BoomerangEffect />
          </div>
        </section>

        {/* ==========================================
            БЛОК 6: Как это работает (4 шага)
        ========================================== */}
        <section className="py-20 px-4 bg-slate-900/30 border-y border-white/5">
          <div className="max-w-5xl mx-auto">
            <div className="text-center mb-16 space-y-4">
              <h2 className="text-3xl md:text-4xl font-bold font-display text-white">
                4 шага к максимальной выгоде
              </h2>
              <p className="text-gray-400">
                От регистрации до пассивного дохода — всё прозрачно
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-6 relative">
              {/* Соединительная линия для десктопа */}
              <div className="hidden md:block absolute top-16 left-[12%] right-[12%] h-0.5 bg-gradient-to-r from-purple-500/30 via-cyan-500/30 to-purple-500/30" />

              {[
                {
                  step: '01',
                  icon: UserPlus,
                  title: 'Регистрация',
                  desc: 'Создаёте аккаунт за 1 минуту',
                  color: 'from-purple-500 to-purple-600'
                },
                {
                  step: '02',
                  icon: Crown,
                  title: 'Активация СМАРТ',
                  desc: 'Оплачиваете тариф 1990 ₽',
                  color: 'from-cyan-500 to-cyan-600'
                },
                {
                  step: '03',
                  icon: Share2,
                  title: 'Приглашение',
                  desc: 'Делитесь ссылкой с друзьями',
                  color: 'from-pink-500 to-pink-600'
                },
                {
                  step: '04',
                  icon: TrendingUp,
                  title: 'Масштабирование',
                  desc: 'Получаете бонусы за каждого платного реферала',
                  color: 'from-green-500 to-green-600'
                }
              ].map((item, idx) => {
                const Icon = item.icon;
                return (
                  <div key={idx} className="relative z-10 flex flex-col items-center text-center">
                    <div className={`w-32 h-32 bg-gradient-to-br ${item.color} rounded-2xl flex items-center justify-center mb-6 shadow-lg relative`}>
                      <Icon className="w-12 h-12 text-white" />
                      <div className="absolute -top-3 -right-3 w-8 h-8 bg-slate-950 border-2 border-white/20 rounded-full flex items-center justify-center">
                        <span className="text-xs font-bold text-white">{item.step}</span>
                      </div>
                    </div>
                    <h3 className="text-lg font-bold text-white mb-2 font-display">
                      {item.title}
                    </h3>
                    <p className="text-gray-400 text-sm">
                      {item.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ==========================================
            БЛОК 7: Финальный CTA
        ========================================== */}
        <section className="py-24 px-4 relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-t from-purple-900/10 to-transparent pointer-events-none" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-purple-600/5 rounded-full filter blur-3xl pointer-events-none" />

          <div className="max-w-3xl mx-auto text-center relative z-10 space-y-8">
            <div className="inline-flex items-center gap-2 px-4 py-2 bg-cyan-500/10 border border-cyan-500/30 rounded-full">
              <Zap className="w-4 h-4 text-cyan-400" />
              <span className="text-sm text-cyan-300 font-medium">Начните сегодня</span>
            </div>

            <h2 className="text-3xl md:text-5xl font-bold font-display text-white">
              Готовы стать частью клуба?
            </h2>

            <p className="text-gray-400 text-lg max-w-xl mx-auto">
              {user
                ? 'Активируйте тариф СМАРТ и получите доступ ко всем модулям экосистемы.'
                : 'Присоединяйтесь к закрытому клубу, где каждое действие возвращается бумерангом.'}
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
              <button
                onClick={handleBecomeSmart}
                className="w-full sm:w-auto px-10 py-4 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-xl font-bold text-lg hover:shadow-xl hover:shadow-purple-500/30 transition-all transform hover:scale-105 flex items-center justify-center gap-2"
              >
                <Crown className="w-5 h-5" />
                {user ? 'Активировать СМАРТ' : 'Стать СМАРТ'}
              </button>
              <button
                onClick={handleGoToRcb}
                className="w-full sm:w-auto px-8 py-4 bg-white/5 border border-white/10 text-gray-300 rounded-xl font-medium text-lg hover:bg-white/10 hover:border-white/20 transition-all flex items-center justify-center gap-2"
              >
                Узнать больше о РЦБ
                <ExternalLink className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500 pt-4">
              Оплата проходит через защищённую систему РЦБ. После подтверждения администратором статус активируется автоматически.
            </p>
          </div>
        </section>

        {/* Footer */}
        <footer className="text-center text-sm text-slate-500 pb-8 border-t border-white/5 pt-8">
          <p>© 2026 Бумеранг · Один аккаунт — все сервисы</p>
        </footer>
      </main>
    </div>
  );
}