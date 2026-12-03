import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.newsaicarbazar.app',
  appName: 'New Sai Car Bazar',
  webDir: 'public',
  server: {
    url: 'https://new-sai-car-bazar.vercel.app',
    cleartext: true,
    errorPath: 'offline-app.html',
    allowNavigation: [
      'new-sai-car-bazar.vercel.app',
      '*.vercel.app',
      '*.supabase.co',
    ],
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#070B14',
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      backgroundColor: '#070B14',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: true,
      androidSpinnerStyle: 'small',
      spinnerColor: '#ED0000',
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#070B14',
      overlaysWebView: false,
    },
  },
};

export default config;
