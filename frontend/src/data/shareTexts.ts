export interface ShareText {
  id: string;
  text: string;
  tone: 'rational' | 'emotional' | 'short';
}

export interface ModuleShareTexts {
  moduleId: string;
  moduleName: string;
  texts: ShareText[];
}

export const SHARE_TEXTS: Record<string, ModuleShareTexts> = {
  home: {
    moduleId: 'home',
    moduleName: 'Бумеранг',
    texts: [
      {
        id: 'home-rational',
        tone: 'rational',
        text: 'Пользуюсь экосистемой «Бумеранг» — кэшбек за ЖКХ, авто и мероприятия. Реферальная система возвращает часть денег. Попробуй, регистрация бесплатная: {link}'
      },
      {
        id: 'home-emotional',
        tone: 'emotional',
        text: 'Нашёл крутую штуку — Бумеранг 🎯 Всё в одном: ЖКХ, авто, билеты на события, и кэшбек возвращается. Реально удобно, рекомендую: {link}'
      },
      {
        id: 'home-short',
        tone: 'short',
        text: 'Бумеранг — экосистема с кэшбеком. Заходи: {link}'
      }
    ]
  },
  profile: {
    moduleId: 'profile',
    moduleName: 'Бумеранг',
    texts: [
      {
        id: 'profile-rational',
        tone: 'rational',
        text: 'Пользуюсь экосистемой «Бумеранг» — кэшбек за ЖКХ, авто и мероприятия. Реферальная система возвращает часть денег. Попробуй, регистрация бесплатная: {link}'
      },
      {
        id: 'profile-emotional',
        tone: 'emotional',
        text: 'Нашёл крутую штуку — Бумеранг 🎯 Всё в одном: ЖКХ, авто, билеты на события, и кэшбек возвращается. Реально удобно, рекомендую: {link}'
      },
      {
        id: 'profile-short',
        tone: 'short',
        text: 'Бумеранг — экосистема с кэшбеком. Заходи: {link}'
      }
    ]
  },
  auto: {
    moduleId: 'auto',
    moduleName: 'Помощник автомобилиста',
    texts: [
      {
        id: 'auto-rational',
        tone: 'rational',
        text: 'Пользуюсь приложением «Помощник автомобилиста» — само считает средний пробег, прогнозирует, когда менять масло и когда заканчивается ОСАГО. Больше не забываю про ТО. Попробуй, регистрация бесплатная: {link}'
      },
      {
        id: 'auto-emotional',
        tone: 'emotional',
        text: 'Нашёл крутое приложение для водителей 🚗 Напоминает про ТО, считает расходы, даже полис ОСАГО не даст пропустить. Реально удобно, рекомендую: {link}'
      },
      {
        id: 'auto-short',
        tone: 'short',
        text: 'Перестал забывать про ТО — приложение само напоминает 🛠 Попробуй: {link}'
      }
    ]
  },
  domovoy: {
    moduleId: 'domovoy',
    moduleName: 'Домовой',
    texts: [
      {
        id: 'domovoy-rational',
        tone: 'rational',
        text: 'Передаю показания счётчиков через «Домовой» в Бумеранге — удобно, и кэшбек капает. Попробуй: {link}'
      },
      {
        id: 'domovoy-emotional',
        tone: 'emotional',
        text: 'Забудь про бумажки для ЖКХ! Всё в приложении Бумеранг. Заходи: {link}'
      },
      {
        id: 'domovoy-short',
        tone: 'short',
        text: 'Домовой в Бумеранге — ЖКХ без головной боли: {link}'
      }
    ]
  },
  // 🆕 Ключ tickets — то же содержимое, что и events, но с правильным moduleId
  tickets: {
    moduleId: 'tickets',
    moduleName: 'Билеты на мероприятия',
    texts: [
      {
        id: 'tickets-rational',
        tone: 'rational',
        text: 'Купил билет на мероприятие через приложение «Бумеранг» — QR-код прямо в телефоне, на входе сканируют за секунду. Без бумажных билетов и очередей: {link}'
      },
      {
        id: 'tickets-emotional',
        tone: 'emotional',
        text: 'Сходил на крутое мероприятие 🎟 Билет покупал через приложение — всё удобно, ничего не потерялось. Зацени: {link}'
      },
      {
        id: 'tickets-short',
        tone: 'short',
        text: 'Билеты на события теперь в телефоне 📱 Удобно: {link}'
      }
    ]
  },
  projects: {
    moduleId: 'projects',
    moduleName: 'Совместные проекты',
    texts: [
      {
        id: 'projects-rational',
        text: 'Запустил сбор на свою идею через «Совместные проекты» в Бумеранге — краудфандинг и поиск партнёров в одном месте. Размещение бесплатное. Попробуй: {link}',
        tone: 'rational'
      },
      {
        id: 'projects-emotional',
        text: 'Нашёл площадку, где идеи собирают деньги и команду 🚀 «Совместные проекты» в Бумеранге — поддержи чужой проект или запусти свой: {link}',
        tone: 'emotional'
      },
      {
        id: 'projects-short',
        text: 'Краудфандинг и партнёрства в Бумеранге 🚀 Заходи: {link}',
        tone: 'short'
      }
    ]
  },
  // Сохраняем events для обратной совместимости (если где-то используется)
  events: {
    moduleId: 'events',
    moduleName: 'Билеты на мероприятия',
    texts: [
      {
        id: 'events-rational',
        tone: 'rational',
        text: 'Купил билет на мероприятие через приложение «Бумеранг» — QR-код прямо в телефоне, на входе сканируют за секунду. Без бумажных билетов и очередей: {link}'
      },
      {
        id: 'events-emotional',
        tone: 'emotional',
        text: 'Сходил на крутое мероприятие 🎟 Билет покупал через приложение — всё удобно, ничего не потерялось. Зацени: {link}'
      },
      {
        id: 'events-short',
        tone: 'short',
        text: 'Билеты на события теперь в телефоне 📱 Удобно: {link}'
      }
    ]
  },
  // 🆕 27_3.docx: Аренда и коливинг
  rentals: {
    moduleId: 'rentals',
    moduleName: 'Аренда и коливинг',
    texts: [
      {
        id: 'rentals-rational',
        tone: 'rational',
        text: 'Сдаю и снимаю жильё через «Аренду и коливинг» в Бумеранге: договор формируется в PDF, счётчики ЖКХ переносятся автоматически, есть коливинг для поиска соседей. Попробуй: {link}'
      },
      {
        id: 'rentals-emotional',
        tone: 'emotional',
        text: 'Нашёл удобный сервис для аренды жилья 🔑 Объявления от собственников, договор прямо в приложении, а для коливинга — поиск адекватных соседей. Заходи: {link}'
      },
      {
        id: 'rentals-short',
        tone: 'short',
        text: 'Аренда и коливинг в Бумеранге — жильё и соседи без головной боли: {link}'
      }
    ]
  }
};

export const getShareTexts = (moduleId: string): ModuleShareTexts | undefined => {
  return SHARE_TEXTS[moduleId];
};

export const getReferralLink = (moduleId: string, phone: string): string => {
  const baseUrl = window.location.origin;
  return `${baseUrl}/register?ref=${encodeURIComponent(phone)}&from=${moduleId}`;
};