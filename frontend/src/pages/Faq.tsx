import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronDown, ChevronRight, Car, Building, Ticket,
  Users, CreditCard, HelpCircle, ArrowLeft, Smartphone
} from 'lucide-react';

interface FaqSection {
  id: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  items: { question: string; answer: string }[];
}

const FAQ_SECTIONS: FaqSection[] = [
  {
    id: 'general',
    title: 'Общее',
    icon: HelpCircle,
    items: [
      {
        question: 'Что такое Бумеранг?',
        answer: 'Бумеранг — это экосистема модулей-проектов, где каждое действие приносит пользу вам и тем, кого вы пригласили. Один аккаунт даёт доступ ко всем сервисам.'
      },
      {
        question: 'Как работает реферальная система?',
        answer: 'После регистрации вы получаете личную ссылку. Каждый приглашённый друг приносит вам пользу: где-то растущую скидку, где-то бонус с его покупок.'
      },
      {
        question: 'Что даёт тариф СМАРТ?',
        answer: 'Тариф СМАРТ (1990 ₽ разово) — это партнёрский статус. Он открывает доступ ко всем модулям, личную реферальную ссылку и бонусы за приглашённых.'
      },
      {
        question: 'Чем СМАРТ отличается от абонплаты?',
        answer: 'СМАРТ — разовая оплата за партнёрский статус и заработок на рефералах. Абонплата (100 ₽/мес) — профессиональные инструменты: PDF-отчёты, неограниченное хранение фото, расширенная аналитика.'
      }
    ]
  },
  {
    id: 'tariffs',
    title: 'Тарифы',
    icon: CreditCard,
    items: [
      {
        question: 'Как оплатить тариф СМАРТ?',
        answer: 'Оплата проходит через систему РЦБ. В профиле нажмите "Я зарегистрирован в РЦБ", затем "Я оплатил тариф СМАРТ, проверить". После проверки администратором статус активируется автоматически.'
      },
      {
        question: 'Что такое РЦБ?',
        answer: 'РЦБ (Русский Цифровой Бизнес) — внешняя партнёрская система, через которую в Бумеранге проходят оплаты и реферальные начисления. Регистрация в РЦБ бесплатна и обязательна перед активацией СМАРТ.'
      },
      {
        question: 'Можно ли вернуть оплату СМАРТ?',
        answer: 'Тариф СМАРТ — разовая оплата без возврата. Убедитесь, что вы понимаете возможности системы перед оплатой.'
      },
      {
        question: 'Что даёт абонплата?',
        answer: 'PDF-отчёты (для УК, страховой, продажи авто), неограниченное хранение фото, расширенная аналитика с графиками, экспорт данных, резервное копирование, приоритетная поддержка.'
      }
    ]
  },
  {
    id: 'domovoy',
    title: 'Домовой',
    icon: Building,
    items: [
      {
        question: 'Как добавить квартиру и счётчик?',
        answer: 'В модуле Домовой нажмите "Добавить квартиру и счётчик". Укажите адрес, день подачи показаний и данные счётчика (тип, номер, начальные показания).'
      },
      {
        question: 'Когда нужно подавать показания?',
        answer: 'Показания подаются ежемесячно до дня, указанного при добавлении квартиры (по умолчанию — 20-е число). За 3 дня до срока вы получите напоминание.'
      },
      {
        question: 'Что будет, если не подать показания?',
        answer: 'Управляющая компания начислит оплату по нормативу (обычно выше фактического расхода). Домовой напоминает заранее, чтобы этого избежать.'
      },
      {
        question: 'Как передать показания в УК?',
        answer: 'На вкладке "История" нажмите "Скопировать для УК" — показания скопируются в буфер обмена в нужном формате. В тарифе СМАРТ доступна выгрузка PDF.'
      },
      {
        question: 'Как работает контроль поверки?',
        answer: 'Домовой отслеживает сроки поверки счётчиков и напоминает за 30 дней. В тарифе СМАРТ можно настроить автоматическую заявку на поверку через партнёра.'
      }
    ]
  },
  {
    id: 'auto',
    title: 'Помощник автомобилиста',
    icon: Car,
    items: [
      {
        question: 'Как добавить автомобиль?',
        answer: 'В модуле Помощник автомобилиста нажмите "Добавить автомобиль" и укажите марку, модель, год, госномер и текущий пробег.'
      },
      {
        question: 'Зачем вводить пробег каждый месяц?',
        answer: 'По пробегу приложение рассчитывает средний темп эксплуатации и точно прогнозирует, когда потребуется следующее ТО (замена масла, фильтров и т.д.).'
      },
      {
        question: 'Как работает умный прогноз ТО?',
        answer: 'Приложение анализирует историю обслуживания и текущий пробег, чтобы предсказать, когда потребуется ТО. Красная карточка — в этом месяце, жёлтая — в следующем.'
      },
      {
        question: 'Что такое QR-код для мастера?',
        answer: 'В тарифе СМАРТ вы можете показать QR-код на СТО — мастер внесёт данные об обслуживании прямо в ваш журнал без ручного ввода.'
      },
      {
        question: 'Как работают напоминания об ОСАГО?',
        answer: 'Добавьте дату начала действия полиса ОСАГО. Приложение напомнит за месяц до истечения срока. Напоминания можно отключить в настройках.'
      }
    ]
  },
  {
    id: 'tickets',
    title: 'Билеты',
    icon: Ticket,
    items: [
      {
        question: 'Как купить билет?',
        answer: 'Перейдите в раздел "Афиша", выберите мероприятие и нажмите "Купить билет". Оплата проходит через единый кошелёк экосистемы.'
      },
      {
        question: 'Нужно ли печатать билет?',
        answer: 'Нет. На входе покажите QR-код из приложения. Контролёр сканирует его и проверяет привязку к вашему профилю.'
      },
      {
        question: 'Как работает кэшбек?',
        answer: 'За каждое посещение мероприятия вы получаете кэшбек на единый кошелёк экосистемы. В тарифе СМАРТ кэшбек повышенный.'
      },
      {
        question: 'Что такое закрытые мероприятия?',
        answer: 'Это события, доступные только участникам экосистемы. Их нет в открытой продаже. В тарифе СМАРТ — ранний доступ на 24 часа.'
      },
      {
        question: 'Как получить бесплатный билет?',
        answer: 'В тарифе СМАРТ — за каждых 5 друзей, оформивших СМАРТ по вашей ссылке, вы получаете пригласительный билет на мероприятие на выбор.'
      }
    ]
  },
  {
    id: 'referral',
    title: 'Реферальная система',
    icon: Users,
    items: [
      {
        question: 'Как пригласить друга?',
        answer: 'В профиле или хедере нажмите "Пригласить друга" — откроется модальное окно с вашей ссылкой. Скопируйте её и отправьте другу.'
      },
      {
        question: 'Какой бонус я получу?',
        answer: 'В тарифе СМАРТ — 500 ₽ бонус за каждого друга, оформившего СМАРТ. Также растущие скидки в модулях и бонусы с покупок друзей.'
      },
      {
        question: 'Сколько уровней рефералов?',
        answer: 'Система многоуровневая. Вы получаете бонусы не только от прямых рефералов, но и от их приглашённых (уровень 2+).'
      },
      {
        question: 'Где посмотреть своё дерево рефералов?',
        answer: 'В профиле в разделе "Путь партнера" видны ваши рефералы. Полное дерево доступно в админ-панели.'
      }
    ]
  },
  {
    id: 'tech',
    title: 'Технические вопросы',
    icon: Smartphone,
    items: [
      {
        question: 'Как сменить пароль?',
        answer: 'В профиле нажмите "Сменить пароль". Если забыли пароль — обратитесь к администратору через поддержку.'
      },
      {
        question: 'Не работают push-уведомления',
        answer: 'Проверьте: 1) Разрешение на уведомления в браузере (значок замка в адресной строке). 2) Режим "Не беспокоить" в Windows выключен. 3) Service Worker активен (F12 → Application → Service Workers).'
      },
      {
        question: 'Не работает камера (сканер QR)',
        answer: 'Камера требует HTTPS. Сейчас сайт работает по HTTP (IP-адрес). После привязки домена и настройки HTTPS камера заработает автоматически.'
      },
      {
        question: 'Как очистить кэш приложения?',
        answer: 'Откройте сайт в режиме инкогнито (Ctrl+Shift+N). Если проблема исчезла — очистите кэш браузера: F12 → Application → Clear storage → Clear site data.'
      },
      {
        question: 'Приложение не загружается',
        answer: 'Попробуйте: 1) Обновить страницу (F5). 2) Открыть в режиме инкогнито. 3) Очистить кэш браузера. 4) Проверить подключение к интернету.'
      }
    ]
  }
];

