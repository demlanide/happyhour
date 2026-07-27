"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";
import { useEffect, useState } from "react";
import { GA_ID } from "@/lib/site";

/**
 * Google Analytics, minus our own traffic: the tag never loads for a device
 * that opened /admin (localStorage hh:noTrack, set by AdminOptOut), and it is
 * disabled outright while browsing admin pages — otherwise "Admin |
 * HappyEverHour" tops the reports.
 */
export default function Analytics() {
  const pathname = usePathname();
  const isAdminPage = pathname.startsWith("/admin");
  // Start opted out: only load after we've confirmed this isn't the owner's device.
  const [optedOut, setOptedOut] = useState(true);

  useEffect(() => {
    try {
      setOptedOut(localStorage.getItem("hh:noTrack") === "1");
    } catch {
      setOptedOut(false);
    }
  }, [pathname]);

  // Belt and braces: if the tag already loaded, GA honours this flag per property.
  useEffect(() => {
    (window as unknown as Record<string, boolean>)[`ga-disable-${GA_ID}`] =
      isAdminPage || optedOut;
  }, [isAdminPage, optedOut]);

  if (isAdminPage || optedOut || process.env.NODE_ENV !== "production") return null;

  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
      <Script id="google-analytics" strategy="afterInteractive">
        {`window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${GA_ID}');`}
      </Script>
    </>
  );
}
