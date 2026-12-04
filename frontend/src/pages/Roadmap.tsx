import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Star, ArrowLeft, Home as HomeIcon } from 'lucide-react';
import { apiClient } from '../api/client';
import { projects } from '../data/projects';
import { MODULE_ICONS } from '../data/moduleIcons';
import Skeleton from '../components/Skeleton';

const getVotesText = (count: number) => {
  const lastTwo = count % 100;
  const lastOne = count % 10;
  if (lastTwo > 10 && lastTwo < 20) return 'голосов';
  if (lastOne > 1 && lastOne < 5) return 'голоса';
  if (lastOne === 1) return 'голос';
  return 'голосов';
};

interface VoteModule { id: string; title: string; votes: number; }

export default function Roadmap() {
  const navigate = useNavigate();
  const [modules, setModules] = useState<VoteModule[]>([]);
  const [myVotes, setMyVotes] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient.get('/api/roadmap/votes')
      .then(res => {
        if (res.data.success && res.data.modules) setModules(res.data.modules);
        else throw new Error('no data');
      })
      .catch(() => {
        setModules(
          projects.filter(p => p.status === 'development')
            .sort((a, b) => b.votes - a.votes)
            .map(p => ({ id: p.id, title: p.title, votes: p.votes }))
        );
      })
      .finally(() => setLoading(false));

    if (localStorage.getItem('token')) {
      apiClient.get('/api/roadmap/my-votes')
        .then(res => { if (res.data.success) setMyVotes(new Set<string>(res.data.moduleIds || [])); })
        .catch(() => {});
    }
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-gray-100">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        <button onClick={() => navigate('/')} className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white transition mb-6">
          <ArrowLeft className="w-4 h-4" /> Назад
        </button>

        <h1 className="text-3xl sm:text-4xl font-bold text-white mb-3 font-display">
          Повлияй на очередность создания модулей
        </h1>
        <p className="text-slate-400 mb-8">
          Голосуйте за модули, которые хотите видеть раньше. Порядок реализации зависит от сообщества.
        </p>

        {loading ? (
          <div className="space-y-3">
            <Skeleton variant="rect" height="64px" />
            <Skeleton variant="rect" height="64px" />
            <Skeleton variant="rect" height="64px" />
            <Skeleton variant="rect" height="64px" />
          </div>
        ) : (
          <div className="space-y-3">
            {modules.map(m => {
              const Icon = MODULE_ICONS[m.id] || HomeIcon;
              return (
                <div
                  key={m.id}
                  onClick={() => navigate('/roadmap/' + m.id)}
                  className="flex items-center gap-4 p-4 bg-slate-900/80 border border-white/10 rounded-xl cursor-pointer hover:bg-slate-800/60 hover:border-cyan-500/30 transition"
                >
                  <Icon className="w-6 h-6 text-cyan-400 flex-shrink-0" />
                  <div className="flex-1 flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-white truncate">{m.title}</span>
                    {myVotes.has(m.id) && <Star className="w-4 h-4 text-yellow-400 fill-yellow-400 flex-shrink-0" />}
                  </div>
                  <span className="text-yellow-400 font-semibold whitespace-nowrap">
                    {m.votes} {getVotesText(m.votes)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}