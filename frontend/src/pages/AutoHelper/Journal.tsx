import React, { useState, useEffect } from 'react';
import { getJournal, createRecord, getCars, generateServiceQR, revokeServiceQR, submitMileageCheck, updateRecord, deleteRecord, uploadRecordPhoto, getRecordPhotos, deleteRecordPhoto } from '../../api/auto';
import { apiClient } from '../../api/client';
import { CATEGORIES, getCategoryName } from './categories';
import { QRCodeSVG } from 'qrcode.react';
import Skeleton from '../../components/Skeleton';
import {
  Gauge, Key, BookOpen, Camera, Lock, Pencil, Trash2,
  Wrench, Clock, AlertTriangle, FileText
} from 'lucide-react';

interface JournalProps {
  selectedCarId: number | null;
  onCarChange: (carId: number | null) => void;
}

interface ServicePhoto {
  id: number;
  filename: string;
  size: number;
  createdAt: string;
}

interface JournalRecord {
  id: number;
  date: string;
  mileage: number;
  category: string;
  work: string;
  cost: number;
  comment: string;
  source?: string;
  photos?: ServicePhoto[];
}

interface LastMileageCheck {
  date: string;
  km: number;
}

interface NewPhoto {
  file: File;
  preview: string;
}

const LOCAL_CATEGORY_NAMES: { [key: string]: string } = {
  mileage: 'Ввод пробега',
  oil_engine: 'Масло двигателя + фильтр',
  oil_transmission: 'Масло в КПП',
  brake_fluid: 'Тормозная жидкость',
  antifreeze: 'Антифриз',
  ac_recharge: 'Кондиционер',
  osago: 'ОСАГО',
  tires: 'Шиномонтаж',
  battery: 'Аккумулятор',
  spark_plugs: 'Свечи зажигания',
  air_filter: 'Воздушный фильтр',
  cabin_filter: 'Салонный фильтр',
  fuel_filter: 'Топливный фильтр',
  brake_pads: 'Тормозные колодки',
  timing_belt: 'Ремень ГРМ',
  to: 'Регламентное ТО'
};

const getCategoryDisplayName = (key: string): string => {
  const fromCategories = getCategoryName(key);
  if (fromCategories && fromCategories !== key) return fromCategories;
  return LOCAL_CATEGORY_NAMES[key] || key;
};

const PHOTO_MAX_PER_RECORD = 3;

