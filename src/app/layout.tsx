import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { GA_ID, SITE_NAME, SITE_URL } from "@/lib/site";
import { AppProvider } from "@/state/AppContext";
import BottomNav from "@/components/BottomNav";
import VenueSheet from "@/components/VenueSheet";
import Toast from "@/components/Toast";
import Tracker from "@/components/Tracker";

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
        {process.env.NODE_ENV === "production" && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
              strategy="afterInteractive"
            />
            <Script id="google-analytics" strategy="afterInteractive">
              {`window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());
                gtag('config', '${GA_ID}');`}
            </Script>
          </>
        )}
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
