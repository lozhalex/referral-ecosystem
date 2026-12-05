import { useState, useEffect } from 'react';
import {
  Wrench, Car, Home, GraduationCap,
  ArrowRight, RotateCcw, Sparkles
} from 'lucide-react';

const boomerangStories = [
  {
    id: 'olga',
    title: 'История Ольги',
    subtitle: 'Полный цикл за 5 шагов',
    steps: [
      { name: 'Ольга', action: 'ищет электрика через Домовой', module: 'Домовой', icon: Home, color: 'from-purple-500 to-purple-600' },
      { name: 'Володя', action: 'чинит проводку, ищет перевозку дивана', module: 'Грузчики', icon: Car, color: 'from-cyan-500 to-cyan-600' },
      { name: 'Игорь', action: 'перевозит диван, ищет репетитора сыну', module: 'Репетиторы', icon: GraduationCap, color: 'from-pink-500 to-pink-600' },
      { name: 'Юлия', action: 'преподаёт, чинит авто у мастера', module: 'Авто', icon: Car, color: 'from-orange-500 to-orange-600' },
      { name: 'Арсений', action: 'чинит авто, снимает квартиру Ольги', module: 'Аренда', icon: Home, color: 'from-green-500 to-green-600' }
    ],
    result: 'Ольга получила жильца, не выходя из экосистемы'
  },
  {
    id: 'family',
    title: 'Семейный выходной',
    subtitle: 'От квеста до заработка',
    steps: [
      { name: 'Дмитрий', action: 'покупает семейный квест', module: 'Квесты', icon: Sparkles, color: 'from-purple-500 to-purple-600' },
      { name: 'Марина', action: 'организатор, заказывает готовую еду', module: 'Еда', icon: Home, color: 'from-cyan-500 to-cyan-600' },
      { name: 'Алексей', action: 'курьер, подрабатывает разнорабочим', module: 'Разнорабочие', icon: Wrench, color: 'from-pink-500 to-pink-600' },
      { name: 'Ольга', action: 'тренер, чинит авто у Дмитрия', module: 'Авто', icon: Car, color: 'from-orange-500 to-orange-600' },
      { name: 'Дмитрий', action: 'продаёт лишний билет, получает бонус', module: 'Билеты', icon: Sparkles, color: 'from-green-500 to-green-600' }
    ],
    result: 'Дмитрий заработал, помог трём людям в экосистеме'
  }
];

