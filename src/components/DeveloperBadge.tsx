import { ArrowUpRight, Code2 } from 'lucide-react';

const DEVELOPER_LINKS = [
  {
    name: 'GitHub',
    handle: '@Prathvik8',
    href: 'https://github.com/Prathvik8',
    hoverClassLight: 'hover:bg-[#191B20] hover:text-white hover:border-[#191B20]',
    hoverClassDark: 'hover:bg-white hover:text-[#191B20] hover:border-white',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="w-3.5 h-3.5 fill-current shrink-0">
        <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
      </svg>
    ),
  },
  {
    name: 'LinkedIn',
    handle: 'Prathvik Shetty',
    href: 'https://www.linkedin.com/in/prathvik-shetty-8ba58632b?utm_source=share_via&utm_content=profile&utm_medium=member_android',
    hoverClassLight: 'hover:bg-[#0A66C2] hover:text-white hover:border-[#0A66C2]',
    hoverClassDark: 'hover:bg-[#0A66C2] hover:text-white hover:border-[#0A66C2]',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="w-3.5 h-3.5 fill-current shrink-0">
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
      </svg>
    ),
  },
  {
    name: 'Instagram',
    handle: '@prath_vik_17',
    href: 'https://www.instagram.com/prath_vik_17/',
    hoverClassLight: 'hover:bg-[#E1306C] hover:text-white hover:border-[#E1306C]',
    hoverClassDark: 'hover:bg-[#E1306C] hover:text-white hover:border-[#E1306C]',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="w-3.5 h-3.5 fill-current shrink-0">
        <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" />
      </svg>
    ),
  },
];

export function DeveloperFooterCredit() {
  return (
    <div className="w-full md:w-auto flex flex-col sm:flex-row sm:items-center gap-3 bg-[#F7F6F2] border border-[#E5E4DF] rounded-[10px] px-3.5 py-3 sm:py-2.5 shadow-xs">
      <div className="flex items-center gap-2.5">
        <img
          src="/images/prathvik-shetty.jpg"
          alt="Prathvik Shetty"
          loading="lazy"
          decoding="async"
          className="w-9 h-9 rounded-full object-cover object-top shrink-0 ring-2 ring-[#E9EDFF] border border-[#E5E4DF]"
        />
        <div className="leading-tight">
          <p className="text-[10px] uppercase tracking-wider font-semibold text-[#686C75]">
            Developed by
          </p>
          <p className="text-xs font-bold text-[#191B20]">Prathvik Shetty</p>
        </div>
      </div>

      <div className="hidden sm:block h-6 w-px bg-[#E5E4DF]" />

      <div className="grid grid-cols-3 sm:flex items-center gap-1.5 w-full sm:w-auto">
        {DEVELOPER_LINKS.map((item) => (
          <a
            key={item.name}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${item.name} (${item.handle})`}
            title={`${item.name} • ${item.handle}`}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] sm:min-h-0 px-2.5 py-2 sm:py-1.5 rounded-[6px] border border-[#E5E4DF] bg-white text-[#191B20] text-[11px] font-medium transition-all ${item.hoverClassLight}`}
          >
            {item.icon}
            <span>{item.name}</span>
          </a>
        ))}
      </div>
    </div>
  );
}

export function DeveloperSpotlight() {
  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6">
      <div className="relative overflow-hidden rounded-[12px] bg-[#191B20] text-white border border-[#2D313B] p-5 sm:p-10 shadow-md">
        {/* Subtle decorative gradient mesh */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#3457D5]/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-[#287A54]/20 blur-3xl"
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5 sm:gap-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-5">
            <img
              src="/images/prathvik-shetty.jpg"
              alt="Prathvik Shetty"
              loading="lazy"
              decoding="async"
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover object-top shrink-0 ring-4 ring-white/15 border border-white/25 shadow-lg"
            />
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[10px] font-mono uppercase tracking-widest text-[#A5B8FF]">
                <Code2 className="w-3 h-3" /> Developer
              </div>
              <h2 className="text-xl sm:text-3xl font-serif font-bold tracking-tight text-white">
                Prathvik Shetty
              </h2>
              <p className="text-xs sm:text-sm text-white/75 max-w-xl leading-relaxed">
                Student of Computer Science Department, Global Academy of Technology
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full lg:w-auto shrink-0">
            {DEVELOPER_LINKS.map((item) => (
              <a
                key={item.name}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[42px] px-2.5 sm:px-3.5 py-2.5 rounded-[8px] border border-white/15 bg-white/8 backdrop-blur-md text-xs font-semibold text-white transition-all ${item.hoverClassDark}`}
              >
                {item.icon}
                <span>{item.name}</span>
                <ArrowUpRight className="w-3.5 h-3.5 opacity-70 hidden sm:inline" />
              </a>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
