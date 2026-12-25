import React from 'react';

const TG_USER = 'Auspicious8454';
const TG_HTTPS = `https://t.me/${TG_USER}`;
const TG_DEEP = `tg://resolve?domain=${TG_USER}`;

export const SupportContact: React.FC = () => {
  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const tgWebApp = (window as unknown as {
      Telegram?: { WebApp?: { openTelegramLink?: (url: string) => void } };
    }).Telegram?.WebApp;

    if (tgWebApp?.openTelegramLink) {
      e.preventDefault();
      tgWebApp.openTelegramLink(TG_HTTPS);
      return;
    }

    e.preventDefault();
    const start = Date.now();
    window.location.href = TG_DEEP;
    window.setTimeout(() => {
      if (!document.hidden && Date.now() - start < 1500) {
        window.open(TG_HTTPS, '_blank', 'noopener,noreferrer');
      }
    }, 700);
  };

  return (
    <a
      href={TG_HTTPS}
      target="_blank"
      rel="noopener noreferrer"
      onClick={handleClick}
      aria-label="Any issue? Contact us on Telegram @Auspicious8454"
      className="fixed bottom-3 left-3 z-40 inline-flex w-[184px] items-center gap-2 rounded-xl border border-white/15 bg-[#1f1916]/95 px-2.5 py-2 text-left text-stone-100 shadow-lg backdrop-blur-md transition hover:border-amber-400/50 hover:bg-[#2a211c] active:scale-[0.98]"
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#229ED9]/20 text-[#38bdf8]">
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
          <path d="M21.9 4.6c.3-1.2-.5-1.7-1.4-1.3L2.6 10.2c-1.2.5-1.2 1.2-.2 1.5l4.6 1.4 10.6-6.7c.5-.3 1-.1.6.2l-8.6 7.8-.3 4.7c.5 0 .7-.2 1-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l2.8-14.5z" />
        </svg>
      </span>
      <span className="min-w-0 flex flex-col leading-tight">
        <span className="truncate text-[11.5px] font-semibold text-stone-100">Any issue? Contact us</span>
        <span className="truncate text-[11px] text-stone-400">@{TG_USER}</span>
      </span>
    </a>
  );
};
