import DiscoverClient from "./DiscoverClient";

export const dynamic = "force-dynamic";

export default function DiscoverPage() {
  return (
    <div>
      <h2 className="font-serif mt-6 text-xl font-bold">Discover venues</h2>
      <DiscoverClient />
    </div>
  );
}
