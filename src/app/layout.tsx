import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";
import { AppProvider } from "@/state/AppContext";
import BottomNav from "@/components/BottomNav";
import VenueSheet from "@/components/VenueSheet";
import Toast from "@/components/Toast";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "happyhour — deals near you, right now",
  description:
    "A community map of happy hours: see what's pouring near you right now, add your favorite spots, and share them with your city.",
};

export const viewport: Viewport = {
  themeColor: "#f4f2ec",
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
    <html lang="en" className={`${inter.variable} ${fraunces.variable} h-full antialiased`}>
      <body className="min-h-full">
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
