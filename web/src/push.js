// Desktop / push notifications for the web app (PB-12).
// 1. With Firebase configured on the server: registers this browser with Firebase Cloud
//    Messaging, so pushes arrive even when the MoveMate tab is closed.
// 2. Without Firebase: shows a normal browser notification for each live event
//    while the tab is in the background.
import { api } from './api.js';

const FIREBASE_VERSION = '10.13.2';
const FCM_KEY = 'movemate.fcm';

export const desktopAlertsSupported = () => typeof window !== 'undefined' && 'Notification' in window;
export const desktopAlertsOn = () => desktopAlertsSupported() && Notification.permission === 'granted';
const fcmActive = () => { try { return localStorage.getItem(FCM_KEY) === '1'; } catch { return false; } };

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.appendChild(s);
  });
}

/** Asks for permission and sets up the best available push. Returns 'fcm', 'browser' or 'denied'. */
export async function enableDesktopAlerts(token) {
  if (!desktopAlertsSupported()) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';

  const config = await api('/api/push/config', { token }).catch(() => ({ enabled: false }));
  if (!config.enabled || !('serviceWorker' in navigator)) return 'browser';
  try {
    await loadScript(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app-compat.js`);
    await loadScript(`https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-messaging-compat.js`);
    const { firebase } = window;
    if (!firebase.apps.length) firebase.initializeApp(config.firebase);
    const registration = await navigator.serviceWorker.register(
      `/firebase-messaging-sw.js?config=${encodeURIComponent(JSON.stringify(config.firebase))}`,
    );
    const fcmToken = await firebase.messaging().getToken({ vapidKey: config.vapidKey, serviceWorkerRegistration: registration });
    await api('/api/push/tokens', { method: 'POST', body: { token: fcmToken, platform: 'web' }, token });
    try { localStorage.setItem(FCM_KEY, '1'); } catch { /* private mode */ }
    return 'fcm';
  } catch (err) {
    console.warn('Firebase push could not be set up, using browser notifications instead:', err.message);
    return 'browser';
  }
}

/** Called for each live notification. Firebase shows its own when it is active. */
export function showDesktopAlert(n) {
  if (!desktopAlertsOn() || fcmActive() || !document.hidden) return;
  try {
    const alert = new Notification(n.title, { body: n.message, icon: '/favicon.png', tag: n.id });
    alert.onclick = () => { window.focus(); alert.close(); };
  } catch { /* some browsers only allow this from a service worker */ }
}