export default function Faq() {
  const navigate = useNavigate();
  const [openSection, setOpenSection] = useState<string | null>('general');
  const [openItem, setOpenItem] = useState<number | null>(null);

  return (
    <div className="min-h-screen bg-slate-950 text-gray-100">
      {/* Фоновые пятна */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-purple-600/10 rounded-full mix-blend-screen filter blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-cyan-600/10 rounded-full mix-blend-screen filter blur-3xl pointer-events-none" />

      <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Хедер */}
        <div className="flex items-center gap-4 mb-8">
          <button
            onClick={() => navigate(-1)}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white hover:bg-white/10 transition"
            title="Назад"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-3xl font-bold text-white font-display flex items-center gap-3">
              <HelpCircle className="w-8 h-8 text-cyan-400" />
              Частые вопросы
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Всё, что нужно знать о Бумеранге
            </p>
          </div>
        </div>

        {/* Навигация по разделам */}
        <div className="flex flex-wrap gap-2 mb-8">
          {FAQ_SECTIONS.map(section => {
            const Icon = section.icon;
            return (
              <button
                key={section.id}
                onClick={() => setOpenSection(openSection === section.id ? null : section.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition border ${
                  openSection === section.id
                    ? 'bg-neon-purple/20 text-neon-cyan border-neon-purple/30'
                    : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4" />
                {section.title}
              </button>
            );
          })}
        </div>

        {/* Контент разделов */}
        <div className="space-y-4">
          {FAQ_SECTIONS.map(section => {
            if (openSection && openSection !== section.id) return null;
            const Icon = section.icon;
            return (
              <div
                key={section.id}
                className="bg-slate-900/60 backdrop-blur-md border border-white/10 rounded-2xl overflow-hidden"
              >
                <div className="p-5 border-b border-white/10 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-neon-purple/20 flex items-center justify-center">
                    <Icon className="w-5 h-5 text-neon-cyan" />
                  </div>
                  <h2 className="text-xl font-bold text-white font-display">{section.title}</h2>
                </div>
                <div className="divide-y divide-white/5">
                  {section.items.map((item, idx) => (
                    <div key={idx}>
                      <button
                        onClick={() => setOpenItem(openItem === idx ? null : idx)}
                        className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-white/5 transition text-left"
                      >
                        <span className="font-medium text-gray-200">{item.question}</span>
                        {openItem === idx ? (
                          <ChevronDown className="w-5 h-5 text-cyan-400 flex-shrink-0" />
                        ) : (
                          <ChevronRight className="w-5 h-5 text-slate-500 flex-shrink-0" />
                        )}
                      </button>
                      {openItem === idx && (
                        <div className="px-5 pb-4 text-sm text-slate-300 leading-relaxed">
                          {item.answer}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Футер */}
        <div className="mt-10 text-center">
          <p className="text-sm text-slate-500 mb-3">Не нашли ответ на свой вопрос?</p>
          <button
            onClick={() => navigate('/profile')}
            className="px-6 py-3 bg-white/5 text-slate-300 rounded-xl font-medium hover:bg-white/10 transition border border-white/10 text-sm"
          >
            Написать в поддержку через профиль
          </button>
        </div>
      </div>
    </div>
  );
}