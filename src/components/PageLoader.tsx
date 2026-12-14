export function PageLoader({ label = "Nolan waa la diyaarinayaa..." }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col items-center justify-center p-6 animate-nolan-fade"
    >
      <div className="w-full max-w-xs flex flex-col items-center gap-5 text-center">
        <div className="relative flex items-center justify-center">
          <img
            src="/assets/aistudio/file_0000000000e081fa98348f89d71d7119_52682713.png"
            alt="Nolan logo"
            referrerPolicy="no-referrer"
            className="h-16 w-16 rounded-full object-cover border border-white/15 shadow-lg"
          />
        </div>

        <div className="space-y-1">
          <p className="text-xl font-bold tracking-tight font-display">Nolan</p>
          <p className="text-xs text-slate-400">{label}</p>
        </div>

        <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
          <div className="h-full w-1/2 bg-teal-500 rounded-full animate-nolan-progress" />
        </div>
      </div>
    </div>
  );
}