export default function BoomerangEffect() {
  const [activeStory, setActiveStory] = useState(0);
  const [animatedStep, setAnimatedStep] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);

  const currentStory = boomerangStories[activeStory];

  useEffect(() => {
    if (isAnimating) {
      const timer = setInterval(() => {
        setAnimatedStep(prev => {
          if (prev >= currentStory.steps.length) {
            setIsAnimating(false);
            return prev;
          }
          return prev + 1;
        });
      }, 800);
      return () => clearInterval(timer);
    }
  }, [isAnimating, currentStory.steps.length]);

  const startAnimation = () => {
    setAnimatedStep(0);
    setIsAnimating(true);
  };

  const switchStory = (index: number) => {
    setActiveStory(index);
    setAnimatedStep(0);
    setIsAnimating(false);
  };

  const getTabClass = (idx: number) => {
    const base = 'px-6 py-3 rounded-xl font-medium transition-all';
    if (activeStory === idx) {
      return base + ' bg-gradient-to-r from-purple-600 to-cyan-600 text-white shadow-lg shadow-purple-500/25';
    }
    return base + ' bg-white/5 text-slate-400 hover:bg-white/10 border border-white/10';
  };

  const getArrowClass = (isVisible: boolean) => {
    const base = 'w-5 h-5 transition-all duration-500';
    if (isVisible) return base + ' text-cyan-400 opacity-100';
    return base + ' text-slate-600 opacity-0';
  };

  const getCardClass = (isVisible: boolean) => {
    const base = 'relative p-6 rounded-2xl border transition-all duration-700';
    if (isVisible) return base + ' bg-slate-900/80 border-white/20 shadow-lg scale-100 opacity-100';
    return base + ' bg-slate-900/30 border-white/5 scale-95 opacity-30';
  };

  const getButtonClass = () => {
    const base = 'px-8 py-3 bg-white/5 border border-white/10 text-slate-300 rounded-xl font-medium transition';
    if (isAnimating) return base + ' opacity-50 cursor-not-allowed';
    return base + ' hover:bg-white/10';
  };

  return (
    <div className="w-full max-w-6xl mx-auto">
      <div className="flex justify-center gap-4 mb-8">
        {boomerangStories.map((story, idx) => (
          <button
            key={story.id}
            onClick={() => switchStory(idx)}
            className={getTabClass(idx)}
          >
            {story.title}
          </button>
        ))}
      </div>

      <div className="text-center mb-12">
        <h3 className="text-2xl font-bold text-white mb-2 font-display">
          {currentStory.title}
        </h3>
        <p className="text-slate-400">{currentStory.subtitle}</p>
      </div>

      <div className="relative">
        <div className="hidden lg:block absolute top-1/2 left-0 right-0 h-0.5 bg-gradient-to-r from-purple-500/20 via-cyan-500/20 to-purple-500/20 -translate-y-1/2" />

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 lg:gap-2">
          {currentStory.steps.map((step, idx) => {
            const Icon = step.icon;
            const isVisible = idx < animatedStep || !isAnimating;
            const showArrow = idx < currentStory.steps.length - 1;

            return (
              <div key={idx} className="relative">
                {showArrow && (
                  <div className="hidden lg:flex absolute top-1/2 -right-1 transform -translate-y-1/2 z-10">
                    <ArrowRight className={getArrowClass(isVisible)} />
                  </div>
                )}

                <div className={getCardClass(isVisible)}>
                  <div className="absolute -top-3 -left-3 w-8 h-8 rounded-full bg-gradient-to-r from-purple-600 to-cyan-600 flex items-center justify-center text-white font-bold text-sm shadow-lg">
                    {idx + 1}
                  </div>

                  <div className={"w-14 h-14 rounded-xl bg-gradient-to-br " + step.color + " flex items-center justify-center mb-4 mx-auto shadow-lg"}>
                    <Icon className="w-7 h-7 text-white" />
                  </div>

                  <h4 className="text-lg font-bold text-white text-center mb-2">
                    {step.name}
                  </h4>

                  <p className="text-sm text-slate-300 text-center mb-3 leading-relaxed">
                    {step.action}
                  </p>

                  <div className="text-center">
                    <span className="inline-block px-3 py-1 bg-white/5 border border-white/10 rounded-full text-xs text-slate-400">
                      {step.module}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {animatedStep >= currentStory.steps.length && (
          <div className="mt-8 p-6 bg-gradient-to-r from-purple-500/10 to-cyan-500/10 border border-purple-500/30 rounded-2xl text-center">
            <div className="flex items-center justify-center gap-3 mb-3">
              <RotateCcw className="w-6 h-6 text-green-400" style={{ animation: 'spin 3s linear infinite' }} />
              <h4 className="text-xl font-bold text-white font-display">
                Бумеранг вернулся!
              </h4>
            </div>
            <p className="text-slate-300">
              {currentStory.result}
            </p>
          </div>
        )}
      </div>

      <div className="text-center mt-8">
        <button
          onClick={startAnimation}
          disabled={isAnimating}
          className={getButtonClass()}
        >
          {isAnimating ? 'Анимация...' : 'Показать цепочку'}
        </button>
      </div>

      <div className="mt-12 p-6 bg-slate-900/50 border border-white/10 rounded-2xl">
        <h4 className="text-lg font-bold text-white mb-4 font-display">
          Что показывает эта цепочка?
        </h4>
        <ul className="space-y-3 text-slate-300">
          <li className="flex items-start gap-3">
            <span className="w-2 h-2 rounded-full bg-purple-400 mt-2 flex-shrink-0" />
            <span>Экосистема — это не набор сервисов, а <strong className="text-white">сеть людей</strong></span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-2 h-2 rounded-full bg-cyan-400 mt-2 flex-shrink-0" />
            <span>Каждое действие имеет <strong className="text-white">отложенный эффект</strong></span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-2 h-2 rounded-full bg-green-400 mt-2 flex-shrink-0" />
            <span>Деньги остаются <strong className="text-white">внутри сообщества</strong></span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-2 h-2 rounded-full bg-pink-400 mt-2 flex-shrink-0" />
            <span>Чем больше людей с тарифом СМАРТ — тем <strong className="text-white">короче цепочки</strong></span>
          </li>
        </ul>
      </div>
    </div>
  );
}