import "./globals.css";
import VoiceAssistant from "../components/VoiceAssistant";
import UserBar from "../components/UserBar";
import OfflineBar from "../components/OfflineBar";
import PwaSetup from "../components/PwaSetup";
import { AuthProvider } from "../lib/auth";

export const metadata = {
  title: "Bolo Survey",
  description: "Voice-first government surveys for India: speak your answers, hear them back, confirm.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Bolo Survey", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f5132",
};

export default function RootLayout({ children }) {
  return (
    <html lang="hi">
      <body>
        <AuthProvider>
          <OfflineBar />
          <UserBar />
          <main className="shell">{children}</main>
          <VoiceAssistant />
          <PwaSetup />
        </AuthProvider>
      </body>
    </html>
  );
}
