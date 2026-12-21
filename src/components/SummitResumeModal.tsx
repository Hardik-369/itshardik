import { useEffect, useState } from 'react';
import {
  Award,
  Download,
  ExternalLink,
  Github,
  Globe,
  Mail,
  MapPin,
  Phone,
  X,
} from 'lucide-react';
import {
  ISLAND1_PORTFOLIO_DATA,
  ISLAND2_PORTFOLIO_DATA,
  ISLAND3_PORTFOLIO_DATA,
  ISLAND4_PORTFOLIO_DATA,
  SKILLS_MATRIX,
  SUMMIT_PORTFOLIO_DATA,
  type PortfolioLandmarkData,
} from '../world/portfolioData';

interface SummitResumeModalProps {
  open: boolean;
  onClose: () => void;
  onDownloadResume?: () => void;
}

type TabKey = 'experience' | 'projects' | 'oss' | 'certs';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'experience', label: 'Experience & Research' },
  { key: 'projects', label: 'Projects' },
  { key: 'oss', label: 'Open Source & Hackathons' },
  { key: 'certs', label: 'Certifications' },
];

function getTabItems(tab: TabKey): PortfolioLandmarkData[] {
  if (tab === 'experience') {
    return [
      ISLAND1_PORTFOLIO_DATA.edu_ytc,
      ISLAND1_PORTFOLIO_DATA.research_aviation,
      ISLAND1_PORTFOLIO_DATA.client_sunshine,
      ISLAND1_PORTFOLIO_DATA.client_chaitanya,
      ISLAND1_PORTFOLIO_DATA.client_osm,
      ISLAND1_PORTFOLIO_DATA.client_polymathist,
      ISLAND4_PORTFOLIO_DATA.creator_technohardik,
    ];
  }
  if (tab === 'projects') {
    return [
      ISLAND2_PORTFOLIO_DATA.proj_internsignal,
      ISLAND2_PORTFOLIO_DATA.proj_seenping,
      ISLAND2_PORTFOLIO_DATA.proj_reddfind,
      ISLAND2_PORTFOLIO_DATA.proj_nullboard,
      ISLAND3_PORTFOLIO_DATA.proj_enterprisememory,
      ISLAND3_PORTFOLIO_DATA.proj_churnx,
      ISLAND3_PORTFOLIO_DATA.proj_braille,
    ];
  }
  if (tab === 'oss') {
    return [
      ISLAND4_PORTFOLIO_DATA.oss_nuclei_cerebral,
      ISLAND3_PORTFOLIO_DATA.oss_mcp_sql,
      ISLAND4_PORTFOLIO_DATA.hack_milestones,
    ];
  }
  return [
    SUMMIT_PORTFOLIO_DATA.cert_gcp,
    SUMMIT_PORTFOLIO_DATA.cert_anthropic_fluency,
    SUMMIT_PORTFOLIO_DATA.cert_columbia_openai,
    SUMMIT_PORTFOLIO_DATA.cert_linux_ethics,
    SUMMIT_PORTFOLIO_DATA.cert_anthropic_claude_code,
  ];
}

/**
 * Editorial dark-slate frosted overlay modal for the Summit Resume Relic.
 * Opens exclusively when the visitor inspects the central levitating relic or altar.
 */
