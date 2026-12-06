export function Background() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_-10%,#101c46_0%,#050814_48%,#02030a_100%)] dark:bg-[radial-gradient(120%_90%_at_50%_-10%,#101c46_0%,#050814_48%,#02030a_100%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(100%_80%_at_50%_-10%,#dfe6ff_0%,#eef1fb_55%,#e6eaf8_100%)] opacity-0 transition-opacity duration-500 [html.light_&]:opacity-100" />
      <div className="absolute -left-40 top-[-10%] h-[38rem] w-[38rem] animate-drift rounded-full bg-[radial-gradient(circle,rgba(47,107,255,0.35),transparent_65%)] blur-3xl" />
      <div className="absolute -right-32 top-[18%] h-[34rem] w-[34rem] animate-drift rounded-full bg-[radial-gradient(circle,rgba(139,92,246,0.3),transparent_65%)] blur-3xl [animation-delay:-8s]" />
      <div className="absolute bottom-[-20%] left-1/3 h-[30rem] w-[30rem] animate-drift rounded-full bg-[radial-gradient(circle,rgba(34,211,238,0.18),transparent_65%)] blur-3xl [animation-delay:-15s]" />
      <div className="absolute inset-0 grid-overlay opacity-70" />
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-electric/60 to-transparent" />
    </div>
  );
}
