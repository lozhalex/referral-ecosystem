import { useNavigate } from 'react-router-dom';
import { Rocket, Users, Clock, Lock } from 'lucide-react';
import { ProjectListItem, STATUS_BADGE, CATEGORY_LABEL, fmtMoney, daysLeft, progressPct } from './types';

export default function ProjectCard({ project }: { project: ProjectListItem }) {
  const navigate = useNavigate();
  const badge = STATUS_BADGE[project.status] || STATUS_BADGE.draft;
  const pct = progressPct(project);
  const days = daysLeft(project.deadline);

  return (
    <button
      onClick={() => navigate(`/projects/${project.id}`)}
      className="glass rounded-xl border border-white/5 overflow-hidden text-left hover:border-amber-500/30 transition w-full"
    >
      <div className="relative h-32 bg-gradient-to-br from-amber-500/20 to-orange-600/20">
        {project.coverImage ? (
          <img src={project.coverImage} alt={project.title} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Rocket className="w-10 h-10 text-amber-400/50" />
          </div>
        )}
        <span className={`absolute top-2 left-2 text-[10px] px-2 py-0.5 rounded-full border font-medium ${badge.cls}`}>
          {badge.label}
        </span>
        {!project.isFree && (
          <span className="absolute top-2 right-2 text-[10px] px-2 py-0.5 rounded-full border font-medium bg-purple-500/15 text-purple-300 border-purple-500/30 flex items-center gap-1">
            <Lock className="w-3 h-3" /> СМАРТ
          </span>
        )}
      </div>
      <div className="p-4 space-y-2">
        <div className="text-[10px] text-slate-500 uppercase tracking-wide">
          {CATEGORY_LABEL[project.category] || project.category}
          {project.city ? ` · ${project.city.name}` : ''}
        </div>
        <h3 className="text-sm font-bold text-white line-clamp-2 leading-snug">{project.title}</h3>
        <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
          <div className="h-full bg-gradient-to-r from-amber-500 to-orange-500 rounded-full" style={{ width: `${pct}%` }} />
        </div>
        <div className="flex justify-between text-xs">
          <span className="text-amber-300 font-mono">{fmtMoney(project.currentAmount)}</span>
          <span className="text-slate-500">из {fmtMoney(project.goalAmount)}</span>
        </div>
        <div className="flex justify-between text-[11px] text-slate-400">
          <span className="flex items-center gap-1"><Users className="w-3 h-3" /> {project.backersCount} спонсоров</span>
          {project.status === 'active' && (
            <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {days} дн.</span>
          )}
        </div>
      </div>
    </button>
  );
}