export function SummitResumeModal({ open, onClose, onDownloadResume }: SummitResumeModalProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('experience');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const resume = SUMMIT_PORTFOLIO_DATA.summit_resume;
  const items = getTabItems(activeTab);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hardik Jagannath Kawale — Resume & Archive"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0c1014]/65 p-4 backdrop-blur-md sm:p-6"
    >
      <div className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[3px] border border-[#d6dfe5]/22 bg-[#14181c]/[0.94] text-[#eef2f5] shadow-[0_24px_70px_rgba(6,8,10,0.68),inset_0_1px_0_rgba(255,255,255,0.08)]">
        {/* Top brushed bronze hairline */}
        <div className="h-[2px] w-full bg-[#b59460]" aria-hidden="true" />

        {/* Header */}
        <div className="flex flex-col gap-4 border-b border-[#d6dfe5]/14 px-6 pt-5 pb-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 className="font-sans text-[24px] leading-tight font-semibold tracking-[-0.02em] text-[#f5f8fa] sm:text-[26px]">
              {resume.title}
            </h2>
            <p className="mt-1 text-[13.5px] font-medium text-[#d8c199]">{resume.subtitle}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[11px] text-[#aeb9c2]">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[#8f9ca6]" strokeWidth={1.75} aria-hidden="true" />
                Satara, Maharashtra, India
              </span>
              <a
                href="tel:+918329717705"
                className="inline-flex items-center gap-1.5 transition-colors hover:text-[#eef2f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c2a06b]"
              >
                <Phone className="h-3.5 w-3.5 text-[#8f9ca6]" strokeWidth={1.75} aria-hidden="true" />
                +91-8329717705
              </a>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <a
              href="/Hardik_Kawale_Resume.pdf"
              download="Hardik_Kawale_Resume.pdf"
              onClick={() => {
                // Browser downloads PDF natively via href/download FIRST inside this click gesture.
                // Immediately notify finale controller to close modal after 0.35s & launch the Summit Dragon Finale.
                onDownloadResume?.();
              }}
              className="inline-flex items-center gap-2 rounded-[2px] border border-[#c2a06b]/70 bg-[#2a2318] px-4 py-2 text-[12px] font-medium text-[#f5e6c8] transition-colors hover:border-[#dbb980] hover:bg-[#362c1e] hover:text-[#fff6e5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c2a06b]"
            >
              <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <span>Download Resume PDF</span>
            </a>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close resume modal"
              className="flex items-center gap-1.5 rounded-[2px] border border-[#d6dfe5]/16 px-2.5 py-2 text-[#b7c2ca] transition-colors hover:border-[#d6dfe5]/32 hover:bg-[#e6eaec]/10 hover:text-[#f4f7f8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c2a06b]"
            >
              <span className="hidden font-mono text-[10px] sm:inline">Esc</span>
              <X className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Contact & social links strip */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#d6dfe5]/12 bg-[#101417]/75 px-6 py-3">
          {(resume.links ?? [])
            .filter((lnk) => lnk.kind !== 'pdf')
            .map((lnk) => {
              const isEmail = lnk.kind === 'email';
              const isGithub = lnk.kind === 'github';
              return (
                <a
                  key={lnk.url}
                  href={lnk.url}
                  target={isEmail ? undefined : '_blank'}
                  rel={isEmail ? undefined : 'noopener noreferrer'}
                  className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#d6dfe5]/16 bg-[#181d22] px-2.5 py-1.5 font-mono text-[11px] text-[#cfd8df] transition-colors hover:border-[#c2a06b]/55 hover:bg-[#20262c] hover:text-[#f5ebd8] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#c2a06b]"
                >
                  {isEmail ? (
                    <Mail className="h-3.5 w-3.5 text-[#c2a06b]" strokeWidth={1.75} aria-hidden="true" />
                  ) : isGithub ? (
                    <Github className="h-3.5 w-3.5 text-[#c2a06b]" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Globe className="h-3.5 w-3.5 text-[#9fb0bc]" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span>{lnk.label}</span>
                  {!isEmail && (
                    <ExternalLink className="h-3 w-3 opacity-70" strokeWidth={1.8} aria-hidden="true" />
                  )}
                </a>
              );
            })}
        </div>

        {/* Scrollable content body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Skills Matrix */}
          <section aria-label="Technical skills matrix">
            <h3 className="font-mono text-[11px] font-medium text-[#b8c4cd]">Technical skills</h3>
            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {SKILLS_MATRIX.map((group) => (
                <div
                  key={group.group}
                  className="rounded-[2px] border border-[#d6dfe5]/12 bg-[#101417]/60 px-3.5 py-3"
                >
                  <p className="font-mono text-[10.5px] font-medium text-[#d8c199]">{group.group}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {group.items.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-[2px] border border-[#d6dfe5]/14 bg-[#191e23] px-2 py-[3px] font-mono text-[10px] leading-none text-[#d7e0e6]"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Quick-Browse Tabs */}
          <section aria-label="Portfolio archive quick browse">
            <div
              role="tablist"
              aria-label="Archive sections"
              className="flex flex-wrap gap-1 border-b border-[#d6dfe5]/14"
            >
              {TABS.map((tab) => {
                const selected = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.key)}
                    className={`border-b-2 px-3 py-2 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#c2a06b] ${
                      selected
                        ? 'border-[#c2a06b] text-[#f5ece0]'
                        : 'border-transparent text-[#9fabb5] hover:border-[#d6dfe5]/25 hover:text-[#e1e8ed]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div role="tabpanel" className="mt-4 divide-y divide-[#d6dfe5]/10 rounded-[2px] border border-[#d6dfe5]/12 bg-[#101417]/55">
              {items.map((entry) => {
                const links =
                  entry.links && entry.links.length > 0
                    ? entry.links
                    : entry.link
                      ? [{ label: entry.linkLabel ?? 'Open link', url: entry.link, kind: 'live' as const }]
                      : [];
                return (
                  <article key={entry.id} className="px-4 py-3.5">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                      <div className="flex min-w-0 items-center gap-2">
                        {entry.category === 'Certification' && (
                          <Award className="h-3.5 w-3.5 shrink-0 text-[#c2a06b]" strokeWidth={1.8} aria-hidden="true" />
                        )}
                        <h4 className="font-sans text-[14px] font-semibold text-[#f1f5f7] break-words">
                          {entry.title}
                        </h4>
                      </div>
                      <span className="shrink-0 font-mono text-[10.5px] text-[#9eaab3] tabular-nums">
                        {entry.period.replace(/\s*·\s*/g, ' — ')}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] text-[#c5cfd7]">{entry.subtitle}</p>
                    <ul className="mt-2 space-y-1 text-[12px] leading-[1.55] text-[#dce3e8]">
                      {entry.highlights.map((h, i) => (
                        <li key={i} className="max-w-[72ch]">
                          {h}
                        </li>
                      ))}
                    </ul>
                    {(entry.tags.length > 0 || links.length > 0) && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1">
                          {entry.tags.slice(0, 6).map((tag) => (
                            <span
                              key={tag}
                              className="rounded-[2px] border border-[#d6dfe5]/12 bg-[#171c21] px-1.5 py-[2px] font-mono text-[9.5px] text-[#c3ced6]"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                        {links.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {links.map((lnk) => (
                              <a
                                key={lnk.url}
                                href={lnk.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-mono text-[10.5px] text-[#e0c79c] underline-offset-2 transition-colors hover:text-[#faebd2] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c2a06b]"
                              >
                                <span>{lnk.label}</span>
                                <ExternalLink className="h-3 w-3" strokeWidth={1.8} aria-hidden="true" />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#d6dfe5]/12 bg-[#0f1316]/85 px-6 py-2.5 font-mono text-[10px] text-[#98a4ad]">
          <span>Summit altar, 68m elevation</span>
          <span>Click outside or press Esc to close</span>
        </div>
      </div>
    </div>
  );
}
