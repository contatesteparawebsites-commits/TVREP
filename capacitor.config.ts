import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.tv90.app',
  appName: 'TV 90',
  webDir: 'dist',
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
  },
  server: {
    androidScheme: 'https',
    allowNavigation: ['tv90.com.br', '*.youtube.com', '*.youtube-nocookie.com'],
  },
};

export default config;
