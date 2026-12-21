import { useEffect } from 'react';
import { ArrowRight, Compass, X } from 'lucide-react';
import { DragonLogo } from '../ui/DragonLogo';
import type { IslandId } from '../world/worldLayout';

export type PortalDestination = 'base' | IslandId;

interface DestinationDef {
  id: IslandId;
  eyebrow: string;
  title: string;
  meta: string;
  accent: string;
}

const PORTAL_DESTINATIONS: DestinationDef[] = [
  {
    id: 'research_runway',
    eyebrow: 'Island 1',
    title: 'Foundation & Runway',
    meta: 'Education · 4 Client Sites · Aviation Research',
    accent: '#c88a2e',
  },
  {
    id: 'signal_spire',
    eyebrow: 'Island 2',
    title: 'Signal Spire',
    meta: 'InternSignal · SeenPing · ReddFind · NullBoard',
    accent: '#4a8ec2',
  },
  {
    id: 'archive_terrace',
    eyebrow: 'Island 3',
    title: 'Archive Terrace',
    meta: 'Braille Converter · EnterpriseMemory · ChurnX · MCP SQL',
    accent: '#48a079',
  },
  {
    id: 'foundry_shelf',
    eyebrow: 'Island 4',
    title: 'Foundry Shelf',
    meta: 'Open Source CVEs · Hackathons · @technohardik',
    accent: '#c25148',
  },
  {
    id: 'summit_stone',
    eyebrow: 'Summit',
    title: 'Resume Monolith',
    meta: 'Certifications · Download PDF',
    accent: '#e04826',
  },
];

interface PortalMenuProps {
  open: boolean;
  activeLocation: PortalDestination;
  onSelect: (dest: PortalDestination) => void;
  onClose: () => void;
}

export function PortalMenu({ open, activeLocation, onSelect, onClose }: PortalMenuProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sahyadri Portal Waypoints"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#090c11]/72 px-4 py-6 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-[660px] rounded-[2px] border border-[#e6dcc8]/18 bg-[#10141a]/94 p-5 shadow-[0_28px_80px_rgba(0,0,0,0.65)] sm:p-7">
        {/* Header with crimson Dragon emblem */}
        <div className="flex items-start justify-between gap-4 border-b border-[#e6dcc8]/12 pb-4">
          <div className="flex items-center gap-3.5">
            <DragonLogo progress={1} className="h-11 w-11 shrink-0 drop-shadow-[0_2px_10px_rgba(212,59,34,0.35)]" />
            <div>
              <h2
                className="text-[20px] leading-tight font-medium tracking-[0.03em] text-[#f5efe3] sm:text-[22px]"
                style={{ fontFamily: "'Shippori Mincho', Georgia, serif" }}
              >
                Choose a Basalt Island
              </h2>
              <p className="mt-1 font-mono text-[10.5px] tracking-[0.08em] text-[#c7beae]/80">
                Select a floating stone to traverse through the mist
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close portal menu"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-[#e6dcc8]/16 text-[#d8d0c0] transition-colors hover:border-[#d43b22]/60 hover:text-[#f6efe2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e04826]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* 5 Destination Cards */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {PORTAL_DESTINATIONS.map((dest) => {
            const isCurrent = activeLocation === dest.id;
            const isSummit = dest.id === 'summit_stone';
            return (
              <button
                key={dest.id}
                type="button"
                onClick={() => onSelect(dest.id)}
                className={`group flex flex-col justify-between rounded-[2px] border px-4 py-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e04826] ${
                  isSummit ? 'sm:col-span-2' : ''
                } ${
                  isCurrent
                    ? 'border-[#e04826]/70 bg-[#1e1312]/90'
                    : isSummit
                      ? 'border-[#d43b22]/40 bg-[#171214]/90 hover:border-[#ea5730]/80 hover:bg-[#1f1515]'
                      : 'border-[#e6dcc8]/14 bg-[#151a22]/85 hover:border-[#e6dcc8]/38 hover:bg-[#1b222c]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span
                      className="font-mono text-[10px] font-medium tracking-[0.1em] uppercase"
                      style={{ color: isCurrent ? '#f26a44' : dest.accent }}
                    >
                      {dest.eyebrow}
                      {isCurrent ? ' — Current' : ''}
                    </span>
                    <div
                      className="mt-0.5 text-[16px] leading-snug font-medium text-[#f4ede0]"
                      style={{ fontFamily: "'Shippori Mincho', Georgia, serif" }}
                    >
                      {dest.title}
                    </div>
                  </div>
                  <ArrowRight
                    className="mt-1 h-4 w-4 shrink-0 text-[#cfc5b3]/60 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#f5efe3]"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-2 font-mono text-[10.5px] leading-relaxed text-[#b9c0c8]">
                  {dest.meta}
                </p>
              </button>
            );
          })}
        </div>

        {/* Footer action bar: subtle Base Clearing return + Close */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#e6dcc8]/12 pt-4">
          <button
            type="button"
            onClick={() => onSelect('base')}
            disabled={activeLocation === 'base'}
            className={`inline-flex items-center gap-2 rounded-[2px] border px-3 py-1.5 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e04826] ${
              activeLocation === 'base'
                ? 'cursor-default border-[#e6dcc8]/10 bg-[#151920]/40 text-[#8b929b]'
                : 'border-[#e6dcc8]/20 bg-[#141921] text-[#e5ddd0] hover:border-[#e6dcc8]/45 hover:text-[#f6efe2]'
            }`}
          >
            <Compass className="h-3.5 w-3.5 text-[#c8a05d]" aria-hidden="true" />
            <span>Base Clearing</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-[2px] border border-[#e6dcc8]/16 px-3.5 py-1.5 font-mono text-[11px] text-[#d5cdc0] transition-colors hover:border-[#e6dcc8]/40 hover:text-[#f6efe2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e04826]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
