export interface ProjectAuthor { id: number; phone: string }
export interface ProjectCity { id: number; name: string }

export interface Reward {
  id: number;
  projectId: number;
  title: string;
  description: string | null;
  minContribution: number;
  quantity: number | null;
  claimed: number;
  deliveryDate: string | null;
}

export interface ProjectListItem {
  id: number;
  authorId: number;
  title: string;
  description: string;
  category: string;
  goalAmount: number;
  currentAmount: number;
  deadline: string;
  flexibleGoal: boolean;
  status: string;
  cityId: number | null;
  coverImage: string | null;
  isFree: boolean;
  moderationReason: string | null;
  blockedReason: string | null;
  blockedAt: string | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author?: ProjectAuthor;
  city?: ProjectCity | null;
  backersCount: number;
  partnersCount: number;
  updatesCount: number;
  popularity: number;
}

export interface ProjectMessageItem {
  id: number;
  projectId: number;
  project?: { id: number; title: string };
  text: string;
  isRead: boolean;
  createdAt: string;
  fromUserId: number;
  toUserId: number;
  from: ProjectAuthor;
  to: ProjectAuthor;
}

export interface Pledge {
  id: number;
  userId: number;
  amount: number;
  createdAt: string;
  reward: { id: number; title: string } | null;
  user: ProjectAuthor;
}

export interface Partner {
  id: number;
  userId: number;
  role: string | null;
  share: number | null;
  status: string;
  message: string | null;
  joinedAt: string | null;
  createdAt: string;
  user: ProjectAuthor;
}

export interface ProjectUpdateItem {
  id: number;
  title: string;
  content: string;
  publishedAt: string;
  isPublic: boolean;
}

export interface ProjectFull extends ProjectListItem {
  rewards: Reward[];
  pledges: Pledge[];
  partners: Partner[];
  updates: ProjectUpdateItem[];
}

export interface Viewer {
  isAuthor: boolean;
  isSmart: boolean;
  myPledgeTotal: number;
  myPartner: { id: number; status: string; role: string | null; share: number | null } | null;
  canPledge: boolean;
}

export interface MyPledge {
  id: number;
  projectId: number;
  amount: number;
  status: string;
  paidAt: string | null;
  refundedAt: string | null;
  createdAt: string;
  project: { id: number; title: string; status: string; coverImage: string | null; goalAmount: number; currentAmount: number };
  reward: { id: number; title: string } | null;
}

export interface MyPartnership {
  id: number;
  projectId: number;
  userId: number;
  role: string | null;
  share: number | null;
  status: string;
  joinedAt: string | null;
  createdAt: string;
  project: { id: number; title: string; status: string; coverImage: string | null };
}

export const CATEGORIES: { key: string; label: string }[] = [
  { key: 'business', label: 'Бизнес' },
  { key: 'creativity', label: 'Творчество' },
  { key: 'sport', label: 'Спорт' },
  { key: 'prototype', label: 'Прототип' },
  { key: 'other', label: 'Другое' },
];

export const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.label]));

export const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  draft: { label: 'Черновик', cls: 'bg-slate-500/15 text-slate-400 border-slate-500/30' },
  pending: { label: 'На модерации', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
  active: { label: 'Активен', cls: 'bg-green-500/15 text-green-400 border-green-500/30' },
  blocked: { label: 'Временно заблокирован', cls: 'bg-red-500/15 text-red-400 border-red-500/30' },
  funded: { label: 'Цель достигнута', cls: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30' },
  failed: { label: 'Не собран', cls: 'bg-red-500/15 text-red-400 border-red-500/30' },
  completed: { label: 'Завершён', cls: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
  cancelled: { label: 'Отменён', cls: 'bg-slate-500/15 text-slate-400 border-slate-500/30' },
};

export const PARTNER_STATUS_LABEL: Record<string, string> = {
  invited: 'Приглашение',
  pending: 'Ожидает автора',
  accepted: 'Партнёр',
  declined: 'Отклонено',
};

export const fmtMoney = (n: number) => `${n.toLocaleString('ru-RU')} ₽`;

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });

export const daysLeft = (deadline: string) =>
  Math.max(0, Math.ceil((new Date(deadline).getTime() - Date.now()) / 86400000));

export const progressPct = (p: { currentAmount: number; goalAmount: number }) =>
  p.goalAmount > 0 ? Math.min(100, Math.round((p.currentAmount / p.goalAmount) * 100)) : 0;
