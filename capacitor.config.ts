import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.suaempresa.conferenciamercadorias",
  appName: "Conferência de Mercadorias",
  webDir: "dist",
  server: {
    androidScheme: "https",
  },
};

export default config;
