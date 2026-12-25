import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Rocket, Plus, Trash2, ImagePlus, Lock } from 'lucide-react';
import { apiClient } from '../../api/client';
import { useToast } from '../../hooks/useToast';
import { CATEGORIES } from './types';

interface RewardForm {
  title: string;
  description: string;
  minContribution: string;
  quantity: string;
  deliveryDate: string;
}

// 🆕 26.docx: изображения проекта с модерацией
interface ProjectImage {
  id: number;
  url: string;
  type: string;
  status: string;
  rejectReason: string | null;
}

const IMAGE_STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: 'На модерации', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/30' },
  approved: { label: 'Одобрено', cls: 'bg-green-500/20 text-green-300 border-green-500/30' },
  rejected: { label: 'Отклонено', cls: 'bg-red-500/20 text-red-300 border-red-500/30' },
};

const MAX_GALLERY = 3;

const emptyReward = (): RewardForm => ({ title: '', description: '', minContribution: '', quantity: '', deliveryDate: '' });

const inputCls = 'w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white outline-none focus:border-amber-500 transition text-sm';
const labelCls = 'text-sm text-slate-400 block mb-1.5';

export default function CreateProject({ onBack, editId }: { onBack: () => void; editId?: number }) {
  const navigate = useNavigate();
  const toast = useToast();
  const isEdit = editId != null;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('other');
  const [goalAmount, setGoalAmount] = useState('');
  const [deadline, setDeadline] = useState('');
  const [flexibleGoal, setFlexibleGoal] = useState(false);
  const [isFree, setIsFree] = useState(true);
  const [cityId, setCityId] = useState('');
  const [rewards, setRewards] = useState<RewardForm[]>([]);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState('');
  const [galleryFiles, setGalleryFiles] = useState<File[]>([]);
  const [existingImages, setExistingImages] = useState<ProjectImage[]>([]);
  const [dragOver, setDragOver] = useState<'cover' | 'gallery' | null>(null);
  const [submitAfterSave, setSubmitAfterSave] = useState(false);
  const [isSmart, setIsSmart] = useState(false);
  const [projectsBlocked, setProjectsBlocked] = useState(false);
  const [blockReason, setBlockReason] = useState('');
  const [cities, setCities] = useState<{ id: number; name: string }[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const [hasPledges, setHasPledges] = useState(false);
  const [projectStatus, setProjectStatus] = useState('draft');
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    apiClient.get('/api/auth/me').then((res) => {
      if (res.data.success) {
        setIsSmart(res.data.user?.rcbTariff === 'smart');
        setProjectsBlocked(!!res.data.user?.projectsBlocked);
        setBlockReason(res.data.user?.projectsBlockReason || '');
      }
    }).catch(() => {});
    apiClient.get('/api/cities').then((res) => { if (res.data.success) setCities(res.data.cities || []); }).catch(() => {});
    if (isEdit) {
      apiClient.get(`/api/projects/${editId}`).then((res) => {
        if (!res.data.success) { setError(res.data.message || 'Проект не найден'); return; }
        const p = res.data.project;
        if (!res.data.viewer?.isAuthor) { setError('Редактировать может только автор'); return; }
        setTitle(p.title);
        setDescription(p.description);
        setCategory(p.category);
        setGoalAmount(String(p.goalAmount));
        setDeadline(p.deadline ? String(p.deadline).slice(0, 10) : '');
        setFlexibleGoal(p.flexibleGoal);
        setIsFree(p.isFree);
        setCityId(p.cityId != null ? String(p.cityId) : '');
        setCoverPreview(p.coverImage || '');
        setHasPledges((p.pledges || []).length > 0);
        setProjectStatus(p.status);
        // Отклонённый черновик («Править и отправить заново») — чекбокс подачи включён сразу
        if (p.status === 'draft' && p.moderationReason) setSubmitAfterSave(true);
        setRewards((p.rewards || []).map((r: { title: string; description: string | null; minContribution: number; quantity: number | null; deliveryDate: string | null }) => ({
          title: r.title,
          description: r.description || '',
          minContribution: String(r.minContribution),
          quantity: r.quantity != null ? String(r.quantity) : '',
          deliveryDate: r.deliveryDate ? String(r.deliveryDate).slice(0, 10) : '',
        })));
        apiClient.get(`/api/projects/${editId}/images`)
          .then((imgRes) => { if (imgRes.data.success) setExistingImages(imgRes.data.images || []); })
          .catch(() => {});
      }).catch(() => setError('Не удалось загрузить проект')).finally(() => setLoading(false));
    }
  }, [editId, isEdit]);

  const acceptImage = (file: File): boolean => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Только JPG, PNG или WebP');
      return false;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Файл больше 5 МБ');
      return false;
    }
    return true;
  };

  const setCover = (file: File) => {
    if (!acceptImage(file)) return;
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
  };

  const addGalleryFiles = (files: File[]) => {
    const valid = files.filter(acceptImage);
    setGalleryFiles((prev) => {
      const room = MAX_GALLERY - prev.length - existingImages.filter((i) => i.type === 'gallery' && i.status !== 'rejected').length;
      if (valid.length > room) setError(`Лимит: не более ${MAX_GALLERY} фото в галерее`);
      return [...prev, ...valid.slice(0, Math.max(0, room))];
    });
  };

  const onCoverChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setCover(file);
    e.target.value = '';
  };

  const onGalleryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    addGalleryFiles(Array.from(e.target.files || []));
    e.target.value = '';
  };

  const onDrop = (zone: 'cover' | 'gallery') => (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(null);
    const files = Array.from(e.dataTransfer.files);
    if (zone === 'cover') {
      if (files[0]) setCover(files[0]);
    } else {
      addGalleryFiles(files);
    }
  };

  const deleteExistingImage = async (imageId: number) => {
    if (editId == null) return;
    try {
      await apiClient.delete(`/api/projects/${editId}/images/${imageId}`);
      setExistingImages((prev) => prev.filter((i) => i.id !== imageId));
      toast.success('Изображение удалено');
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка удаления изображения');
    }
  };

  const updateReward = (idx: number, patch: Partial<RewardForm>) => {
    setRewards((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const doSave = async () => {
    setBusy(true);
    setError('');
    try {
      const body = {
        title: title.trim(),
        description: description.trim(),
        category,
        goalAmount: Number(goalAmount),
        deadline: new Date(deadline).toISOString(),
        flexibleGoal,
        isFree,
        cityId: cityId ? Number(cityId) : null,
        // При наличии взносов награды не трогаем (бэкенд запретит их изменение)
        ...(isEdit && hasPledges ? {} : {
          rewards: rewards.map((r) => ({
            title: r.title.trim(),
            description: r.description.trim() || null,
            minContribution: Number(r.minContribution),
            quantity: r.quantity ? Number(r.quantity) : null,
            deliveryDate: r.deliveryDate ? new Date(r.deliveryDate).toISOString() : null,
          })),
        }),
      };
      let projectId = editId;
      if (isEdit) {
        const res = await apiClient.put(`/api/projects/${editId}`, body);
        if (!res.data.success) { setError(res.data.message || 'Ошибка сохранения'); return; }
        if (projectStatus === 'draft' && submitAfterSave && projectId != null) {
          const pub = await apiClient.post(`/api/projects/${projectId}/publish`, {});
          if (!pub.data.success) { setError(pub.data.message || 'Ошибка подачи на модерацию'); return; }
          toast.success('Проект отправлен на модерацию. После проверки он станет доступен другим пользователям.');
        } else if (['active', 'blocked'].includes(projectStatus)) {
          toast.success('Изменения отправлены на модерацию.');
        } else {
          toast.success('Изменения сохранены.');
        }
      } else {
        const res = await apiClient.post('/api/projects', body);
        if (!res.data.success) { setError(res.data.message || 'Ошибка создания'); return; }
        projectId = res.data.project.id;
        toast.success('Проект отправлен на модерацию. После проверки он станет доступен другим пользователям.');
      }
      // 🆕 26.docx: загрузка обложки и галереи через модерацию (автор → pending)
      if (projectId != null) {
        const uploads: { file: File; type: 'cover' | 'gallery' }[] = [
          ...(coverFile ? [{ file: coverFile, type: 'cover' as const }] : []),
          ...galleryFiles.map((file) => ({ file, type: 'gallery' as const })),
        ];
        let uploaded = 0;
        for (const u of uploads) {
          const fd = new FormData();
          fd.append('file', u.file);
          fd.append('type', u.type);
          try {
            const up = await apiClient.post(`/api/projects/${projectId}/images`, fd, {
              headers: { 'Content-Type': 'multipart/form-data' },
            });
            if (up.data.success) uploaded++;
          } catch (err) {
            const e = err as { response?: { data?: { message?: string } } };
            setError(e.response?.data?.message || 'Ошибка загрузки изображения');
            break;
          }
        }
        if (uploaded > 0) toast.success(`Изображения загружены (${uploaded}): отправлены на модерацию`);
      }
      navigate(`/projects/${projectId}`);
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Ошибка сервера');
    } finally { setBusy(false); }
  };

  const submit = async () => {
    setError('');
    if (!isEdit && projectsBlocked) return setError(blockReason || 'Вы заблокированы в модуле');
    if (title.trim().length < 3) return setError('Название: минимум 3 символа');
    if (description.trim().length < 20) return setError('Описание: минимум 20 символов');
    const goal = Number(goalAmount);
    if (!Number.isInteger(goal) || goal <= 0) return setError('Цель: целое число больше 0');
    if (!isSmart && goal > 50000) return setError('Тариф ФРИ: цель проекта до 50 000 ₽');
    if (!deadline) return setError('Укажите дедлайн сбора');
    if (!hasPledges) {
      for (const r of rewards) {
        if (!r.title.trim()) return setError('У каждой награды должно быть название');
        const min = Number(r.minContribution);
        if (!Number.isInteger(min) || min <= 0) return setError('Минимальный взнос награды: целое число больше 0');
      }
    }
    // Правка активного/заблокированного проекта — только после подтверждения
    if (isEdit && ['active', 'blocked'].includes(projectStatus)) {
      setConfirmOpen(true);
      return;
    }
    await doSave();
  };

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;

  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={onBack} className="text-slate-400 hover:text-white text-sm">← Назад</button>
        <h2 className="text-lg font-bold text-white font-display flex items-center gap-2">
          <Rocket className="w-5 h-5 text-amber-400" /> {isEdit ? 'Редактировать проект' : 'Новый проект'}
        </h2>
      </div>

      {!isEdit && projectsBlocked && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 text-sm text-red-300 space-y-2">
          <div className="flex items-center gap-2 font-medium"><Lock className="w-4 h-4" /> Создание проектов недоступно</div>
          {blockReason && <div className="text-xs">Причина: {blockReason}</div>}
          <button onClick={() => navigate('/support?subject=projects_complaint&module=projects')} className="text-xs underline underline-offset-2 hover:text-red-200 transition">
            Обратиться в техподдержку
          </button>
        </div>
      )}

      {!isSmart && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-xs text-amber-300 flex items-start gap-2">
          <Lock className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Тариф ФРИ: 1 активный проект, цель до 50 000 ₽.{' '}
            <button onClick={() => navigate('/rcb')} className="underline underline-offset-2 hover:text-amber-200">СМАРТ — без лимитов</button>
          </span>
        </div>
      )}

      {isEdit && ['active', 'blocked'].includes(projectStatus) && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-xs text-amber-300">
          После сохранения изменения проект будет отправлен на модерацию и временно станет недоступен другим пользователям.
        </div>
      )}

      <div>
        <label className={labelCls}>Название *</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Например: Мастерская настольных игр" className={inputCls} />
      </div>

      <div>
        <label className={labelCls}>Описание * (минимум 20 символов)</label>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={6} placeholder="Расскажите об идее: что создаёте, зачем, на что пойдут средства..." className={`${inputCls} resize-none`} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls}>Категория</label>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
            {CATEGORIES.map((c) => <option key={c.key} value={c.key} className="bg-dark-900">{c.label}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls}>Город</label>
          <select value={cityId} onChange={(e) => setCityId(e.target.value)} className={inputCls}>
            <option value="" className="bg-dark-900">Не указан</option>
            {cities.map((c) => <option key={c.id} value={c.id} className="bg-dark-900">{c.name}</option>)}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls}>Цель, ₽ *</label>
          <input type="number" min="1" step="100" value={goalAmount} onChange={(e) => setGoalAmount(e.target.value)} placeholder="50000" className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Дедлайн сбора *</label>
          <input type="date" min={tomorrow} value={deadline} onChange={(e) => setDeadline(e.target.value)} className={inputCls} />
        </div>
      </div>

      {/* Модель сбора */}
      <div className="glass rounded-xl p-4 border border-white/5 space-y-3">
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-sm text-slate-300">
            Гибкая цель
            <span className="block text-xs text-slate-500 mt-0.5">Выключено: «всё или ничего» — при недостижении цели взносы возвращаются. Включено: сбор сохраняется даже при недостижении цели.</span>
          </span>
          <button
            type="button"
            onClick={() => setFlexibleGoal(!flexibleGoal)}
            className={`w-11 h-6 rounded-full transition relative shrink-0 ${flexibleGoal ? 'bg-amber-600' : 'bg-white/15'}`}
            aria-label="Гибкая цель"
          >
            <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${flexibleGoal ? 'left-[22px]' : 'left-0.5'}`} />
          </button>
        </label>
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-sm text-slate-300">
            Бесплатный проект
            <span className="block text-xs text-slate-500 mt-0.5">Включено: поддержать может любой. Выключено: поддержка только для тарифа СМАРТ.</span>
          </span>
          <button
            type="button"
            onClick={() => setIsFree(!isFree)}
            className={`w-11 h-6 rounded-full transition relative shrink-0 ${isFree ? 'bg-amber-600' : 'bg-white/15'}`}
            aria-label="Бесплатный проект"
          >
            <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${isFree ? 'left-[22px]' : 'left-0.5'}`} />
          </button>
        </label>
      </div>

      {/* 🆕 26.docx: обложка + галерея с drag&drop и модерацией */}
      <div>
        <label className={labelCls}>Обложка (1 шт.)</label>
        <label className="block cursor-pointer">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver('cover'); }}
            onDragLeave={() => setDragOver(null)}
            onDrop={onDrop('cover')}
            className={`relative h-40 rounded-xl border border-dashed bg-white/5 overflow-hidden flex items-center justify-center transition ${dragOver === 'cover' ? 'border-amber-400 bg-amber-500/10' : 'border-white/15 hover:border-amber-500/40'}`}
          >
            {coverPreview ? (
              <img src={coverPreview} alt="Обложка" className="w-full h-full object-cover" />
            ) : (
              <span className="text-sm text-slate-500 flex items-center gap-2"><ImagePlus className="w-5 h-5" /> Перетащите фото или нажмите (JPG, PNG, WebP, до 5 МБ)</span>
            )}
            {coverFile && (
              <span className="absolute bottom-2 left-2 text-[10px] px-2 py-0.5 rounded-full border bg-amber-500/20 text-amber-300 border-amber-500/30">Будет отправлена на модерацию</span>
            )}
          </div>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onCoverChange} className="hidden" />
        </label>
      </div>

      <div>
        <label className={labelCls}>Галерея (до {MAX_GALLERY} фото)</label>
        <label className="block cursor-pointer">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver('gallery'); }}
            onDragLeave={() => setDragOver(null)}
            onDrop={onDrop('gallery')}
            className={`rounded-xl border border-dashed bg-white/5 p-3 transition ${dragOver === 'gallery' ? 'border-amber-400 bg-amber-500/10' : 'border-white/15 hover:border-amber-500/40'}`}
          >
            <div className="grid grid-cols-3 gap-2">
              {galleryFiles.map((file, idx) => (
                <div key={idx} className="relative h-24 rounded-lg overflow-hidden border border-white/10">
                  <img src={URL.createObjectURL(file)} alt={`Фото ${idx + 1}`} className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={(e) => { e.preventDefault(); setGalleryFiles((prev) => prev.filter((_, i) => i !== idx)); }}
                    className="absolute top-1 right-1 w-6 h-6 flex items-center justify-center rounded-full bg-black/60 text-white hover:bg-red-600 transition"
                    aria-label="Убрать фото"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {galleryFiles.length + existingImages.filter((i) => i.type === 'gallery' && i.status !== 'rejected').length < MAX_GALLERY && (
                <div className="h-24 rounded-lg border border-dashed border-white/15 flex items-center justify-center text-slate-500">
                  <ImagePlus className="w-5 h-5" />
                </div>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-2">Перетащите фото или нажмите для выбора. Изображения проходят модерацию.</p>
          </div>
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={onGalleryChange} className="hidden" />
        </label>
      </div>

      {/* Загруженные ранее изображения (режим редактирования) */}
      {isEdit && existingImages.length > 0 && (
        <div>
          <label className={labelCls}>Загруженные изображения</label>
          <div className="space-y-2">
            {existingImages.map((img) => {
              const st = IMAGE_STATUS[img.status] || IMAGE_STATUS.pending;
              return (
                <div key={img.id} className="flex items-center gap-3 bg-white/5 border border-white/10 rounded-lg p-2">
                  {img.status !== 'rejected' ? (
                    <img src={img.url} alt="" className="w-16 h-12 object-cover rounded" />
                  ) : (
                    <div className="w-16 h-12 rounded bg-white/5 flex items-center justify-center text-slate-600"><ImagePlus className="w-4 h-4" /></div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-xs text-slate-400">{img.type === 'cover' ? 'Обложка' : 'Галерея'}</div>
                    <span className={`inline-block text-[10px] px-2 py-0.5 rounded-full border mt-0.5 ${st.cls}`}>{st.label}</span>
                    {img.status === 'rejected' && img.rejectReason && (
                      <div className="text-xs text-red-400 mt-0.5">Причина: {img.rejectReason}</div>
                    )}
                  </div>
                  {img.status === 'rejected' && (
                    <label className="text-xs text-amber-400 hover:text-amber-300 cursor-pointer shrink-0 underline underline-offset-2">
                      Загрузить новую
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          if (img.type === 'cover') setCover(file);
                          else addGalleryFiles([file]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                  <button type="button" onClick={() => deleteExistingImage(img.id)} className="text-slate-500 hover:text-red-400 transition shrink-0" aria-label="Удалить изображение">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Награды */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-sm text-slate-400">Награды для спонсоров</label>
          {!hasPledges && (
            <button
              type="button"
              onClick={() => setRewards((prev) => [...prev, emptyReward()])}
              className="text-xs text-amber-400 hover:text-amber-300 transition flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Добавить
            </button>
          )}
        </div>
        {hasPledges && <p className="text-xs text-slate-500 mb-2">Награды нельзя менять после первых взносов.</p>}
        <div className="space-y-3">
          {rewards.map((r, idx) => (
            <div key={idx} className="glass rounded-xl p-3 border border-white/5 space-y-2">
              <div className="flex items-center gap-2">
                <input value={r.title} onChange={(e) => updateReward(idx, { title: e.target.value })} placeholder="Название награды *" className={inputCls} disabled={hasPledges} />
                {!hasPledges && (
                  <button type="button" onClick={() => setRewards((prev) => prev.filter((_, i) => i !== idx))} className="text-slate-500 hover:text-red-400 transition shrink-0" aria-label="Удалить награду">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              <input value={r.description} onChange={(e) => updateReward(idx, { description: e.target.value })} placeholder="Описание награды" className={inputCls} disabled={hasPledges} />
              <div className="grid grid-cols-3 gap-2">
                <input type="number" min="1" value={r.minContribution} onChange={(e) => updateReward(idx, { minContribution: e.target.value })} placeholder="Взнос от, ₽ *" className={inputCls} disabled={hasPledges} />
                <input type="number" min="1" value={r.quantity} onChange={(e) => updateReward(idx, { quantity: e.target.value })} placeholder="Кол-во (∞)" className={inputCls} disabled={hasPledges} />
                <input type="date" value={r.deliveryDate} onChange={(e) => updateReward(idx, { deliveryDate: e.target.value })} className={inputCls} title="Дата доставки" disabled={hasPledges} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {isEdit && projectStatus === 'draft' && (
        <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
          <input type="checkbox" checked={submitAfterSave} onChange={(e) => setSubmitAfterSave(e.target.checked)} className="w-4 h-4 accent-amber-500" />
          Отправить на модерацию после сохранения
        </label>
      )}

      {!isEdit && (
        <p className="text-xs text-slate-500">
          После создания проект будет отправлен на модерацию. После проверки он станет доступен другим пользователям.
        </p>
      )}

      {error && <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-red-400 text-sm">{error}</div>}

      <button
        onClick={submit}
        disabled={busy || (!isEdit && projectsBlocked)}
        className="w-full py-3.5 bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold rounded-xl disabled:opacity-50 hover:shadow-lg hover:shadow-amber-500/25 transition"
      >
        {busy ? 'Сохранение…' : isEdit ? 'Сохранить изменения' : 'Создать проект'}
      </button>

      {/* Модалка подтверждения правок активного проекта */}
      {confirmOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[100] p-4" onClick={() => setConfirmOpen(false)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl w-full max-w-md p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white font-display">Подтверждение изменений</h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              Изменения в проекте будут отправлены на модерацию, возможно в течение некоторого времени
              Ваш проект не будет доступен для других пользователей
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => { setConfirmOpen(false); doSave(); }}
                disabled={busy}
                className="flex-1 py-3 bg-gradient-to-r from-amber-600 to-orange-600 text-white font-bold rounded-xl disabled:opacity-50 transition"
              >
                Подтвердить изменения
              </button>
              <button onClick={() => setConfirmOpen(false)} className="px-4 py-3 bg-white/5 border border-white/10 text-slate-300 rounded-xl hover:bg-white/10 transition">
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
