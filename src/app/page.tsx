import type { Metadata } from "next";
import HomeApp from "@/components/HomeApp";
import SeoFooter from "@/components/SeoFooter";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Happy Hour Vancouver — Live Deals Near You Right Now",
  description:
    "Find happy hour near you in Vancouver, Burnaby, Richmond, Surrey and across Metro Vancouver. 600+ bars & restaurants with drink and food specials — see what's live right now on the map.",
  alternates: { canonical: "/" },
};

export default function Page() {
  return (
    <>
      <h1 className="sr-only">
        Happy hour Vancouver — find drink and food deals near you, live right now
      </h1>
      <HomeApp />
      <SeoFooter />
    </>
  );
}
