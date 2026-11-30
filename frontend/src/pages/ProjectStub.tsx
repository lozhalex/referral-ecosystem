import { useNavigate, useParams } from 'react-router-dom';
import { projects } from '../data/projects';
import { AlertTriangle } from 'lucide-react';

const STATUS_LABELS: Record<string, { text: string; color: string }> = {
  available: { text: 'Доступен', color: 'bg-green-500/20 text-green-400 border-green-500/30' },
  development: { text: 'В разработке', color: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30' },
  planned: { text: 'В планах', color: 'bg-slate-500/20 text-slate-400 border-slate-500/30' },
};

export default function ProjectStub() {
  const navigate = useNavigate();
  const { projectId } = useParams();
  const project = projects.find(p => p.id === projectId);
  const status = project ? STATUS_LABELS[project.status] : null;

  if (!project || !status) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-white mb-4">Проект не найден</h1>
          <button onClick={() => navigate('/')} className="px-6 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg">
            На главную
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-slate-900 border border-white/10 rounded-2xl p-8 text-center">
        <div className="w-16 h-16 mx-auto mb-4 bg-yellow-500/10 rounded-full flex items-center justify-center">
          <AlertTriangle className="w-8 h-8 text-yellow-400" />
        </div>
        <h1 className="text-2xl font-bold text-white mb-2">{project.title}</h1>
        <div className={`inline-block px-3 py-1 rounded-full text-xs font-medium border mb-4 ${status.color}`}>
          {status.text}
        </div>
        <p className="text-gray-400 mb-6">
          Проект в стадии запуска. Скоро здесь появится полный функционал!
        </p>
        <button
          onClick={() => navigate('/')}
          className="w-full py-3 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-medium hover:shadow-lg hover:shadow-purple-500/25 transition"
        >
          На главную
        </button>
      </div>
    </div>
  );
}