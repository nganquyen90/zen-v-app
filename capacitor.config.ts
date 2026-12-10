import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.zenv.app',
  appName: 'Zen-V',
  webDir: 'dist',
  server: {
    // Lets Capacitor serve local files over https://localhost
    androidScheme: 'https',
  },
  // Every API the app uses (Firebase Auth, Firestore, Cloud Functions) is HTTPS,
  // so mixed content stays blocked (Android default).
};

export default config;
