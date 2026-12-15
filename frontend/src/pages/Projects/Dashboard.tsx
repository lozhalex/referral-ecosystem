import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Rocket, Plus, Sparkles, TrendingUp, ArrowRight, HelpCircle, Lock } from 'lucide-react';
import { apiClient } from '../../api/client';
import ProjectCard from './ProjectCard';
import { ProjectListItem } from './types';

export default function Dashboard() {
  const navigate = useNavigate();
  const [newProjects, setNewProjects] = useState<ProjectListItem[]>([]);
  const [popular, setPopular] = useState<ProjectListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [projectsBlocked, setProjectsBlocked] = useState(false);
  const [blockReason, setBlockReason] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const [newRes, popRes, meRes] = await Promise.all([
          apiClient.get('/api/projects?sort=new&limit=6'),
          apiClient.get('/api/projects?sort=popular&limit=6'),
          apiClient.get('/api/auth/me'),
        ]);
        if (newRes.data.success) setNewProjects(newRes.data.projects || []);
        if (popRes.data.success) setPopular(popRes.data.projects || []);
        if (meRes.data.success) {
          setProjectsBlocked(!!meRes.data.user?.projectsBlocked);
          setBlockReason(meRes.data.user?.projectsBlockReason || '');
        }
      } catch { /* ignore */ } finally { setLoading(false); }
    };
    load();
  }, []);

  return (
    <div className="space-y-6">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-amber-600/30 via-orange-600/20 to-slate-900 border border-amber-500/20 p-6">
        <Rocket className="absolute -right-4 -bottom-4 w-32 h-32 text-amber-500/10" />
        <div className="relative z-10">
          <h2 className="text-2xl font-bold text-white font-display mb-2">Совместные проекты</h2>
          <p className="text-sm text-slate-300 leading-relaxed max-w-md">
            Краудфандинг и поиск партнёров. Запустите сбор на свою идею или поддержите чужой —
            размещение бесплатное, комиссия 5% только с успешного сбора.
          </p>
          <p className="text-xs text-slate-400 leading-relaxed max-w-md mt-3">
            Модуль работает в режиме тестирования. Со всеми пожеланиями о том, что бы Вы хотели
            добавить в модуль, чтобы он стал удобнее — пишите в техподдержку.
          </p>
          <button
            onClick={() => navigate('/support?subject=projects_suggestion&module=projects')}
            className="mt-3 px-4 py-2 bg-white/5 border border-amber-500/30 text-amber-300 text-sm font-medium rounded-lg hover:bg-amber-500/10 transition flex items-center gap-2"
          >
            <HelpCircle className="w-4 h-4" /> Написать в техподдержку
          </button>
        </div>
      </div>

      {/* Блокировка в модуле */}
      {projectsBlocked && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 text-sm text-red-300 space-y-2">
          <div className="flex items-center gap-2 font-medium"><Lock className="w-4 h-4" /> Вы заблокированы в модуле «Совместные проекты»</div>
          {blockReason && <div className="text-xs">Причина: {blockReason}</div>}
          <button
            onClick={() => navigate('/support?subject=projects_complaint&module=projects')}
            className="text-xs underline underline-offset-2 hover:text-red-200 transition"
          >
            Обратиться в техподдержку
          </button>
        </div>
      )}

      {/* Кнопка создания — под Hero, для авторизованных */}
      <button
        onClick={() => navigate('/projects/create')}
        disabled={projectsBlocked}
        className="w-full py-4 bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold rounded-xl hover:shadow-lg hover:shadow-amber-500/25 transition flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:shadow-none"
      >
        <Plus className="w-5 h-5" /> Создать проект
      </button>

      {loading ? (
        <div className="text-center text-slate-400 py-10">Загрузка...</div>
      ) : (
        <>
          {/* Новые проекты */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-bold text-white font-display flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-400" /> Новые проекты
              </h3>
              <button onClick={() => navigate('/projects/explore')} className="text-xs text-amber-400 hover:text-amber-300 transition flex items-center gap-1">
                Все <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            {newProjects.length === 0 ? (
              <div className="glass rounded-xl p-6 border border-white/5 text-center text-sm text-slate-500">
                Пока нет активных проектов. Запустите первый!
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {newProjects.map((p) => <ProjectCard key={p.id} project={p} />)}
              </div>
            )}
          </section>

          {/* Популярные */}
          {popular.length > 0 && (
            <section>
              <h3 className="text-lg font-bold text-white font-display flex items-center gap-2 mb-3">
                <TrendingUp className="w-5 h-5 text-orange-400" /> Популярные
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {popular.map((p) => <ProjectCard key={p.id} project={p} />)}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
