import { useEffect } from 'react';
import {
  Activity,
  Aperture,
  Award,
  Database,
  ExternalLink,
  Eye,
  Github,
  Globe,
  GraduationCap,
  Grid3x3,
  Layers,
  Lock,
  Radio,
  SatelliteDish,
  Shield,
  Trophy,
  Wind,
  X,
} from 'lucide-react';
import type { PortfolioLandmarkData, PortfolioLink } from '../world/portfolioData';

interface LandmarkCardProps {
  landmark: PortfolioLandmarkData | null;
  onClose: () => void;
}

interface ArtifactTheme {
  label: string;
  locationStamp: string;
  innerBorderClass: string;
  topRuleClass: string;
  pinClass: string;
  badgeTextClass: string;
  tagClass: string;
  ctaClass: string;
  Icon: typeof GraduationCap;
  indicator: 'none' | 'runway-amber' | 'relay-pulse' | 'pinhole' | 'braille-dots' | 'churn-pip' | 'cve-slit';
}

function getArtifactTheme(landmark: PortfolioLandmarkData): ArtifactTheme {
  if (landmark.id === 'oss_nuclei_cerebral') {
    return {
      label: 'Open source security',
      locationStamp: 'Shield obelisk, west anchor',
      innerBorderClass: 'border-[#c2945e]/30',
      topRuleClass: 'bg-[#b58042]',
      pinClass: 'bg-[#8d7352]',
      badgeTextClass: 'text-[#e2c49c]',
      tagClass: 'border-[#c2945e]/24 bg-[#1d1a16] text-[#dbd0bf]',
      ctaClass:
        'border-[#b58042]/52 bg-[#231d16] text-[#f2e0c5] hover:border-[#d69850] hover:bg-[#2d251b] hover:text-[#faeedc]',
      Icon: Shield,
      indicator: 'cve-slit',
    };
  }
  if (landmark.id === 'hack_milestones') {
    return {
      label: 'Hackathon milestones',
      locationStamp: 'Bronze plinth, central pocket',
      innerBorderClass: 'border-[#b89f6b]/32',
      topRuleClass: 'bg-[#a98d56]',
      pinClass: 'bg-[#8f794d]',
      badgeTextClass: 'text-[#e2cfa4]',
      tagClass: 'border-[#b89f6b]/24 bg-[#1e1b16] text-[#ddd3be]',
      ctaClass:
        'border-[#b89f6b]/50 bg-[#231f18] text-[#f2e6cb] hover:border-[#d4ba82] hover:bg-[#2d281f] hover:text-[#fbf3e1]',
      Icon: Trophy,
      indicator: 'none',
    };
  }
  if (landmark.id === 'creator_technohardik') {
    return {
      label: 'Content creator',
      locationStamp: 'Lens rig, NW overlook ledge',
      innerBorderClass: 'border-[#96a9b6]/28',
      topRuleClass: 'bg-[#8fa3b0]',
      pinClass: 'bg-[#73848f]',
      badgeTextClass: 'text-[#cbd9e2]',
      tagClass: 'border-[#96a9b6]/24 bg-[#171c20] text-[#cbd6de]',
      ctaClass:
        'border-[#96a9b6]/48 bg-[#1b2227] text-[#e1ebf1] hover:border-[#b6cad6] hover:bg-[#242d34] hover:text-[#f2f7fa]',
      Icon: Aperture,
      indicator: 'pinhole',
    };
  }
  if (landmark.id === 'proj_braille') {
    return {
      label: 'AI & Indic NLP',
      locationStamp: 'Tactile stele, mid archive tier',
      innerBorderClass: 'border-[#aba496]/30',
      topRuleClass: 'bg-[#a39a88]',
      pinClass: 'bg-[#867f70]',
      badgeTextClass: 'text-[#d8d0c1]',
      tagClass: 'border-[#aba496]/24 bg-[#1c1b18] text-[#d6d0c5]',
      ctaClass:
        'border-[#aba496]/50 bg-[#21201d] text-[#ebe6dc] hover:border-[#c8c0b0] hover:bg-[#2a2925] hover:text-[#f7f3ec]',
      Icon: Grid3x3,
      indicator: 'braille-dots',
    };
  }
  if (landmark.id === 'proj_enterprisememory') {
    return {
      label: 'AI & knowledge',
      locationStamp: 'Lattice frame, upper sanctuary',
      innerBorderClass: 'border-[#96a6b0]/28',
      topRuleClass: 'bg-[#8d9ea8]',
      pinClass: 'bg-[#73838d]',
      badgeTextClass: 'text-[#cbd8e0]',
      tagClass: 'border-[#96a6b0]/24 bg-[#181d20] text-[#cbd5dc]',
      ctaClass:
        'border-[#96a6b0]/48 bg-[#1c2226] text-[#e1eaf0] hover:border-[#b4c4ce] hover:bg-[#252d32] hover:text-[#f2f7fa]',
      Icon: Layers,
      indicator: 'none',
    };
  }
  if (landmark.id === 'proj_churnx') {
    return {
      label: 'AI & prediction',
      locationStamp: 'Gauge prism, east overlook',
      innerBorderClass: 'border-[#c29864]/30',
      topRuleClass: 'bg-[#c48335]',
      pinClass: 'bg-[#947652]',
      badgeTextClass: 'text-[#e3c69e]',
      tagClass: 'border-[#c29864]/24 bg-[#201c17] text-[#ddd0bc]',
      ctaClass:
        'border-[#c48335]/55 bg-[#231d16] text-[#f2dfc4] hover:border-[#df9b47] hover:bg-[#2d251c] hover:text-[#faeedc]',
      Icon: Activity,
      indicator: 'churn-pip',
    };
  }
  if (landmark.id === 'oss_mcp_sql') {
    return {
      label: 'Open source',
      locationStamp: 'Bridge span, north-east departure',
      innerBorderClass: 'border-[#8a98a2]/30',
      topRuleClass: 'bg-[#7f8f9a]',
      pinClass: 'bg-[#6e7b84]',
      badgeTextClass: 'text-[#c8d2d9]',
      tagClass: 'border-[#8a98a2]/24 bg-[#181c1f] text-[#cad2d8]',
      ctaClass:
        'border-[#8a98a2]/48 bg-[#1d2226] text-[#e4eaee] hover:border-[#aebcc6] hover:bg-[#262d32] hover:text-[#f4f7f9]',
      Icon: Database,
      indicator: 'none',
    };
  }
  if (landmark.id === 'proj_internsignal') {
    return {
      label: 'Live web app',
      locationStamp: 'Relay frame, upper spire shelf',
      innerBorderClass: 'border-[#92a4b0]/28',
      topRuleClass: 'bg-[#c97a26]',
      pinClass: 'bg-[#7b8b96]',
      badgeTextClass: 'text-[#e5c294]',
      tagClass: 'border-[#92a4b0]/24 bg-[#1a2024] text-[#cad6de]',
      ctaClass:
        'border-[#c97a26]/55 bg-[#231d16] text-[#f2dcb9] hover:border-[#e3963e] hover:bg-[#2d251b] hover:text-[#faebd2]',
      Icon: Radio,
      indicator: 'relay-pulse',
    };
  }
  if (landmark.id === 'proj_seenping') {
    return {
      label: 'Live web app',
      locationStamp: 'Aperture bollard, west overlook',
      innerBorderClass: 'border-[#a5bcc9]/26',
      topRuleClass: 'bg-[#94afc0]',
      pinClass: 'bg-[#798f9e]',
      badgeTextClass: 'text-[#cbe0ec]',
      tagClass: 'border-[#94afc0]/22 bg-[#171d22] text-[#cbd9e2]',
      ctaClass:
        'border-[#94afc0]/48 bg-[#1a2228] text-[#deecf4] hover:border-[#b7d0e0] hover:bg-[#222c34] hover:text-[#f2f8fc]',
      Icon: Eye,
      indicator: 'pinhole',
    };
  }
  if (landmark.id === 'proj_reddfind') {
    return {
      label: 'Live web app',
      locationStamp: 'Parabolic dish, east shoulder',
      innerBorderClass: 'border-[#90a2ad]/28',
      topRuleClass: 'bg-[#8fa2ad]',
      pinClass: 'bg-[#74848f]',
      badgeTextClass: 'text-[#c4d3dc]',
      tagClass: 'border-[#90a2ad]/22 bg-[#191f23] text-[#c8d4dc]',
      ctaClass:
        'border-[#90a2ad]/48 bg-[#1c2327] text-[#e0eaf0] hover:border-[#b2c4cf] hover:bg-[#242d33] hover:text-[#f3f8fb]',
      Icon: SatelliteDish,
      indicator: 'none',
    };
  }
  if (landmark.id === 'proj_nullboard') {
    return {
      label: 'Open source',
      locationStamp: 'Vault gate, north departure',
      innerBorderClass: 'border-[#7e8a92]/34',
      topRuleClass: 'bg-[#6f7b84]',
      pinClass: 'bg-[#68737b]',
      badgeTextClass: 'text-[#c3ccd2]',
      tagClass: 'border-[#7e8a92]/26 bg-[#171a1d] text-[#c7cfd5]',
      ctaClass:
        'border-[#8d99a2]/48 bg-[#1c2024] text-[#e2e7eb] hover:border-[#b0bcc4] hover:bg-[#252a2f] hover:text-[#f4f7f9]',
      Icon: Lock,
      indicator: 'none',
    };
  }
  if (landmark.category === 'Education') {
    return {
      label: 'Education',
      locationStamp: 'Campus stone, arrival terrace',
      innerBorderClass: 'border-[#a0a672]/28',
      topRuleClass: 'bg-[#a0a672]',
      pinClass: 'bg-[#7d8460]',
      badgeTextClass: 'text-[#cfd4a8]',
      tagClass: 'border-[#a0a672]/24 bg-[#1d201c] text-[#d7dcc3]',
      ctaClass:
        'border-[#a0a672]/50 bg-[#21241f] text-[#e7ebcf] hover:border-[#b7bd88] hover:bg-[#2a2e27] hover:text-[#f4f6e4]',
      Icon: GraduationCap,
      indicator: 'none',
    };
  }
  if (landmark.category === 'Freelance Client') {
    return {
      label: 'Freelance client',
      locationStamp: 'Bronze plaque, ridge monolith',
      innerBorderClass: 'border-[#c2a06b]/32',
      topRuleClass: 'bg-[#c2a06b]',
      pinClass: 'bg-[#9b8054]',
      badgeTextClass: 'text-[#e0c79c]',
      tagClass: 'border-[#c2a06b]/24 bg-[#201d19] text-[#dfd1b9]',
      ctaClass:
        'border-[#c2a06b]/55 bg-[#241f18] text-[#f2e2c6] hover:border-[#dbb984] hover:bg-[#2e271e] hover:text-[#faf1df]',
      Icon: Globe,
      indicator: 'none',
    };
  }
  if (landmark.category === 'Certification') {
    return {
      label: 'Certification',
      locationStamp: 'Tablet arc, Summit court',
      innerBorderClass: 'border-[#c2a06b]/34',
      topRuleClass: 'bg-[#b59460]',
      pinClass: 'bg-[#947b52]',
      badgeTextClass: 'text-[#e3cca4]',
      tagClass: 'border-[#c2a06b]/24 bg-[#1f1c17] text-[#e0d4be]',
      ctaClass:
        'border-[#c2a06b]/55 bg-[#241f18] text-[#f2e2c6] hover:border-[#dbb984] hover:bg-[#2e271e] hover:text-[#faf1df]',
      Icon: Award,
      indicator: 'none',
    };
  }
  return {
    label: 'Research',
    locationStamp: 'Runway spine, anemometer mast',
    innerBorderClass: 'border-[#92a4b0]/26',
    topRuleClass: 'bg-[#92a4b0]',
    pinClass: 'bg-[#758793]',
    badgeTextClass: 'text-[#c2d1dc]',
    tagClass: 'border-[#92a4b0]/22 bg-[#1a2024] text-[#cad6de]',
    ctaClass:
      'border-[#d4822b]/55 bg-[#241d16] text-[#f2d8b8] hover:border-[#e69742] hover:bg-[#2f251b] hover:text-[#fae9d2]',
    Icon: Wind,
    indicator: 'runway-amber',
  };
}

