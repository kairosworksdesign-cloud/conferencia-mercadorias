import { LocalNotifications } from "@capacitor/local-notifications";

// Maps Capacitor's permission states to the 'default' | 'granted' | 'denied'
// vocabulary the UI already uses.
function mapDisplay(display) {
  if (display === "granted") return "granted";
  if (display === "denied") return "denied";
  return "default"; // 'prompt' or 'prompt-with-rationale'
}

export async function getNotificationStatus() {
  try {
    const { display } = await LocalNotifications.checkPermissions();
    return mapDisplay(display);
  } catch {
    return "unsupported";
  }
}

export async function requestNotificationPermission() {
  try {
    const { display } = await LocalNotifications.requestPermissions();
    return mapDisplay(display);
  } catch {
    return "unsupported";
  }
}

// Local notifications need a stable 32-bit integer id per alert.
function hashToInt(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h << 5) - h + str.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h) % 2147483647;
}

export async function fireLocalAlert(key, title, body) {
  await LocalNotifications.schedule({
    notifications: [
      {
        id: hashToInt(key),
        title,
        body,
        schedule: { at: new Date(Date.now() + 500) },
        smallIcon: "ic_stat_conferencia",
      },
    ],
  });
}
