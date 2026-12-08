export default function AuthLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="relative min-h-[calc(100svh-4rem)] -mb-12 sm:-mb-20 pb-12 sm:pb-20 w-full overflow-hidden">
      {/* Full-bleed HD Campus Courtyard Background */}
      <img
        src="/images/gat-campus-hd.jpg"
        alt=""
        aria-hidden="true"
        fetchPriority="high"
        decoding="async"
        className="absolute inset-0 w-full h-full object-cover object-center select-none pointer-events-none scale-[1.01]"
      />
      {/* Soft atmospheric tint for crisp frosted-glass contrast */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-b from-[#0F172A]/45 via-[#0F172A]/30 to-[#0F172A]/55 backdrop-blur-[1.5px] pointer-events-none"
      />
      <div className="relative z-10 w-full">{children}</div>
    </div>
  );
}
