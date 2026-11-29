import { apiClient } from './client';

const API_URL = '/api/admin/domovoy';

export const getDomovoyOverview = async () => (await apiClient.get(`${API_URL}/overview`)).data;
export const searchDomovoyUsers = async (phone: string) => (await apiClient.get(`${API_URL}/users`, { params: { phone } })).data;
export const getDomovoyReadings = async (userId: number) => (await apiClient.get(`${API_URL}/users/${userId}/readings`)).data;
export const editDomovoyApartment = async (id: number, data: Record<string, unknown>) => (await apiClient.put(`${API_URL}/apartments/${id}`, data)).data;
export const editDomovoyMeter = async (id: number, data: Record<string, unknown>) => (await apiClient.put(`${API_URL}/meters/${id}`, data)).data;
export const editDomovoyReading = async (id: number, data: Record<string, unknown>) => (await apiClient.put(`${API_URL}/readings/${id}`, data)).data;
export const getVerificationQueue = async () => (await apiClient.get(`${API_URL}/verification-queue`)).data;
export const getChangeRequests = async () => (await apiClient.get(`${API_URL}/change-requests`)).data;
export const approveChangeRequest = async (id: number, justification: string) => (await apiClient.post(`${API_URL}/change-requests/${id}/approve`, { justification })).data;
export const rejectChangeRequest = async (id: number, justification: string) => (await apiClient.post(`${API_URL}/change-requests/${id}/reject`, { justification })).data;
export const getDomovoyAchievements = async (userId: number) => (await apiClient.get(`${API_URL}/achievements`, { params: { userId } })).data;
export const grantDomovoyAchievement = async (userId: number, code: string, justification: string) => (await apiClient.post(`${API_URL}/achievements/grant`, { userId, code, justification })).data;
export const resetDomovoyAchievement = async (userId: number, code: string, justification: string) => (await apiClient.post(`${API_URL}/achievements/reset`, { userId, code, justification })).data;
export const getDomovoyLogs = async () => (await apiClient.get(`${API_URL}/logs`)).data;