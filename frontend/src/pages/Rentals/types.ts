export interface RentalListing {
  id: number;
  authorId: number;
  type: string;
  purpose: string;
  title: string;
  description: string | null;
  price: number;
  deposit: number | null;
  cityId: number;
  address: string;
  rooms: number | null;
  totalArea: number | null;
  floor: number | null;
  floorsTotal: number | null;
  amenities: string[];
  photos: string[];
  houseRules: string | null;
  status: string;
  isSmartOnly: boolean;
  views: number;
  isEditedByAdmin: boolean;
  createdAt: string;
  isFavorite?: boolean;
  city?: { name: string };
  author?: { id: number; rcbTariff: string };
}

export const TYPE_LABEL: Record<string, string> = {
  apartment: 'Квартира',
  room: 'Комната',
  coliving: 'Коливинг',
};

export const PURPOSE_LABEL: Record<string, string> = {
  rent_out: 'Сдам',
  rent_in: 'Сниму',
  coliving: 'Коливинг',
};

export const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  active: { label: 'Активно', cls: 'bg-green-500/20 text-green-400' },
  paused: { label: 'На паузе', cls: 'bg-yellow-500/20 text-yellow-400' },
  closed: { label: 'Сдано', cls: 'bg-cyan-500/20 text-cyan-400' },
  banned: { label: 'Заблокировано', cls: 'bg-red-500/20 text-red-400' },
  draft: { label: 'Черновик', cls: 'bg-slate-500/20 text-slate-400' },
};

export const AMENITIES: { key: string; label: string }[] = [
  { key: 'wifi', label: 'Wi-Fi' },
  { key: 'washing_machine', label: 'Стиральная машина' },
  { key: 'fridge', label: 'Холодильник' },
  { key: 'furniture', label: 'Мебель' },
  { key: 'kitchen', label: 'Кухня' },
  { key: 'parking', label: 'Парковка' },
  { key: 'elevator', label: 'Лифт' },
  { key: 'balcony', label: 'Балкон' },
  { key: 'air_conditioning', label: 'Кондиционер' },
  { key: 'pets_allowed', label: 'Можно с животными' },
];

export const amenityLabel = (key: string) => AMENITIES.find((a) => a.key === key)?.label || key;

export const fmtMoney = (n: number) => n.toLocaleString('ru-RU');
export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });