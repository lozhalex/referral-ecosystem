import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { apiClient } from '../api/client';

const inputClass =
  'w-full px-4 py-3 bg-dark-900/50 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:ring-1 focus:ring-neon-purple focus:border-neon-purple outline-none transition';

const ChangePassword: React.FC = () => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess(false);

    if (newPassword !== confirmPassword) {
      setError('Новые пароли не совпадают');
      setLoading(false);
      return;
    }

    if (newPassword.length < 4) {
      setError('Пароль должен содержать минимум 4 символа');
      setLoading(false);
      return;
    }

    try {
      const response = await apiClient.post('/api/auth/change-password', {
        new_password: newPassword,
      });

      if (response.data.success) {
        setSuccess(true);
        setTimeout(() => navigate('/profile'), 1500);
      }
    } catch (err: any) {
      const errorMessage = err.response?.data?.message || 'Ошибка при смене пароля';
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 relative">
      <div className="absolute top-1/4 left-1/4 w-64 h-64 bg-neon-purple/10 rounded-full mix-blend-screen filter blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-64 h-64 bg-neon-cyan/10 rounded-full mix-blend-screen filter blur-3xl pointer-events-none" />

      <div className="glass w-full max-w-md p-8 border border-white/10 shadow-2xl relative z-10">
        <div className="flex items-center justify-center gap-2 mb-2">
          <Lock className="w-6 h-6 text-neon-cyan" />
          <h1 className="text-3xl font-bold text-center text-white font-display tracking-tight">
            Смена пароля
          </h1>
        </div>
        <p className="text-center text-slate-400 mb-8 text-sm">
          Придумайте новый надёжный пароль
        </p>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1.5">
              Текущий пароль
            </label>
            <input
              type="password"
              name="current_password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Введите текущий пароль"
              className={inputClass}
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1.5">
              Новый пароль
            </label>
            <input
              type="password"
              name="new_password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Минимум 4 символа"
              className={inputClass}
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-300 mb-1.5">
              Подтвердите новый пароль
            </label>
            <input
              type="password"
              name="confirm_password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Повторите новый пароль"
              className={inputClass}
              required
            />
          </div>

          {error && (
            <div className="bg-red-500/10 text-red-400 text-sm p-4 rounded-xl border border-red-500/20">
              {error}
            </div>
          )}

          {success && (
            <div className="bg-green-500/10 text-green-400 text-sm p-4 rounded-xl border border-green-500/20">
              ✅ Пароль успешно изменён! Возвращаемся в профиль...
            </div>
          )}

          <button
            type="submit"
            disabled={loading || success}
            className="w-full py-3.5 px-4 rounded-xl text-white font-bold transition btn-neon disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                Сохранение...
              </>
            ) : (
              'Сменить пароль'
            )}
          </button>

          <button
            type="button"
            onClick={() => navigate('/profile')}
            className="w-full py-3 rounded-xl font-semibold text-slate-300 bg-white/5 hover:bg-white/10 transition border border-white/10"
          >
            Отмена
          </button>
        </form>
      </div>
    </div>
  );
};

export default ChangePassword;