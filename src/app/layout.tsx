import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { AppProvider } from "@/state/AppContext";
import BottomNav from "@/components/BottomNav";
import VenueSheet from "@/components/VenueSheet";
import Toast from "@/components/Toast";
import Tracker from "@/components/Tracker";
import Analytics from "@/components/Analytics";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "HappyEverHour — Happy Hour Vancouver, Live Near You",
    template: "%s | HappyEverHour",
  },
  description:
    "A live community map of happy hours across Metro Vancouver: see which drink and food deals are on near you right now, with times for every day of the week.",
  openGraph: {
    siteName: SITE_NAME,
    type: "website",
    locale: "en_CA",
  },
  // Served from /public with stable URLs (no build hash) so Google keeps the
  // site icon between deploys.
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any", type: "image/x-icon" },
      { url: "/favicon.svg", type: "image/svg+xml" },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#eceae5",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${jakarta.variable} h-full antialiased`}>
      <body className="min-h-full">
        <Analytics />
        <Tracker />
        <AppProvider>
          {children}
          <VenueSheet />
          <Toast />
          <BottomNav />
        </AppProvider>
      </body>
    </html>
  );
}