/**
 * Scene-matched carved basalt plaque inspection card for Island 1 & Island 2 landmarks.
 * Uses solid translucent dark basalt surfaces (no backdrop-filter over WebGL) with
 * recessed inner bezels, machined corner pins, and material accents drawn straight
 * from each 3D sculpture.
 */
export function LandmarkCard({ landmark, onClose }: LandmarkCardProps) {
  useEffect(() => {
    if (!landmark) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [landmark, onClose]);

  if (!landmark) return null;

  const theme = getArtifactTheme(landmark);
  const { Icon } = theme;
  const displayPeriod = landmark.period.replace(/\s*·\s*/g, ' — ');
  const resolvedLinks: PortfolioLink[] =
    landmark.links && landmark.links.length > 0
      ? landmark.links
      : landmark.link
        ? [{ label: landmark.linkLabel ?? landmark.link, url: landmark.link, kind: 'live' }]
        : [];

  return (
    <aside
      key={landmark.id}
      role="dialog"
      aria-label={landmark.title}
      aria-modal="false"
      className="landmark-card-enter pointer-events-auto fixed bottom-4 left-4 right-4 z-20 sm:right-auto sm:bottom-5 sm:left-5 sm:w-[412px]"
    >
      <div
        className="relative overflow-hidden rounded-[3px] border border-[#dce4e8]/18 bg-[#141719]/[0.95] text-[#f0f3f5] shadow-[0_18px_46px_rgba(8,10,12,0.58),inset_0_1px_0_rgba(255,255,255,0.08)]"
        style={{
          backgroundImage:
            'linear-gradient(155deg, rgba(190, 206, 218, 0.075) 0%, rgba(20, 23, 25, 0) 44%), linear-gradient(0deg, rgba(10, 12, 14, 0.45) 0%, rgba(20, 23, 25, 0) 32%)',
        }}
      >
        <div className={`h-[2px] w-full opacity-90 ${theme.topRuleClass}`} aria-hidden="true" />

        <div className={`relative m-[6px] rounded-[1px] border ${theme.innerBorderClass} bg-[#101315]/55`}>
          {/* Machined corner anchor pins matching Sculta recess plates */}
          <span aria-hidden="true" className={`absolute top-2 left-2 h-[4px] w-[4px] rounded-full opacity-75 ${theme.pinClass}`} />
          <span aria-hidden="true" className={`absolute top-2 right-2 h-[4px] w-[4px] rounded-full opacity-75 ${theme.pinClass}`} />
          <span aria-hidden="true" className={`absolute bottom-2 left-2 h-[4px] w-[4px] rounded-full opacity-75 ${theme.pinClass}`} />
          <span aria-hidden="true" className={`absolute right-2 bottom-2 h-[4px] w-[4px] rounded-full opacity-75 ${theme.pinClass}`} />

          <div className="px-5 pt-4 pb-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <Icon className={`h-3.5 w-3.5 shrink-0 ${theme.badgeTextClass}`} strokeWidth={1.75} aria-hidden="true" />
                <span className={`font-mono text-[11px] font-medium ${theme.badgeTextClass}`}>
                  {theme.label}
                </span>
                {theme.indicator === 'runway-amber' && (
                  <span className="ml-1 inline-flex items-center gap-1" aria-hidden="true">
                    <span className="h-[4px] w-3 rounded-[1px] bg-[#d4822b] shadow-[0_0_6px_rgba(212,130,43,0.45)]" />
                    <span className="h-[4px] w-3 rounded-[1px] bg-[#d4822b] shadow-[0_0_6px_rgba(212,130,43,0.45)]" />
                  </span>
                )}
                {theme.indicator === 'relay-pulse' && (
                  <span className="ml-1 inline-flex items-center" aria-hidden="true">
                    <span className="h-[10px] w-[3px] rounded-[1px] bg-[#c97a26] shadow-[0_0_6px_rgba(201,122,38,0.5)]" />
                  </span>
                )}
                {theme.indicator === 'pinhole' && (
                  <span className="ml-1 inline-flex h-[9px] w-[9px] items-center justify-center rounded-full border border-[#94afc0]/55" aria-hidden="true">
                    <span className="h-[3px] w-[3px] rounded-full bg-[#dcecf6]" />
                  </span>
                )}
                {theme.indicator === 'braille-dots' && (
                  <span className="ml-1 inline-grid grid-cols-2 gap-[2px]" aria-hidden="true">
                    <span className="h-[3px] w-[3px] rounded-full bg-[#d8d0c1]" />
                    <span className="h-[3px] w-[3px] rounded-full bg-[#d8d0c1]/30" />
                    <span className="h-[3px] w-[3px] rounded-full bg-[#d8d0c1]" />
                    <span className="h-[3px] w-[3px] rounded-full bg-[#d8d0c1]" />
                    <span className="h-[3px] w-[3px] rounded-full bg-[#d8d0c1]" />
                    <span className="h-[3px] w-[3px] rounded-full bg-[#d8d0c1]/30" />
                  </span>
                )}
                {theme.indicator === 'churn-pip' && (
                  <span className="ml-1 inline-flex items-center gap-[2px]" aria-hidden="true">
                    <span className="h-[6px] w-[2px] bg-[#9c8667]/65" />
                    <span className="h-[7px] w-[4px] rounded-[1px] bg-[#c87b28] shadow-[0_0_5px_rgba(200,123,40,0.45)]" />
                    <span className="h-[6px] w-[2px] bg-[#9c8667]/65" />
                  </span>
                )}
                {theme.indicator === 'cve-slit' && (
                  <span className="ml-1 inline-flex flex-col gap-[2px]" aria-hidden="true">
                    <span className="h-[2px] w-3.5 rounded-[1px] bg-[#c27b2b] shadow-[0_0_5px_rgba(194,123,43,0.42)]" />
                    <span className="h-[2px] w-3.5 rounded-[1px] bg-[#7a838a]/70" />
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close card"
                className="flex items-center gap-1 rounded-[2px] px-1.5 py-1 text-[#b2bcc3] transition-colors duration-150 hover:bg-[#e6eaec]/10 hover:text-[#f2f5f7] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#c2a06b]"
              >
                <span className="hidden font-mono text-[10px] sm:inline">Esc</span>
                <X className="h-3.5 w-3.5" strokeWidth={1.85} aria-hidden="true" />
              </button>
            </div>

            <h2 className="mt-2.5 font-sans text-[19px] leading-tight font-semibold tracking-[-0.015em] text-[#f4f7f8] break-words">
              {landmark.title}
            </h2>
            <p className="mt-1 text-[12.5px] leading-snug text-[#c6cfd6]">{landmark.subtitle}</p>
            <p className="mt-2 font-mono text-[10.5px] text-[#aeb9c0] tabular-nums">{displayPeriod}</p>
          </div>

          <div className={`mx-5 h-px ${theme.innerBorderClass} border-t`} aria-hidden="true" />

          <div className="space-y-3.5 px-5 pt-3.5 pb-4">
            <ul className="space-y-2 text-[12.5px] leading-[1.6] text-[#dce2e6]">
              {landmark.highlights.map((line, i) => (
                <li key={i} className="max-w-[65ch]">
                  {line}
                </li>
              ))}
            </ul>

            {landmark.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5" aria-label="Technologies and focus areas">
                {landmark.tags.map((tag) => (
                  <span
                    key={tag}
                    className={`rounded-[2px] border px-2 py-[3px] font-mono text-[10px] leading-none ${theme.tagClass}`}
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {resolvedLinks.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {resolvedLinks.map((lnk) => (
                  <a
                    key={lnk.url}
                    href={lnk.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-2 rounded-[2px] border px-3.5 py-2 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c2a06b] ${theme.ctaClass}`}
                  >
                    {(lnk.kind === 'github' || lnk.kind === 'oss') && (
                      <Github className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                    )}
                    <span>{lnk.label}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-[#dce4e8]/10 bg-[#0d1012]/55 px-5 py-2">
            <span className="font-mono text-[9.5px] text-[#9aa5ad]">{theme.locationStamp}</span>
            <span className="font-mono text-[9.5px] text-[#9aa5ad] tabular-nums">{landmark.islandLabel}</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
