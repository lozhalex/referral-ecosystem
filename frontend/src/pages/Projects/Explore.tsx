import { useState, useEffect, useCallback } from 'react';
import { Search, Compass } from 'lucide-react';
import { apiClient } from '../../api/client';
import ProjectCard from './ProjectCard';
import { ProjectListItem, CATEGORIES } from './types';

interface City { id: number; name: string }

const selectCls = 'bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-amber-500 transition';

export default function Explore() {
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [cities, setCities] = useState<City[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('');
  const [cityId, setCityId] = useState('');
  const [status, setStatus] = useState('active');
  const [isFree, setIsFree] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    apiClient.get('/api/cities').then((res) => { if (res.data.success) setCities(res.data.cities || []); }).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (category) params.set('category', category);
      if (cityId) params.set('cityId', cityId);
      if (status) params.set('status', status);
      if (isFree) params.set('isFree', isFree);
      if (query.trim()) params.set('search', query.trim());
      params.set('limit', '100');
      const res = await apiClient.get(`/api/projects?${params.toString()}`);
      if (res.data.success) setProjects(res.data.projects || []);
    } catch { /* ignore */ } finally { setLoading(false); }
  }, [category, cityId, status, isFree, query]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-white font-display flex items-center gap-2">
        <Compass className="w-5 h-5 text-amber-400" /> Все проекты
      </h2>

      {/* Поиск */}
      <form
        onSubmit={(e) => { e.preventDefault(); setQuery(search); }}
        className="flex gap-2"
      >
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Поиск по названию и описанию..."
          className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white outline-none focus:border-amber-500 transition"
        />
        <button type="submit" className="px-4 py-2.5 bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition" aria-label="Найти">
          <Search className="w-4 h-4" />
        </button>
      </form>

      {/* Фильтры */}
      <div className="grid grid-cols-2 gap-2">
        <select value={category} onChange={(e) => setCategory(e.target.value)} className={selectCls}>
          <option value="" className="bg-dark-900">Все категории</option>
          {CATEGORIES.map((c) => <option key={c.key} value={c.key} className="bg-dark-900">{c.label}</option>)}
        </select>
        <select value={cityId} onChange={(e) => setCityId(e.target.value)} className={selectCls}>
          <option value="" className="bg-dark-900">Все города</option>
          {cities.map((c) => <option key={c.id} value={c.id} className="bg-dark-900">{c.name}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectCls}>
          <option value="active" className="bg-dark-900">Идёт сбор</option>
          <option value="funded" className="bg-dark-900">Цель достигнута</option>
          <option value="completed" className="bg-dark-900">Завершённые</option>
          <option value="failed" className="bg-dark-900">Не собраны</option>
          <option value="all" className="bg-dark-900">Все статусы</option>
        </select>
        <select value={isFree} onChange={(e) => setIsFree(e.target.value)} className={selectCls}>
          <option value="" className="bg-dark-900">Любая доступность</option>
          <option value="true" className="bg-dark-900">Бесплатные</option>
          <option value="false" className="bg-dark-900">Только СМАРТ</option>
        </select>
      </div>

      {loading ? (
        <div className="text-center text-slate-400 py-10">Загрузка...</div>
      ) : projects.length === 0 ? (
        <div className="glass rounded-xl p-8 border border-white/5 text-center text-sm text-slate-500">
          Проекты не найдены. Попробуйте изменить фильтры.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {projects.map((p) => <ProjectCard key={p.id} project={p} />)}
        </div>
      )}
    </div>
  );
}
