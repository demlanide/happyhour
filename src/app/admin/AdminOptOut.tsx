"use client";

import { useEffect } from "react";

/**
 * Opening the admin dashboard marks this device as the owner's: the tracker
 * goes silent (hh:noTrack) and the server purges + permanently excludes the
 * device id from analytics, so the owner's own clicks never pollute the stats.
 */
export default function AdminOptOut() {
  useEffect(() => {
    let did = "";
    try {
      localStorage.setItem("hh:noTrack", "1");
      did = localStorage.getItem("hh:deviceId") ?? "";
      if (!did || localStorage.getItem("hh:noTrackSynced") === did) return;
    } catch {
      return;
    }
    void fetch("/api/admin/exclude-device", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: did }),
    })
      .then((res) => {
        if (res.ok) localStorage.setItem("hh:noTrackSynced", did);
      })
      .catch(() => {});
  }, []);
  return null;
}
