import { AlertTriangle } from "lucide-react";

export default function OfflineBanner() {
  return (
    <div
      data-testid="offline-banner"
      className="bg-red-600 text-white text-xs font-bold py-1.5 text-center flex items-center justify-center gap-2 tracking-wider uppercase"
    >
      <AlertTriangle className="w-3.5 h-3.5" />
      Backend déconnecté — retrying…
    </div>
  );
}
