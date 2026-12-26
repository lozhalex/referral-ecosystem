import { useNavigate } from 'react-router-dom';
import { Car, Building, Ticket, Rocket, Key } from 'lucide-react';

const MODULES = [
  { icon: Car, title: 'Автомобилист', desc: 'Прогноз ТО и журнал обслуживания', path: '/auto' },
  { icon: Building, title: 'Домовой', desc: 'Счётчики ЖКХ и заявки на ремонт', path: '/domovoy' },
  { icon: Ticket, title: 'Билеты', desc: 'Закрытые события и кэшбек', path: '/tickets' },
  { icon: Rocket, title: 'Совместные проекты', desc: 'Краудфандинг и поиск партнёров', path: '/projects' },
  { icon: Key, title: 'Аренда и Коливинг', desc: 'Долгосрочная аренда и поиск соседей', path: '/rentals' },
];

export default function TryAlso() {
  const navigate = useNavigate();
  return (
    <div className="glass rounded-xl p-5 border border-white/5">
      <h3 className="text-sm font-bold text-white font-display mb-3">Попробуйте также</h3>
      <div className="grid grid-cols-2 gap-3">
        {MODULES.map((m) => (
          <button
            key={m.path}
            onClick={() => navigate(m.path)}
            className="bg-white/5 border border-white/10 rounded-xl p-3 text-center hover:bg-white/10 hover:border-emerald-500/30 transition"
          >
            <m.icon className="w-6 h-6 mx-auto text-emerald-400 md:mb-2" />
            <div className="font-semibold text-white text-xs hidden md:block">{m.title}</div>
            <div className="text-[10px] text-slate-400 mt-1 leading-tight hidden md:block">{m.desc}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
