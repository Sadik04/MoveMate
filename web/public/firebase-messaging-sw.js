/* Firebase Cloud Messaging service worker (PB-12).
   Shows MoveMate push notifications when the web app tab is closed or in the background.
   The Firebase settings are passed in by the app (web/src/push.js), so nothing to edit here. */
/* eslint-disable no-undef, no-restricted-globals */
importScripts('https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging-compat.js');

const config = JSON.parse(new URL(self.location).searchParams.get('config') || '{}');
firebase.initializeApp(config);
firebase.messaging(); // notifications with a title/body are displayed automatically

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(clients.matchAll({ type: 'window' }).then((wins) => (wins[0] ? wins[0].focus() : clients.openWindow('/'))));
});
