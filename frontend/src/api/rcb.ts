import { apiClient } from './client';

// Создать заявку (универсальная)
export const createRcbRequest = async (data: {
  type: 'registration' | 'smart' | 'no_referrer_link';
  rcbId?: string;
  rcbReferralLink?: string;
}) => {
  const response = await apiClient.post('/api/rcb/request', data);
  return response.data;
};

// Получить ссылку реферера
export const getMyReferrerLink = async () => {
  const response = await apiClient.get('/api/rcb/my-referrer-link');
  return response.data;
};

// Мои заявки
export const getMyRcbRequests = async () => {
  const response = await apiClient.get('/api/rcb/my-requests');
  return response.data;
};

// Админские функции
export const getAdminRcbRequests = async (filters?: { type?: string; status?: string }) => {
  const response = await apiClient.get('/api/rcb/admin/requests', { params: filters });
  return response.data;
};

export const approveRcbRequest = async (id: string, adminComment?: string) => {
  const response = await apiClient.put(`/api/rcb/admin/requests/${id}/approve`, { adminComment });
  return response.data;
};

export const rejectRcbRequest = async (id: string, adminComment: string) => {
  const response = await apiClient.put(`/api/rcb/admin/requests/${id}/reject`, { adminComment });
  return response.data;
};

// Сохранение реферальной ссылки (для уже активных СМАРТ)
export const updateRcbLink = async (rcbReferralLink: string) => {
  const response = await apiClient.post('/api/rcb/update-link', { rcbReferralLink });
  return response.data;
};