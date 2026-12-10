import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

/**
 * Gentle daily reminder ("How was your day?"). Off by default; the child picks the time.
 * Only on the Android/iOS app: browsers cannot schedule notifications reliably.
 */
const KEY = 'zenv_reminder';
const ID = 1001;

export type ReminderSetting = { enabled: boolean; time: string }; // time "HH:MM"

export const remindersSupported = () => Capacitor.isNativePlatform();

export function getReminder(): ReminderSetting {
  try {
    return { enabled: false, time: '21:00', ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { enabled: false, time: '21:00' };
  }
}

const MESSAGES = {
  vi: { title: 'Zen-V 🌱', body: 'Hôm nay của bạn thế nào? Dành 30 giây check-in nhé.' },
  en: { title: 'Zen-V 🌱', body: 'How was your day? Take 30 seconds to check in.' },
};

/** Saves the setting and (re)schedules the notification. Returns false if permission was refused. */
export async function setReminder(setting: ReminderSetting, lang: 'vi' | 'en'): Promise<boolean> {
  localStorage.setItem(KEY, JSON.stringify(setting));
  if (!remindersSupported()) return true;
  await LocalNotifications.cancel({ notifications: [{ id: ID }] });
  if (!setting.enabled) return true;

  const perm = await LocalNotifications.requestPermissions();
  if (perm.display !== 'granted') {
    localStorage.setItem(KEY, JSON.stringify({ ...setting, enabled: false }));
    return false;
  }
  const [hour, minute] = setting.time.split(':').map(Number);
  await LocalNotifications.schedule({
    notifications: [{
      id: ID,
      ...MESSAGES[lang],
      schedule: { on: { hour, minute }, allowWhileIdle: true },
    }],
  });
  return true;
}
