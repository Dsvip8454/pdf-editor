import React, { useEffect, useRef, useState } from 'react';

const TG_USER = 'Auspicious8454';
const TG_HTTPS = `https://t.me/${TG_USER}`;
const TG_DEEP = `tg://resolve?domain=${TG_USER}`;

export const SupportContact: React.FC = () => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [open]);

  const openTelegram = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const w = window as unknown as {
      Telegram?: { WebApp?: { openTelegramLink?: (u: string) => void } };
    };
    const openTg = w.Telegram?.WebApp?.openTelegramLink;
    e.preventDefault();
    setOpen(false);
    if (openTg) {
      openTg(TG_HTTPS);
      return;
    }
    const start = Date.now();
    window.location.href = TG_DEEP;
    window.setTimeout(() => {
      if (!document.hidden && Date.now() - start < 1500) {
        window.open(TG_HTTPS, '_blank', 'noopener,noreferrer');
      }
    }, 700);
  };

  return (
    <div ref={wrapRef} className="ik-sup-wrap">
      <style>{`
        .ik-sup-wrap {
          position: fixed;
          right: 18px;
          bottom: 18px;
          z-index: 9999;
          font-family: Inter, system-ui, -apple-system, sans-serif;
        }
        .ik-sup-fab {
          width: 48px;
          height: 48px;
          border-radius: 50%;
          border: 1px solid rgba(56, 189, 248, 0.55);
          background: linear-gradient(135deg, #0ea5e9, #0284c7);
          color: #ffffff;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          box-shadow: 0 8px 22px rgba(2, 132, 199, 0.42);
          transition: transform 0.15s ease, box-shadow 0.15s ease;
        }
        .ik-sup-fab:hover {
          transform: scale(1.05);
          box-shadow: 0 10px 26px rgba(14, 165, 233, 0.52);
        }
        .ik-sup-fab:active { transform: scale(0.95); }
        .ik-sup-pop {
          position: absolute;
          right: 0;
          bottom: 58px;
          width: 230px;
          padding: 12px;
          border-radius: 14px;
          background: rgba(15, 23, 42, 0.96);
          border: 1px solid rgba(56, 189, 248, 0.32);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          color: #f8fafc;
          box-shadow: 0 14px 32px rgba(2, 6, 23, 0.55);
        }
        .ik-sup-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 6px;
        }
        .ik-sup-title {
          font-size: 13px;
          font-weight: 700;
          color: #f8fafc;
        }
        .ik-sup-close {
          background: transparent;
          border: none;
          color: #94a3b8;
          font-size: 16px;
          line-height: 1;
          cursor: pointer;
          padding: 2px 4px;
        }
        .ik-sup-sub {
          font-size: 11.5px;
          color: #94a3b8;
          margin: 0 0 10px;
        }
        .ik-sup-cta {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          width: 100%;
          padding: 8px 10px;
          border-radius: 10px;
          background: linear-gradient(135deg, #0ea5e9, #0284c7);
          color: #ffffff;
          font-size: 12.5px;
          font-weight: 600;
          text-decoration: none;
        }
        @media (max-width: 768px) {
          .ik-sup-wrap {
            right: 14px;
            bottom: calc(92px + env(safe-area-inset-bottom, 0px));
          }
          .ik-sup-fab {
            width: 44px;
            height: 44px;
          }
          .ik-sup-pop {
            bottom: 54px;
          }
        }
      `}</style>

      {open && (
        <div className="ik-sup-pop" role="dialog" aria-label="Support">
          <div className="ik-sup-head">
            <span className="ik-sup-title">Need Help?</span>
            <button
              type="button"
              className="ik-sup-close"
              onClick={() => setOpen(false)}
              aria-label="Close support popup"
            >
              ×
            </button>
          </div>
          <p className="ik-sup-sub">Any issue? Message us on Telegram (@{TG_USER})</p>
          <a href={TG_HTTPS} onClick={openTelegram} className="ik-sup-cta">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M21.9 3.6c.3-1.2-.5-1.7-1.4-1.3L2.2 9.4c-1.2.5-1.2 1.2-.2 1.5l4.7 1.5 10.9-6.9c.5-.3 1-.1.6.2l-8.8 8-.3 4.8c.5 0 .7-.2 1-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3-14.9z" />
            </svg>
            <span>Chat on Telegram</span>
          </a>
        </div>
      )}

      <button
        type="button"
        className="ik-sup-fab"
        onClick={() => setOpen((v) => !v)}
        aria-label="Support"
        aria-expanded={open}
        title="Support"
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3" />
        </svg>
      </button>
    </div>
  );
};