const Journal: React.FC<JournalProps> = ({ selectedCarId, onCarChange }) => {
  const [cars, setCars] = useState<any[]>([]);
  const [records, setRecords] = useState<JournalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showQRModal, setShowQRModal] = useState(false);
  const [qrToken, setQrToken] = useState('');
  const [qrCarInfo, setQrCarInfo] = useState<any>(null);
  const [qrGenerating, setQrGenerating] = useState(false);
  const [lastMileageCheck, setLastMileageCheck] = useState<LastMileageCheck | null>(null);
  const [mileageInput, setMileageInput] = useState('');
  const [mileageSaving, setMileageSaving] = useState(false);
  const [showMileageError, setShowMileageError] = useState(false);
  const [lastRecordedMileage, setLastRecordedMileage] = useState(0);
  const [editingRecord, setEditingRecord] = useState<JournalRecord | null>(null);
  const [editForm, setEditForm] = useState({
    date: '',
    mileage: '',
    category: 'to',
    work: '',
    cost: '',
    comment: ''
  });

  const [canUsePhotos, setCanUsePhotos] = useState(false);
  const [editPhotos, setEditPhotos] = useState<ServicePhoto[]>([]);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [viewingPhoto, setViewingPhoto] = useState<string | null>(null);
  const [newPhotos, setNewPhotos] = useState<NewPhoto[]>([]);
  const [savingWithPhotos, setSavingWithPhotos] = useState(false);

  useEffect(() => {
    apiClient.get('/api/auth/me').then(res => {
      if (res.data.success) {
        const u = res.data.user;
        setCanUsePhotos(u.rcbTariff === 'smart' || !!u.subscriptionPaid);
      }
    }).catch(() => {});
  }, []);

  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    mileage: '',
    category: 'to',
    work: '',
    cost: '',
    comment: ''
  });

  useEffect(() => {
    loadData();
  }, [selectedCarId]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [carsRes, journalRes] = await Promise.all([
        getCars(),
        selectedCarId ? getJournal(selectedCarId) : Promise.resolve({ records: [] })
      ]);
      setCars(carsRes.cars || []);
      setRecords(journalRes.records || []);

      if (selectedCarId) {
        const mileageData = await (await import('../../api/auto')).getMileageChecks(selectedCarId);
        const checks = mileageData.checks || [];
        if (checks.length > 0) {
          const lastCheck = checks[checks.length - 1];
          setLastMileageCheck({
            date: lastCheck.checkDate,
            km: lastCheck.km
          });
        } else {
          setLastMileageCheck(null);
        }
      }

      if (!selectedCarId && carsRes.cars?.length > 0) {
        onCarChange(carsRes.cars[0].id);
      }
    } catch (err) {
      console.error('Ошибка загрузки журнала:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenModal = () => {
    const car = cars.find(c => c.id === selectedCarId);
    setFormData({
      date: new Date().toISOString().split('T')[0],
      mileage: String(car?.mileage || ''),
      category: 'to',
      work: '',
      cost: '',
      comment: ''
    });
    newPhotos.forEach(p => URL.revokeObjectURL(p.preview));
    setNewPhotos([]);
    setIsModalOpen(true);
  };

  const handleNewPhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      alert('Только JPG или PNG');
      e.target.value = '';
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      alert('Максимум 2 МБ');
      e.target.value = '';
      return;
    }
    if (newPhotos.length >= PHOTO_MAX_PER_RECORD) {
      alert(`Максимум ${PHOTO_MAX_PER_RECORD} фото на запись`);
      e.target.value = '';
      return;
    }
    const preview = URL.createObjectURL(file);
    setNewPhotos(prev => [...prev, { file, preview }]);
    e.target.value = '';
  };

  const handleNewPhotoRemove = (index: number) => {
    setNewPhotos(prev => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.preview);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCarId) return alert('Выберите автомобиль');
    setSavingWithPhotos(true);
    try {
      const res = await createRecord({
        carId: selectedCarId,
        ...formData,
        mileage: Number(formData.mileage),
        cost: Number(formData.cost) || 0
      });

      const newRecordId = res?.record?.id;
      if (newRecordId && newPhotos.length > 0) {
        let uploaded = 0;
        let failed = 0;
        for (const p of newPhotos) {
          try {
            await uploadRecordPhoto(newRecordId, p.file);
            uploaded++;
          } catch (err: any) {
            failed++;
            console.error('Ошибка загрузки фото:', err);
          }
        }
        if (failed > 0) {
          alert(`Запись сохранена, но ${failed} фото не загружены: ${uploaded} из ${newPhotos.length} успешно.`);
        }
      }

      newPhotos.forEach(p => URL.revokeObjectURL(p.preview));
      setNewPhotos([]);
      setIsModalOpen(false);
      loadData();
    } catch (err) {
      alert('Ошибка сохранения записи');
    } finally {
      setSavingWithPhotos(false);
    }
  };

  const handleMileageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCarId || !mileageInput) return;
    setMileageSaving(true);
    try {
      await submitMileageCheck(selectedCarId, Number(mileageInput));
      await createRecord({
        carId: selectedCarId,
        category: 'mileage',
        date: new Date().toISOString().split('T')[0],
        mileage: Number(mileageInput),
        work: `Ввод пробега: ${Number(mileageInput).toLocaleString('ru-RU')} км`,
        cost: 0,
        comment: ''
      });
      setMileageInput('');
      await loadData();
    } catch (err: any) {
      if (err.response?.data?.code === 'MILEAGE_DECREASED') {
        setLastRecordedMileage(err.response.data.lastMileage);
        setShowMileageError(true);
      } else {
        alert(err.response?.data?.message || 'Ошибка сохранения пробега');
      }
    } finally {
      setMileageSaving(false);
    }
  };

  const handleEditClick = (record: JournalRecord) => {
    setEditingRecord(record);
    setEditForm({
      date: record.date,
      mileage: String(record.mileage),
      category: record.category,
      work: record.work,
      cost: String(record.cost),
      comment: record.comment || ''
    });
    setEditPhotos(record.photos || []);
    getRecordPhotos(record.id).then(res => setEditPhotos(res.photos || [])).catch(() => {});
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingRecord) return;
    setPhotoUploading(true);
    try {
      await uploadRecordPhoto(editingRecord.id, file);
      const res = await getRecordPhotos(editingRecord.id);
      setEditPhotos(res.photos || []);
      loadData();
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      alert(e.response?.data?.message || 'Ошибка загрузки фото');
    } finally {
      setPhotoUploading(false);
      e.target.value = '';
    }
  };

  const handlePhotoDelete = async (photoId: number) => {
    if (!editingRecord) return;
    try {
      await deleteRecordPhoto(photoId);
      setEditPhotos(prev => prev.filter(p => p.id !== photoId));
      loadData();
    } catch {
      alert('Ошибка удаления фото');
    }
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    try {
      await updateRecord(editingRecord.id, {
        ...editForm,
        mileage: Number(editForm.mileage),
        cost: Number(editForm.cost) || 0
      });
      setEditingRecord(null);
      await loadData();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Ошибка сохранения');
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('Удалить эту запись? Это действие нельзя отменить.')) return;
    try {
      await deleteRecord(id);
      await loadData();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Ошибка удаления');
    }
  };

  const handleGenerateQR = async () => {
    if (!selectedCarId) return;
    setQrGenerating(true);
    try {
      const res = await generateServiceQR(selectedCarId);
      if (res.success) {
        setQrToken(res.token);
        setQrCarInfo(res.carInfo);
        setShowQRModal(true);
      }
    } catch (err) {
      alert('Ошибка генерации QR-кода');
    } finally {
      setQrGenerating(false);
    }
  };

  const handleRevokeQR = async () => {
    if (!qrToken) return;
    try {
      await revokeServiceQR(qrToken);
      setShowQRModal(false);
      setQrToken('');
      setQrCarInfo(null);
    } catch (err) {
      alert('Ошибка отмены доступа');
    }
  };

  const inputClass = "w-full px-3 py-2.5 bg-slate-800/50 border border-white/10 text-gray-100 rounded-lg focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500 outline-none transition-all placeholder-gray-500";

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <Skeleton variant="text" width="140px" />
          <Skeleton variant="button" width="140px" />
        </div>
        <Skeleton variant="rect" height="80px" />
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} variant="card" height="100px" />
        ))}
      </div>
    );
  }

  if (cars.length === 0) {
    return (
      <div className="text-center py-10 bg-slate-900/60 backdrop-blur-md border border-white/10 rounded-xl p-6">
        <p className="text-gray-400 mb-4">Сначала добавьте автомобиль во вкладке "Авто"</p>
        <button onClick={() => onCarChange(null)} className="px-4 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg hover:shadow-lg hover:shadow-cyan-500/25 transition-all">
          Перейти к авто
        </button>
      </div>
    );
  }

  const currentCar = cars.find(c => c.id === selectedCarId);
  const today = new Date().toISOString().split('T')[0];

  return (
    <div className="space-y-4">
      <div className="bg-gradient-to-br from-cyan-500/10 to-purple-500/10 border border-cyan-500/30 rounded-2xl p-5 sticky top-2 z-10 backdrop-blur-md">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold text-gray-100 flex items-center gap-2">
            <Gauge className="w-5 h-5 text-cyan-400" />
            Ввод пробега
          </h3>
          {lastMileageCheck && (
            <span className="text-xs text-gray-400">
              Последний: <span className="text-cyan-400 font-bold">{lastMileageCheck.km.toLocaleString('ru-RU')} км</span> ({new Date(lastMileageCheck.date).toLocaleDateString('ru-RU')})
            </span>
          )}
        </div>
        <form onSubmit={handleMileageSubmit} className="flex flex-col sm:flex-row gap-2">
          <input
            type="date"
            value={today}
            readOnly
            className="px-3 py-2.5 bg-slate-800/30 border border-white/10 text-gray-400 rounded-lg text-sm sm:w-36 cursor-not-allowed"
          />
          <input
            type="number"
            required
            value={mileageInput}
            onChange={(e) => setMileageInput(e.target.value)}
            placeholder={`Текущий пробег (было: ${currentCar?.mileage?.toLocaleString('ru-RU') || 0} км)`}
            min={lastMileageCheck?.km || 0}
            className={inputClass + " flex-1"}
          />
          <button
            type="submit"
            disabled={mileageSaving || !mileageInput}
            className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-medium hover:shadow-lg hover:shadow-cyan-500/25 transition-all disabled:opacity-50 whitespace-nowrap"
          >
            {mileageSaving ? '...' : 'Сохранить'}
          </button>
        </form>
      </div>

      <div className="flex justify-between items-center">
        <h2 className="text-lg font-bold text-gray-100">Журнал обслуживания</h2>
        <button
          onClick={handleOpenModal}
          className="px-4 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg hover:shadow-lg hover:shadow-cyan-500/25 transition-all text-sm font-medium"
        >
          + Добавить запись
        </button>
      </div>

      <button
        onClick={handleGenerateQR}
        disabled={qrGenerating}
        className="w-full bg-gradient-to-r from-purple-500/20 to-cyan-500/20 border border-purple-500/30 rounded-xl p-4 text-left hover:shadow-lg hover:shadow-purple-500/10 transition-all disabled:opacity-50"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-purple-300 flex items-center gap-2">
              <Key className="w-5 h-5" />
              Показать QR-код для мастера
            </h3>
            <p className="text-xs text-purple-400/80 mt-1">
              Действителен 1 час. Мастер на СТО сможет внести данные о ТО.
            </p>
          </div>
          <span className="px-4 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg text-sm font-medium">
            {qrGenerating ? 'Генерация...' : 'Показать'}
          </span>
        </div>
      </button>

      {records.length === 0 ? (
        <div className="bg-slate-900/60 backdrop-blur-md border border-white/10 rounded-xl p-6 text-center">
          <BookOpen className="w-12 h-12 mx-auto mb-2 text-gray-400" />
          <p className="text-gray-100 font-medium mb-2">Записей пока нет</p>
          <p className="text-sm text-gray-400 mb-4">
            <FileText className="w-4 h-4 inline mr-1" />
            <strong>Совет:</strong> Вы можете добавлять записи задним числом. Просто укажите прошлую дату и пробег, чтобы перенести историю обслуживания из вашего блокнота.
          </p>
          <button
            onClick={handleOpenModal}
            className="px-4 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg hover:shadow-lg hover:shadow-cyan-500/25 transition-all text-sm font-medium"
          >
            Добавить первую запись
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {records.map(rec => (
            <div key={rec.id} className="bg-slate-900/60 backdrop-blur-md rounded-xl p-4 border border-white/10 hover:border-cyan-500/30 transition-all duration-300">
              <div className="flex justify-between items-start mb-1 gap-2">
                <span className="font-bold text-gray-100 flex-1">{getCategoryDisplayName(rec.category)}</span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleEditClick(rec)}
                    className="p-1.5 text-yellow-400 hover:bg-yellow-500/20 rounded-lg transition"
                    title="Редактировать"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(rec.id)}
                    className="p-1.5 text-red-400 hover:bg-red-500/20 rounded-lg transition"
                    title="Удалить"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="text-sm text-gray-400 mb-1">
                {new Date(rec.date).toLocaleDateString('ru-RU')} • {rec.mileage.toLocaleString('ru-RU')} км
              </div>
              {rec.work && <div className="text-sm text-gray-300">{rec.work}</div>}
              {rec.comment && <div className="text-xs text-gray-500 mt-1 italic">"{rec.comment}"</div>}
              {rec.source === 'service_master' && (
                <div className="mt-2 pt-2 border-t border-white/5 flex items-center gap-2">
                  <span className="text-xs bg-purple-500/20 text-purple-300 px-2 py-0.5 rounded-full border border-purple-500/30 flex items-center gap-1">
                    <Wrench className="w-3 h-3" />
                    Внесено мастером
                  </span>
                </div>
              )}
              {rec.photos && rec.photos.length > 0 && (
                <div className="flex gap-2 mt-2">
                  {rec.photos.map(p => (
                    <img key={p.id} src={`/uploads/${p.filename}`} alt="Фото записи" onClick={() => setViewingPhoto(p.filename)}
                      className="w-14 h-14 object-cover rounded-lg border border-white/10 cursor-pointer hover:border-cyan-500/50 transition" />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Модалка СОЗДАНИЯ */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
          <div className="bg-slate-900 border border-white/10 rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="p-4 border-b border-white/10 flex justify-between items-center sticky top-0 bg-slate-900 z-10">
              <h3 className="font-bold text-gray-100">Новая запись</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-gray-400 hover:text-white text-xl transition-colors">&times;</button>
            </div>
            <form onSubmit={handleSave} className="p-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Дата обслуживания</label>
                  <input required type="date" className={inputClass} value={formData.date} onChange={e => setFormData({ ...formData, date: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Пробег (км)</label>
                  <input required type="number" className={inputClass} value={formData.mileage} onChange={e => setFormData({ ...formData, mileage: e.target.value })} placeholder="Напр. 195000" />
                  <p className="text-[10px] text-gray-500 mt-1">Укажите пробег из блокнота на эту дату</p>
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Категория</label>
                <select className={inputClass} value={formData.category} onChange={e => setFormData({ ...formData, category: e.target.value })}>
                  {CATEGORIES.map(c => <option key={c.key} value={c.key} className="bg-slate-800">{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Выполненные работы</label>
                <textarea required rows={2} className={inputClass} value={formData.work} onChange={e => setFormData({ ...formData, work: e.target.value })} placeholder="Например: Замена масла и фильтра" />
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Стоимость (₽)</label>
                <input type="number" className={inputClass} value={formData.cost} onChange={e => setFormData({ ...formData, cost: e.target.value })} placeholder="0" />
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Комментарий (необязательно)</label>
                <input className={inputClass} value={formData.comment} onChange={e => setFormData({ ...formData, comment: e.target.value })} placeholder="Например: Масло Shell 5W-30" />
              </div>

              <div className="pt-3 border-t border-white/5">
                <label className="text-xs text-gray-400 mb-2 block">
                  <Camera className="w-4 h-4 inline mr-1" />
                  Фото (до {PHOTO_MAX_PER_RECORD} шт){!canUsePhotos && ' — доступно в СМАРТ или по абонплате'}
                </label>
                <div className="flex gap-2 flex-wrap items-center">
                  {newPhotos.map((p, i) => (
                    <div key={i} className="relative">
                      <img src={p.preview} alt="Превью"
                        className="w-16 h-16 object-cover rounded-lg border border-white/10" />
                      <button type="button" onClick={() => handleNewPhotoRemove(i)}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-red-500 text-white rounded-full text-xs flex items-center justify-center hover:bg-red-600">×</button>
                    </div>
                  ))}
                  {canUsePhotos && newPhotos.length < PHOTO_MAX_PER_RECORD && (
                    <label className="w-16 h-16 flex items-center justify-center rounded-lg border border-dashed border-white/20 cursor-pointer hover:border-cyan-500/50 transition" title="Добавить фото">
                      <Camera className="w-6 h-6 text-gray-400" />
                      <input type="file" accept="image/jpeg,image/png" className="hidden" onChange={handleNewPhotoSelect} />
                    </label>
                  )}
                  {!canUsePhotos && (
                    <div className="w-16 h-16 flex items-center justify-center rounded-lg border border-dashed border-white/10 opacity-40" title="Требует тарифа">
                      <Lock className="w-6 h-6 text-gray-400" />
                    </div>
                  )}
                </div>
              </div>

              <button type="submit" disabled={savingWithPhotos} className="w-full py-2.5 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-medium hover:shadow-lg hover:shadow-cyan-500/25 transition-all mt-2 disabled:opacity-50">
                {savingWithPhotos ? 'Сохранение...' : 'Сохранить запись'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Модалка РЕДАКТИРОВАНИЯ */}
      {editingRecord && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
          <div className="bg-slate-900 border border-white/10 rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="p-4 border-b border-white/10 flex justify-between items-center sticky top-0 bg-slate-900 z-10">
              <h3 className="font-bold text-gray-100">Редактирование записи</h3>
              <button onClick={() => setEditingRecord(null)} className="text-gray-400 hover:text-white text-xl transition-colors">&times;</button>
            </div>
            <form onSubmit={handleEditSave} className="p-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Дата</label>
                  <input required type="date" className={inputClass} value={editForm.date} onChange={e => setEditForm({ ...editForm, date: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Пробег (км)</label>
                  <input required type="number" className={inputClass} value={editForm.mileage} onChange={e => setEditForm({ ...editForm, mileage: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Категория</label>
                <select className={inputClass} value={editForm.category} onChange={e => setEditForm({ ...editForm, category: e.target.value })}>
                  {CATEGORIES.map(c => <option key={c.key} value={c.key} className="bg-slate-800">{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Выполненные работы</label>
                <textarea required rows={2} className={inputClass} value={editForm.work} onChange={e => setEditForm({ ...editForm, work: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Стоимость (₽)</label>
                <input type="number" className={inputClass} value={editForm.cost} onChange={e => setEditForm({ ...editForm, cost: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Комментарий</label>
                <input className={inputClass} value={editForm.comment} onChange={e => setEditForm({ ...editForm, comment: e.target.value })} />
              </div>
              <div className="pt-3 border-t border-white/5">
                <label className="text-xs text-gray-400 mb-2 block">
                  <Camera className="w-4 h-4 inline mr-1" />
                  Фото (до {PHOTO_MAX_PER_RECORD} шт){!canUsePhotos && ' — доступно в СМАРТ или по абонплате'}
                </label>
                <div className="flex gap-2 flex-wrap items-center">
                  {editPhotos.map(p => (
                    <div key={p.id} className="relative">
                      <img src={`/uploads/${p.filename}`} alt="Фото" onClick={() => setViewingPhoto(p.filename)}
                        className="w-16 h-16 object-cover rounded-lg border border-white/10 cursor-pointer hover:border-cyan-500/50 transition" />
                      <button type="button" onClick={() => handlePhotoDelete(p.id)}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-red-500 text-white rounded-full text-xs flex items-center justify-center hover:bg-red-600">×</button>
                    </div>
                  ))}
                  {canUsePhotos && editPhotos.length < PHOTO_MAX_PER_RECORD && (
                    <label className="w-16 h-16 flex items-center justify-center rounded-lg border border-dashed border-white/20 cursor-pointer hover:border-cyan-500/50 transition" title="Добавить фото">
                      {photoUploading ? <Clock className="w-6 h-6 text-gray-400 animate-pulse" /> : <Camera className="w-6 h-6 text-gray-400" />}
                      <input type="file" accept="image/jpeg,image/png" className="hidden" onChange={handlePhotoUpload} disabled={photoUploading} />
                    </label>
                  )}
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setEditingRecord(null)} className="flex-1 py-2.5 bg-white/5 text-gray-300 rounded-lg font-medium hover:bg-white/10 transition border border-white/10">
                  Отмена
                </button>
                <button type="submit" className="flex-1 py-2.5 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-medium hover:shadow-lg hover:shadow-cyan-500/25 transition-all">
                  Сохранить
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showQRModal && qrToken && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
          <div className="bg-slate-900 border border-white/10 rounded-2xl shadow-2xl w-full max-w-sm p-6 text-center">
            <h3 className="text-lg font-bold text-gray-100 mb-2">QR-код для мастера</h3>
            {qrCarInfo && (
              <p className="text-sm text-gray-400 mb-4">
                {qrCarInfo.marka} {qrCarInfo.model} {qrCarInfo.gosnomer}
              </p>
            )}
            <div className="bg-white p-4 rounded-xl inline-block mb-4">
              <QRCodeSVG value={qrToken} size={200} level="H" />
            </div>
            <p className="text-xs text-yellow-400 mb-6 flex items-center justify-center gap-1">
              <Clock className="w-3 h-3" />
              Действителен 1 час. Не закрывайте это окно до завершения работ.
            </p>
            <button
              onClick={handleRevokeQR}
              className="w-full py-2.5 bg-red-500/20 text-red-400 border border-red-500/30 rounded-lg font-medium hover:bg-red-500/30 transition-all"
            >
              Отменить доступ
            </button>
            <button
              onClick={() => setShowQRModal(false)}
              className="w-full py-2 text-sm text-gray-500 hover:text-gray-300 transition mt-2"
            >
              Закрыть
            </button>
          </div>
        </div>
      )}

      {showMileageError && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
          <div className="bg-slate-900 border border-white/10 rounded-2xl shadow-2xl w-full max-w-sm p-6 text-center">
            <AlertTriangle className="w-12 h-12 mx-auto mb-4 text-yellow-400" />
            <h3 className="text-lg font-bold text-gray-100 mb-2">Пробег уменьшился</h3>
            <p className="text-sm text-gray-400 mb-6">
              Последний зафиксированный пробег: <span className="text-cyan-400 font-bold">{lastRecordedMileage} км</span>.<br />
              Новый пробег не может быть меньше предыдущего.
            </p>
            <button
              onClick={() => setShowMileageError(false)}
              className="w-full py-2.5 bg-gradient-to-r from-purple-600 to-cyan-600 text-white rounded-lg font-medium hover:shadow-lg hover:shadow-cyan-500/25 transition-all"
            >
              Понятно
            </button>
          </div>
        </div>
      )}

      {viewingPhoto && (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-sm flex items-center justify-center z-[60] p-4" onClick={() => setViewingPhoto(null)}>
          <button className="absolute top-4 right-4 text-white text-3xl hover:text-gray-300" onClick={() => setViewingPhoto(null)}>&times;</button>
          <img src={`/uploads/${viewingPhoto}`} alt="Фото записи" className="max-w-full max-h-[90vh] object-contain rounded-lg" onClick={e => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
};

export default Journal;