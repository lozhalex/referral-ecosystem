import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../api/client';
import { useToast } from '../../hooks/useToast';
import {
  Key, Heart, Copy, ChevronLeft, ChevronRight, Star, Eye, Pencil, MapPin, Headset,
} from 'lucide-react';
import { RentalListing, TYPE_LABEL, PURPOSE_LABEL, amenityLabel, fmtMoney, fmtDate } from './types';

interface Landlord {
  id: number;
  registeredAt: string;
  rating: number | null;
  reviewsCount: number;
  reviews: { id: number; rating: number; comment: string | null; role: string; createdAt: string }[];
}

export default function ListingDetail({ listingId }: { listingId: number }) {
  const navigate = useNavigate();
  const { success, error: showError } = useToast();
  const [listing, setListing] = useState<RentalListing | null>(null);
  const [landlord, setLandlord] = useState<Landlord | null>(null);
  const [canContact, setCanContact] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [photoIdx, setPhotoIdx] = useState(0);

  const [phone, setPhone] = useState<string | null>(null);
  const [contactMessage, setContactMessage] = useState('');
  const [contactShown, setContactShown] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiClient.get(`/api/rentals/${listingId}`);
      if (res.data.success) {
        setListing(res.data.listing);
        setLandlord(res.data.landlord);
        setCanContact(res.data.canContact);
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      setError(e.response?.data?.message || 'Объявление не найдено');
    } finally {
      setLoading(false);
    }
  }, [listingId]);

  useEffect(() => { load(); }, [load]);

  const toggleFavorite = async () => {
    if (!listing) return;
    try {
      const res = await apiClient.post(`/api/rentals/favorites/${listing.id}`, {});
      if (res.data.success) {
        setListing({ ...listing, isFavorite: res.data.favorited });
        success(res.data.favorited ? 'Добавлено в избранное' : 'Убрано из избранного');
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      showError(e.response?.data?.message || 'Ошибка избранного');
    }
  };

  const showContact = async () => {
    if (!canContact) { navigate('/rcb'); return; }
    try {
      const res = await apiClient.get(`/api/rentals/${listingId}/contact`);
      if (res.data.success) {
        setContactShown(true);
        setPhone(res.data.phone || null);
        setContactMessage(res.data.message || '');
      }
    } catch (err) {
      const e = err as { response?: { data?: { message?: string } } };
      showError(e.response?.data?.message || 'Ошибка получения контакта');
    }
  };

  const copyPhone = () => {
    if (!phone) return;
    navigator.clipboard.writeText(phone)
      .then(() => success(`Скопировано: ${phone}`))
      .catch(() => showError('Не удалось скопировать'));
  };

  if (loading) return <div className="text-center text-slate-400 py-10">Загрузка...</div>;
  if (!listing) return (
    <div className="text-center py-10 space-y-4">
      <p className="text-red-400 text-sm">{error}</p>
      <button onClick={() => navigate('/rentals/list')} className="px-4 py-2 bg-white/10 text-slate-300 rounded-lg text-sm">← К объявлениям</button>
    </div>
  );

  const photos = listing.photos;

  return (
    <div className="space-y-4">
      <button onClick={() => navigate('/rentals/list')} className="text-slate-400 hover:text-white text-sm">← Объявления</button>

      {/* Слайдер фото */}
      <div className={`glass rounded-xl border overflow-hidden ${listing.type === 'coliving' ? 'border-teal-500/40' : 'border-white/5'}`}>
        <div className="relative h-64 bg-gradient-to-br from-teal-500/20 to-cyan-600/20">
          {photos.length > 0 ? (
            <img src={photos[photoIdx]} alt={listing.title} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center"><Key className="w-14 h-14 text-teal-400/50" /></div>
          )}
          {photos.length > 1 && (
            <>
              <button onClick={() => setPhotoIdx((i) => (i - 1 + photos.length) % photos.length)} className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/70 transition" aria-label="Предыдущее фото">
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button onClick={() => setPhotoIdx((i) => (i + 1) % photos.length)} className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/70 transition" aria-label="Следующее фото">
                <ChevronRight className="w-5 h-5" />
              </button>
              <span className="absolute bottom-2 right-2 text-xs bg-black/60 text-white px-2 py-1 rounded-full">{photoIdx + 1} / {photos.length}</span>
            </>
          )}
        </div>

        <div className="p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-bold text-white font-display">{listing.title}</h2>
                {listing.isEditedByAdmin && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-500/20 text-slate-400 border border-white/10 flex items-center gap-0.5" title="Отредактировано администратором">
                    <Pencil className="w-2.5 h-2.5" /> редакт.
                  </span>
                )}
              </div>
              <div className="text-sm text-slate-400 mt-1 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" /> {listing.city?.name}, {listing.address}
              </div>
            </div>
            <button onClick={toggleFavorite} className={`shrink-0 transition ${listing.isFavorite ? 'text-red-400' : 'text-slate-500 hover:text-red-400'}`} title="Избранное">
              <Heart className={`w-6 h-6 ${listing.isFavorite ? 'fill-current' : ''}`} />
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-2xl font-bold text-teal-300">{fmtMoney(listing.price)} ₽<span className="text-sm text-slate-500 font-normal">/мес</span></span>
            {listing.deposit != null && listing.deposit > 0 && <span className="text-sm text-slate-400">залог {fmtMoney(listing.deposit)} ₽</span>}
          </div>

          <div className="flex items-center gap-2 flex-wrap text-xs">
            <span className={`px-2 py-1 rounded-full ${listing.type === 'coliving' ? 'bg-teal-500/20 text-teal-300 border border-teal-500/30' : 'bg-white/5 text-slate-400 border border-white/10'}`}>{TYPE_LABEL[listing.type]}</span>
            <span className="px-2 py-1 rounded-full bg-white/5 text-slate-400 border border-white/10">{PURPOSE_LABEL[listing.purpose]}</span>
            {listing.rooms != null && <span className="px-2 py-1 rounded-full bg-white/5 text-slate-400 border border-white/10">{listing.rooms} комн.</span>}
            {listing.totalArea != null && <span className="px-2 py-1 rounded-full bg-white/5 text-slate-400 border border-white/10">{listing.totalArea} м²</span>}
            {listing.floor != null && <span className="px-2 py-1 rounded-full bg-white/5 text-slate-400 border border-white/10">этаж {listing.floor}{listing.floorsTotal ? `/${listing.floorsTotal}` : ''}</span>}
            <span className="px-2 py-1 rounded-full bg-white/5 text-slate-500 border border-white/10 flex items-center gap-1"><Eye className="w-3 h-3" /> {listing.views}</span>
          </div>

          {listing.description && <p className="text-sm text-slate-300 whitespace-pre-wrap leading-relaxed">{listing.description}</p>}

          {listing.amenities.length > 0 && (
            <div>
              <h3 className="text-sm font-bold text-white mb-2">Удобства</h3>
              <div className="flex flex-wrap gap-1.5">
                {listing.amenities.map((a) => (
                  <span key={a} className="text-xs px-2 py-1 rounded-full bg-teal-500/10 text-teal-300 border border-teal-500/20">{amenityLabel(a)}</span>
                ))}
              </div>
            </div>
          )}

          {listing.houseRules && (
            <div className="bg-white/5 border border-white/10 rounded-lg p-3">
              <h3 className="text-sm font-bold text-white mb-1">Правила дома</h3>
              <p className="text-sm text-slate-400 whitespace-pre-wrap">{listing.houseRules}</p>
            </div>
          )}
        </div>
      </div>

      {/* Профиль арендодателя: без телефона */}
      {landlord && (
        <div className="glass rounded-xl p-5 border border-white/5 space-y-3">
          <h3 className="text-sm font-bold text-white">Арендодатель</h3>
          <div className="flex items-center gap-4 text-sm">
            <span className="flex items-center gap-1 text-yellow-400">
              <Star className="w-4 h-4 fill-current" />
              {landlord.rating != null ? landlord.rating.toFixed(1) : 'нет оценок'}
            </span>
            <span className="text-slate-400">Отзывов: {landlord.reviewsCount}</span>
            <span className="text-slate-500 text-xs">В системе с {fmtDate(landlord.registeredAt)}</span>
          </div>
          {landlord.reviews.length > 0 && (
            <div className="space-y-2">
              {landlord.reviews.slice(0, 5).map((r) => (
                <div key={r.id} className="bg-white/5 border border-white/10 rounded-lg p-2.5 text-sm">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="text-yellow-400">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span>
                    <span>{r.role === 'landlord' ? 'оценка арендодателя' : 'оценка арендатора'} · {fmtDate(r.createdAt)}</span>
                  </div>
                  {r.comment && <p className="text-slate-300 mt-1">{r.comment}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Контакт (Вариант А) */}
      {!contactShown ? (
        <button
          onClick={showContact}
          className="w-full py-4 bg-gradient-to-r from-teal-600 to-cyan-600 text-white font-bold rounded-xl hover:shadow-lg transition"
        >
          {canContact ? 'Показать телефон' : 'Получить контакт (ФРИ/СМАРТ)'}
        </button>
      ) : phone ? (
        <div className="glass rounded-xl p-4 border border-teal-500/30 flex items-center justify-between gap-3">
          <span className="text-lg text-white font-mono">{phone}</span>
          <button onClick={copyPhone} className="px-4 py-2 bg-teal-500/20 text-teal-300 border border-teal-500/30 rounded-lg text-sm font-medium hover:bg-teal-500/30 transition flex items-center gap-1.5">
            <Copy className="w-4 h-4" /> Копировать
          </button>
        </div>
      ) : (
        <div className="glass rounded-xl p-4 border border-white/10 text-center space-y-2">
          <p className="text-sm text-slate-400">{contactMessage}</p>
          <button onClick={() => navigate('/support')} className="px-4 py-2 bg-white/10 text-slate-300 rounded-lg text-sm hover:bg-white/20 transition inline-flex items-center gap-1.5">
            <Headset className="w-4 h-4" /> Написать в ТП
          </button>
        </div>
      )}
    </div>
  );
}