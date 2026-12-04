import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Home as HomeIcon } from 'lucide-react';
import { apiClient } from '../api/client';
import { projects } from '../data/projects';
import { MODULE_ICONS } from '../data/moduleIcons';
import { moduleContent, ContentBlock } from '../data/moduleContent';

const renderBlock = (b: ContentBlock, i: number) => {
  switch (b.type) {
    case 'h':
      return <h3 key={i} className="text-lg font-bold text-white font-display mt-6 mb-2">{b.text}</h3>;
    case 'p':
      return <p key={i} className="text-slate-400 leading-relaxed">{b.text}</p>;
    case 'feature':
      return <p key={i} className="text-slate-400 leading-relaxed"><span className="font-semibold text-white">{b.title}. </span>{b.text}</p>;
    case 'list':
      return <ul key={i} className="list-disc list-inside space-y-1 text-slate-400">{b.items.map((it, j) => <li key={j}>{it}</li>)}</ul>;
  }
};

const getPeopleText = (count: number) => {
  const lastTwo = count % 100;
  const lastOne = count % 10;
  if (lastTwo > 10 && lastTwo < 20) return 'человек';
  if (lastOne > 1 && lastOne < 5) return 'человека';
  if (lastOne === 1) return 'человек';
  return 'человек';
};

export default function RoadmapModule() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const project = projects.find(p => p.id === slug);
  const token = localStorage.getItem('token');

  const [votes, setVotes] = useState(0);
  const [voted, setVoted] = useState(false);
  const [canChangeAt, setCanChangeAt] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!slug) return;
    apiClient.get('/api/roadmap/votes')
      .then(res => {
        const m = (res.data.modules || []).find((x: { id: string }) => x.id === slug);
        if (m) setVotes(m.votes);
      })
      .catch(() => {});
    if (token) {
      apiClient.get('/api/roadmap/my-vote', { params: { moduleId: slug } })
        .then(res => {
          if (res.data.success) {
            setVoted(!!res.data.voted);
            setCanChangeAt(res.data.canChangeAt || null);
          }
        })
        .catch(() => {});
    }
  }, [slug, token]);

  const handleVote = async () => {
    setSubmitting(true);
    setError('');
    try {
      const res = await apiClient.post('/api/roadmap/vote', { moduleId: slug });
      if (res.data.success) {
        setVotes(res.data.votes);
        setVoted(true);
      }
    } catch (e) {
      const data = (e as { response?: { data?: { message?: string; canChangeAt?: string } } }).response?.data;
      setError(data?.message || 'Ошибка голосования');
      if (data?.canChangeAt) {
        setCanChangeAt(data.canChangeAt);
        setVoted(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!project) {
    return (
      <div className="min-h-screen bg-slate-950 text-gray-100 flex items-center justify-center p-4">
        <div className="text-center">
          <p className="text-slate-400 mb-4">Модуль не найден</p>
          <button onClick={() => navigate('/roadmap')} className="btn-neon px-6 py-2.5">К списку модулей</button>
        </div>
      </div>
    );
  }

  const Icon = MODULE_ICONS[project.id] || HomeIcon;
  const isDevelopment = project.status === 'development';
  const content = moduleContent[project.id];

  return (
    <div className="min-h-screen bg-slate-950 text-gray-100">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8">
        <button onClick={() => navigate('/roadmap')} className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white transition mb-6">
          <ArrowLeft className="w-4 h-4" /> Назад
        </button>

        <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-6 sm:p-8 text-center">
          <div className="w-20 h-20 bg-slate-500/10 rounded-2xl flex items-center justify-center mx-auto mb-5">
            <Icon className="w-10 h-10 text-slate-400" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white mb-3 font-display">{project.title}</h1>
          {content?.subtitle && <p className="text-lg text-slate-300 mb-6">{content.subtitle}</p>}
          {content ? (
            <div className="text-left space-y-3 mb-8">{content.blocks.map(renderBlock)}</div>
          ) : (
            <p className="text-slate-400 mb-6 leading-relaxed">{project.description}</p>
          )}
          <p className="text-slate-300 mb-8">
            Этот модуль ждут <span className="text-cyan-400 font-bold">{votes}</span> {getPeopleText(votes)}
          </p>

          {isDevelopment ? (
            !token ? (
              <button onClick={() => navigate('/login')} className="w-full py-3 bg-slate-800 text-gray-400 rounded-xl font-medium border border-white/10 hover:bg-slate-700 transition">
                Войдите, чтобы проголосовать
              </button>
            ) : voted ? (
              <div>
                <button disabled className="w-full py-3 bg-slate-800 text-gray-500 rounded-xl font-medium cursor-not-allowed border border-white/5">
                  Вы проголосовали
                </button>
                <p className="text-xs text-slate-500 mt-3">
                  Изменить решение по данному модулю вы можете через 24 часа
                  {canChangeAt ? ` (после ${new Date(canChangeAt).toLocaleString('ru-RU')})` : ''}.
                </p>
              </div>
            ) : (
              <button onClick={handleVote} disabled={submitting} className="w-full py-3 btn-neon rounded-xl font-medium disabled:opacity-50">
                {submitting ? 'Отправка...' : 'Проголосовать'}
              </button>
            )
          ) : (
            <div>
              <button disabled className="w-full py-3 bg-slate-800 text-gray-500 rounded-xl font-medium cursor-not-allowed border border-white/5">
                Планируется
              </button>
              {/* TODO: в будущем — «Хочу первым узнать о запуске» */}
            </div>
          )}

          {error && <p className="text-red-400 text-sm mt-3">{error}</p>}
        </div>
      </div>
    </div>
  );
}