import { apiClient } from './client';

const API_URL = '/api/auto';

export const getCars = async () => {
  const response = await apiClient.get(`${API_URL}/cars`);
  return response.data;
};

export const createCar = async (data: any) => {
  const response = await apiClient.post(`${API_URL}/cars`, data);
  return response.data;
};

export const updateCar = async (id: number, data: any) => {
  const response = await apiClient.put(`${API_URL}/cars/${id}`, data);
  return response.data;
};

export const deleteCar = async (id: number) => {
  const response = await apiClient.post(`${API_URL}/cars/${id}/delete`);
  return response.data;
};

export const getJournal = async (carId: number) => {
  const response = await apiClient.get(`${API_URL}/journal?carId=${carId}`);
  return response.data;
};

export const createRecord = async (data: any) => {
  const response = await apiClient.post(`${API_URL}/journal`, data);
  return response.data;
};

// 🆕 Редактирование записи
export const updateRecord = async (id: number, data: any) => {
  const response = await apiClient.put(`${API_URL}/journal/${id}`, data);
  return response.data;
};

// 🆕 Удаление записи
export const deleteRecord = async (id: number) => {
  const response = await apiClient.delete(`${API_URL}/journal/${id}`);
  return response.data;
};

export const getIntervals = async () => {
  const response = await apiClient.get(`${API_URL}/intervals`);
  return response.data;
};

export const saveIntervals = async (intervals: Record<string, number>) => {
  const response = await apiClient.post(`${API_URL}/intervals`, { intervals });
  return response.data;
};

export const submitMileageCheck = async (carId: number, km: number) => {
  const response = await apiClient.post(`${API_URL}/mileage-check`, { carId, km });
  return response.data;
};

export const getMileageCheckStatus = async () => {
  const response = await apiClient.get(`${API_URL}/mileage-check/status`);
  return response.data;
};

export const getMileageChecks = async (carId: number) => {
  const response = await apiClient.get(`${API_URL}/mileage-checks/${carId}`);
  return response.data;
};

export const getDashboard = async (carId?: number) => {
  const url = carId ? `${API_URL}/dashboard?carId=${carId}` : `${API_URL}/dashboard`;
  const response = await apiClient.get(url);
  return response.data;
};

export const getSettings = async () => {
  const response = await apiClient.get(`${API_URL}/settings`);
  return response.data;
};

export const saveSettings = async (mileageReminderTime: string, disableOsagoReminder: boolean) => {
  return apiClient.post('/api/auto/settings', { mileageReminderTime, disableOsagoReminder });
};

export const getNotifications = async (pushSent?: string) => {
  const response = await apiClient.get(`${API_URL}/notifications`, { params: { pushSent: pushSent || '' } });
  return response.data;
};

export const markNotificationsRead = async (types?: string[]) => {
  const response = await apiClient.post(`${API_URL}/notifications/read`, { types });
  return response.data;
};

// === QR-ДОСТУП ДЛЯ СЕРВИСМЕНОВ ===
export const generateServiceQR = async (carId: number) => {
  const response = await apiClient.post(`${API_URL}/service-access/qr/generate`, { carId });
  return response.data;
};

export const validateServiceQR = async (token: string) => {
  const response = await apiClient.post(`${API_URL}/service-access/qr/validate`, { token });
  return response.data;
};

export const recordViaServiceQR = async (token: string, data: any) => {
  const response = await apiClient.post(`${API_URL}/service-access/qr/record`, { token, ...data });
  return response.data;
};

export const revokeServiceQR = async (token: string) => {
  const response = await apiClient.post(`${API_URL}/service-access/qr/revoke`, { token });
  return response.data;
};

// === Д1: ФОТО К СЕРВИСНЫМ ЗАПИСЯМ ===
export const uploadRecordPhoto = async (recordId: number, file: File) => {
  const form = new FormData();
  form.append('photo', file);
  const response = await apiClient.post(`${API_URL}/journal/${recordId}/photos`, form);
  return response.data;
};

export const getRecordPhotos = async (recordId: number) => {
  const response = await apiClient.get(`${API_URL}/journal/${recordId}/photos`);
  return response.data;
};

export const deleteRecordPhoto = async (photoId: number) => {
  const response = await apiClient.delete(`${API_URL}/photos/${photoId}`);
  return response.data;
};