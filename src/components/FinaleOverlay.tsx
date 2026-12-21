import { ArrowUpRight, Download, RotateCcw } from 'lucide-react';
import { DragonLogo } from '../ui/DragonLogo';

interface FinaleOverlayProps {
  visible: boolean;
  onReplay: () => void;
  onDownloadAgain: () => void;
}

const CONTACT_INDEX = [
  { label: 'GitHub', meta: 'Hardik-369', url: 'https://github.com/Hardik-369', external: true },
  { label: 'LinkedIn', meta: 'hardikkawale', url: 'https://www.linkedin.com/in/hardikkawale', external: true },
  { label: 'Email', meta: 'hardikjk3132006@gmail.com', url: 'mailto:hardikjk3132006@gmail.com', external: false },
  { label: 'Medium', meta: '@HardikKawale', url: 'https://medium.com/@HardikKawale', external: true },
  { label: 'Instagram', meta: '@technohardik', url: 'https://www.instagram.com/technohardik/', external: true },
] as const;

/**
 * Stage 5 Summit Finale Ending Screen.
 * Editorial obsidian & tarnished-gold monograph with bespoke hairline ledger actions
 * (zero generic rounded SaaS button pills).
 */
export function FinaleOverlay({ visible, onReplay, onDownloadAgain }: FinaleOverlayProps) {
  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Resume downloaded — Hardik Jagannath Kawale"
      className="fixed inset-0 z-50 flex flex-col justify-between overflow-y-auto bg-[#080a0d] px-6 py-8 text-[#efe9dc] sm:px-12 sm:py-10"
      style={{
        backgroundImage:
          'radial-gradient(ellipse 68% 54% at 50% 34%, rgba(168, 52, 32, 0.12) 0%, rgba(14, 17, 22, 0.92) 56%, #07080b 100%)',
      }}
    >
      {/* Subtle architectural frame lines */}
      <div className="pointer-events-none fixed inset-4 border border-[#e6dcc8]/[0.09] sm:inset-7" aria-hidden="true" />
      <div className="pointer-events-none fixed top-4 left-4 h-4 w-4 border-t border-l border-[#c9a36a]/55 sm:top-7 sm:left-7" aria-hidden="true" />
      <div className="pointer-events-none fixed top-4 right-4 h-4 w-4 border-t border-r border-[#c9a36a]/55 sm:top-7 sm:right-7" aria-hidden="true" />
      <div className="pointer-events-none fixed bottom-4 left-4 h-4 w-4 border-b border-l border-[#c9a36a]/55 sm:bottom-7 sm:left-7" aria-hidden="true" />
      <div className="pointer-events-none fixed right-4 bottom-4 h-4 w-4 border-r border-b border-[#c9a36a]/55 sm:right-7 sm:bottom-7" aria-hidden="true" />

      {/* Top masthead */}
      <header className="relative z-10 mx-auto flex w-full max-w-[920px] items-center justify-between border-b border-[#e6dcc8]/12 pb-4 font-mono text-[10.5px] tracking-[0.14em] text-[#b8b0a2] uppercase">
        <span>Sahyadri Sky Archipelago</span>
        <span className="text-[#c9a36a]">End of Ascent</span>
      </header>

      {/* Centerpiece identity & bespoke split-bar action ledger */}
      <section className="relative z-10 mx-auto my-auto flex w-full max-w-[780px] flex-col items-center py-10 text-center">
        <DragonLogo
          pulsing
          className="h-28 w-28 sm:h-36 sm:w-36"
          ariaLabel="Hardik Kawale heraldic dragon emblem"
        />

        <p className="mt-7 font-mono text-[11px] tracking-[0.2em] text-[#c9a36a] uppercase">
          Portfolio &amp; Resume Retrieved
        </p>

        <h2
          className="mt-3 text-[clamp(2rem,4.6vw,3.35rem)] leading-[1.08] font-medium tracking-[0.02em] text-[#f6f0e4]"
          style={{ fontFamily: "'Shippori Mincho', Georgia, serif" }}
        >
          Hardik Jagannath Kawale
        </h2>

        <p className="mt-3 max-w-[54ch] text-[14px] leading-relaxed text-[#beb7aa]">
          Your copy of <span className="font-mono text-[12.5px] text-[#e7dfcf]">Hardik_Kawale_Resume.pdf</span>{' '}
          has started downloading. Return to the clearing anytime or explore every channel below.
        </p>

        {/* Architectural hairline ledger controls (replacing generic SaaS buttons) */}
        <div className="mt-10 grid w-full max-w-[600px] grid-cols-1 border-y border-[#e6dcc8]/20 sm:grid-cols-2 sm:divide-x sm:divide-[#e6dcc8]/16">
          <button
            type="button"
            onClick={onDownloadAgain}
            className="group relative flex items-center justify-between overflow-hidden px-6 py-5 text-left transition-colors duration-200 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#e04826]"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 -translate-x-full bg-[#c93822]/18 transition-transform duration-300 ease-out group-hover:translate-x-0"
            />
            <span className="relative">
              <span className="block font-mono text-[10px] tracking-[0.16em] text-[#c9a36a] uppercase">
                Resume File
              </span>
              <span
                className="mt-1 block text-[17px] font-medium text-[#f5efe3] transition-colors group-hover:text-white"
                style={{ fontFamily: "'Shippori Mincho', Georgia, serif" }}
              >
                Download PDF
              </span>
            </span>
            <Download
              className="relative h-4.5 w-4.5 text-[#d97754] transition-transform duration-200 group-hover:translate-y-0.5"
              strokeWidth={1.65}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={onReplay}
            className="group relative flex items-center justify-between overflow-hidden border-t border-[#e6dcc8]/16 px-6 py-5 text-left transition-colors duration-200 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#e04826] sm:border-t-0"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 -translate-x-full bg-[#e6dcc8]/[0.08] transition-transform duration-300 ease-out group-hover:translate-x-0"
            />
            <span className="relative">
              <span className="block font-mono text-[10px] tracking-[0.16em] text-[#9e988c] uppercase">
                World State
              </span>
              <span
                className="mt-1 block text-[17px] font-medium text-[#f0e9db] transition-colors group-hover:text-white"
                style={{ fontFamily: "'Shippori Mincho', Georgia, serif" }}
              >
                Restore Islands
              </span>
            </span>
            <RotateCcw
              className="relative h-4.5 w-4.5 text-[#cfc7b8] transition-transform duration-300 group-hover:-rotate-45"
              strokeWidth={1.65}
              aria-hidden="true"
            />
          </button>
        </div>
      </section>

      {/* Bottom editorial directory footer */}
      <footer className="relative z-10 mx-auto w-full max-w-[920px] border-t border-[#e6dcc8]/12 pt-5">
        <nav
          aria-label="Direct contact links"
          className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 md:grid-cols-5"
        >
          {CONTACT_INDEX.map((item) => (
            <a
              key={item.url}
              href={item.url}
              target={item.external ? '_blank' : undefined}
              rel={item.external ? 'noopener noreferrer' : undefined}
              className="group flex flex-col border-b border-transparent pb-1 transition-colors hover:border-[#c93822]/70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e04826]"
            >
              <span className="inline-flex items-center justify-between font-mono text-[10.5px] tracking-[0.1em] text-[#e8e1d3] uppercase transition-colors group-hover:text-white">
                <span>{item.label}</span>
                <ArrowUpRight
                  className="h-3 w-3 text-[#9b9385] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#e05b38]"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
              </span>
              <span className="mt-0.5 truncate font-mono text-[10.5px] text-[#9b9488]">
                {item.meta}
              </span>
            </a>
          ))}
        </nav>
      </footer>
    </div>
  );
}
