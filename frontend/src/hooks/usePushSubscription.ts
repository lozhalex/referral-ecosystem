import { useEffect } from 'react';
import {
  isPushSupported,
  registerServiceWorker,
  requestNotificationPermission,
  getVapidPublicKey,
  subscribeToPush,
  urlBase64ToUint8Array,
} from '../utils/push';

// Инициализация push после авторизации (19.docx):
// Service Worker → проверка существующей подписки → разрешение → subscribe → POST на бэкенд.
export function usePushSubscription(userId: number | null | undefined) {
  useEffect(() => {
    if (!userId || !isPushSupported()) return;
    let cancelled = false;

    const init = async () => {
      const registration = await registerServiceWorker();
      if (!registration || cancelled) return;
      await navigator.serviceWorker.ready;
      if (cancelled) return;

      const existing = await registration.pushManager.getSubscription();
      if (existing) return; // уже подписаны

      if (Notification.permission === 'denied') return;
      const permission =
        Notification.permission === 'granted' ? 'granted' : await requestNotificationPermission();
      if (permission !== 'granted' || cancelled) return;

      const vapidKey = await getVapidPublicKey();
      if (!vapidKey || cancelled) {
        if (!vapidKey) console.error('VAPID public key not configured on server');
        return;
      }

      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });
      if (cancelled) return;
      const result = await subscribeToPush(subscription.toJSON());
      if (result?.success) console.log('Push subscription saved successfully');
    };

    init().catch((err) => console.error('Push subscription failed:', err));
    return () => { cancelled = true; };
  }, [userId]);
}
