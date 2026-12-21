/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { Compass, Volume2, VolumeX } from 'lucide-react';
import { FinaleOverlay } from './components/FinaleOverlay';
import { LandmarkCard } from './components/LandmarkCard';
import { PortalMenu, type PortalDestination } from './components/PortalMenu';
import { SummitResumeModal } from './components/SummitResumeModal';
import { DragonLogo } from './ui/DragonLogo';
import { RELIC_STONE_DEFS } from './world/collectibles';
import type { PortfolioLandmarkData } from './world/portfolioData';
import { initWorldScene, type WorldSceneController } from './world/sceneManager';

const LOCATION_LABELS: Record<PortalDestination, string> = {
  base: 'Base Clearing',
  research_runway: 'Island 1 · Foundation & Runway',
  signal_spire: 'Island 2 · Signal Spire',
  archive_terrace: 'Island 3 · Archive Terrace',
  foundry_shelf: 'Island 4 · Foundry Shelf',
  summit_stone: 'Summit · Resume Monolith',
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<WorldSceneController | null>(null);

  const [ready, setReady] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedLandmark, setSelectedLandmark] = useState<PortfolioLandmarkData | null>(null);
  const [audioMuted, setAudioMuted] = useState(false);

  // Portal Navigation state
  const [activeLocation, setActiveLocation] = useState<PortalDestination>('base');
  const [portalMenuOpen, setPortalMenuOpen] = useState(false);
  const [portalPrompt, setPortalPrompt] = useState(false);
  const [portalFade, setPortalFade] = useState(0);

  // Relic Stone collectibles HUD state
  const [collectedIds, setCollectedIds] = useState<string[]>([]);
  const [recentStone, setRecentStone] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Respawn mist fade & Summit Dragon Finale visual overlay states
  const [respawnFade, setRespawnFade] = useState(0);
  const [emberFlash, setEmberFlash] = useState(0);
  const [stormFade, setStormFade] = useState(0);
  const [finaleEnding, setFinaleEnding] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let controller: WorldSceneController | null = null;
    try {
      controller = initWorldScene(container, {
        onReady: () => {
          setReady(true);
          // Enter the live sky archipelago immediately (no blocking intro loader!)
          controller?.enterWorld();
        },
        onError: (message) => {
          setErrorMsg(message);
        },
        onSelectLandmark: (data) => {
          setSelectedLandmark(data);
        },
        onCollectRelics: (ids, latestName) => {
          setCollectedIds(ids);
          if (ids.length > 0 && latestName) {
            setRecentStone(latestName);
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
            toastTimerRef.current = window.setTimeout(() => setRecentStone(null), 2600);
          } else {
            setRecentStone(null);
          }
        },
        onActiveLocationChange: (loc) => setActiveLocation(loc),
        onPortalMenuToggle: (open) => setPortalMenuOpen(open),
        onPortalPrompt: (visible) => setPortalPrompt(visible),
        onPortalFade: (op) => setPortalFade(op),
        onRespawnFade: (op) => setRespawnFade(op),
        onEmberFlash: (op) => setEmberFlash(op),
        onStormFade: (op) => setStormFade(op),
        onFinaleEnding: (show) => setFinaleEnding(show),
        onCloseModal: () => setSelectedLandmark(null),
      });
      controllerRef.current = controller;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[world] Initialization failed:', err);
      setErrorMsg(msg);
      setReady(true);
    }

    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      controller?.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Pause voxel player movement while inspecting landmark cards or Summit Resume modal
  useEffect(() => {
    controllerRef.current?.setModalOpen(Boolean(selectedLandmark));
  }, [selectedLandmark]);

  const handleOpenPortalMenu = () => {
    controllerRef.current?.setPortalMenuOpen(true);
  };

  const handleClosePortalMenu = () => {
    controllerRef.current?.setPortalMenuOpen(false);
  };

  const handleSelectDestination = (dest: PortalDestination) => {
    if (dest === activeLocation) {
      controllerRef.current?.setPortalMenuOpen(false);
      return;
    }
    controllerRef.current?.teleportToLocation(dest);
  };

  const handleCloseLandmark = () => {
    setSelectedLandmark(null);
    controllerRef.current?.clearSelectedLandmark();
  };

  const handleToggleAudio = () => {
    const next = !audioMuted;
    setAudioMuted(next);
    controllerRef.current?.setAudioMuted(next);
  };

  const handleDownloadResumeFinale = () => {
    controllerRef.current?.triggerResumeFinale();
  };

  const handleReplayClimb = () => {
    setFinaleEnding(false);
    setStormFade(0);
    setEmberFlash(0);
    setSelectedLandmark(null);
    setPortalMenuOpen(false);
    controllerRef.current?.replayClimb();
  };

  const handleDownloadAgain = () => {
    controllerRef.current?.downloadResumePdf();
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#9aa7b0] select-none">
      {/* Dedicated isolated WebGL canvas host — opens directly into the live 3D world */}
      <div ref={mountRef} className="h-full w-full" aria-label="Satara basalt 3D terrain viewport" />

      {/* Top-left custom generated Dragon Crest emblem + active location + Relic Stone HUD */}
      {!finaleEnding && (
        <header className="pointer-events-none fixed top-4 left-4 z-10 flex flex-col gap-2">
          <div className="flex items-center gap-2.5">
            <DragonLogo className="h-10 w-10" />
            <div>
              <h1
                className="text-[16px] leading-tight font-medium tracking-[0.04em] text-[#f5efe3] drop-shadow-[0_1px_6px_rgba(8,10,14,0.82)]"
                style={{ fontFamily: "'Shippori Mincho', Georgia, serif" }}
              >
                Hardik Kawale
              </h1>
              <p className="font-mono text-[9.5px] tracking-[0.12em] text-[#e0d8c8]/92 uppercase drop-shadow-[0_1px_4px_rgba(8,10,14,0.75)]">
                {ready ? LOCATION_LABELS[activeLocation] : 'Preparing archipelago...'}
              </p>
            </div>
          </div>

          {/* Mineral Relic Stones counter (X / 5) */}
          <div
            aria-label={`Relic Stones collected: ${collectedIds.length} of ${RELIC_STONE_DEFS.length}`}
            className="flex w-fit items-center gap-2 rounded-[2px] border border-[#e6dcc8]/18 bg-[#0e1014]/78 px-2.5 py-1.5 backdrop-blur-sm"
          >
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {RELIC_STONE_DEFS.map((stone) => {
                const owned = collectedIds.includes(stone.id);
                return (
                  <svg
                    key={stone.id}
                    viewBox="0 0 16 20"
                    className="h-3.5 w-3 transition-transform duration-200"
                    style={{ transform: owned ? 'scale(1.1)' : 'scale(0.95)' }}
                  >
                    <polygon
                      points="8,1 14,10 8,19 2,10"
                      fill={owned ? stone.color : 'rgba(20,24,28,0.65)'}
                      stroke={owned ? '#f5ecd8' : 'rgba(180,194,206,0.35)'}
                      strokeWidth={owned ? 1.15 : 1}
                    />
                    {owned && <polygon points="8,4 11,10 8,12 5,10" fill="rgba(255,255,255,0.42)" />}
                  </svg>
                );
              })}
            </div>
            <span className="font-mono text-[10.5px] font-medium text-[#e9e2d4] tabular-nums">
              {collectedIds.length} / {RELIC_STONE_DEFS.length}
            </span>
          </div>

          {recentStone && (
            <p className="w-fit rounded-[2px] border border-[#d43b22]/45 bg-[#160e0d]/88 px-2.5 py-1 font-mono text-[10px] text-[#f3dfd1]">
              {recentStone} claimed
            </p>
          )}
        </header>
      )}

      {/* Top-right compact Portals button */}
      {ready && !finaleEnding && (
        <div className="pointer-events-auto fixed top-4 right-4 z-10 flex items-center gap-2">
          <button
            type="button"
            onClick={handleOpenPortalMenu}
            aria-label="Open island portals menu"
            className="inline-flex items-center gap-2 rounded-[2px] border border-[#e6dcc8]/24 bg-[#0e1116]/86 px-3 py-1.5 font-mono text-[10.5px] tracking-[0.06em] text-[#f0e9db] transition-colors hover:border-[#d43b22]/65 hover:bg-[#1a1110]/92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e04826]"
          >
            <Compass className="h-3.5 w-3.5 text-[#ea5730]" strokeWidth={1.85} aria-hidden="true" />
            <span>[M] Portals</span>
          </button>
        </div>
      )}

      {/* Bottom-center contextual portal prompt */}
      {ready && !finaleEnding && !portalMenuOpen && !selectedLandmark && portalPrompt && (
        <div className="pointer-events-auto fixed bottom-16 left-1/2 z-10 -translate-x-1/2">
          <button
            type="button"
            onClick={handleOpenPortalMenu}
            className="rounded-[2px] border border-[#e6dcc8]/30 bg-[#0d1117]/88 px-4 py-2 font-mono text-[11px] tracking-[0.08em] text-[#f5efe3] shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-sm transition-colors hover:border-[#ea5730] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e04826]"
          >
            [E] Enter Portal
          </button>
        </div>
      )}

      {/* Selected portfolio landmark inspection card or monumental Summit Resume Modal */}
      {!finaleEnding &&
        (selectedLandmark?.id === 'summit_resume' ? (
          <SummitResumeModal
            open
            onClose={handleCloseLandmark}
            onDownloadResume={handleDownloadResumeFinale}
          />
        ) : (
          <LandmarkCard landmark={selectedLandmark} onClose={handleCloseLandmark} />
        ))}

      {/* Quiet contextual bottom-left control hint */}
      {ready && !selectedLandmark && !portalMenuOpen && !finaleEnding && (
        <div className="pointer-events-none fixed bottom-4 left-4 z-10 hidden items-center gap-2 rounded-[2px] bg-[#0b0d11]/60 px-2.5 py-1 font-mono text-[10.5px] text-[#e6dfd1]/90 backdrop-blur-[2px] sm:flex">
          <span>WASD move</span>
          <span aria-hidden="true">/</span>
          <span>Shift sprint</span>
          <span aria-hidden="true">/</span>
          <span>Space jump</span>
          <span aria-hidden="true">/</span>
          <span>Drag look</span>
          <span aria-hidden="true">/</span>
          <span>E Portal</span>
          <span aria-hidden="true">/</span>
          <span>M Map</span>
        </div>
      )}

      {/* Subtle bottom-right audio toggle */}
      {ready && !finaleEnding && (
        <button
          type="button"
          onClick={handleToggleAudio}
          aria-label={audioMuted ? 'Unmute world audio' : 'Mute world audio'}
          aria-pressed={!audioMuted}
          className="pointer-events-auto fixed right-4 bottom-4 z-10 flex items-center gap-1.5 rounded-[2px] border border-[#e6dcc8]/18 bg-[#0e1014]/86 px-2.5 py-1.5 font-mono text-[10.5px] text-[#e4ddd0] transition-colors hover:border-[#d43b22]/60 hover:text-[#f6efe2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e04826]"
        >
          {audioMuted ? (
            <>
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sound off</span>
            </>
          ) : (
            <>
              <Volume2 className="h-3.5 w-3.5 text-[#ea5730]" aria-hidden="true" />
              <span>Audio on</span>
            </>
          )}
        </button>
      )}

      {/* Island Selector Overlay */}
      <PortalMenu
        open={portalMenuOpen && !finaleEnding}
        activeLocation={activeLocation}
        onSelect={handleSelectDestination}
        onClose={handleClosePortalMenu}
      />

      {/* Smooth 0.4s mist fade teleport veil */}
      {portalFade > 0.005 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-30 bg-[#1a222b]"
          style={{ opacity: portalFade }}
        />
      )}

      {/* Silent mist respawn veil if player falls off an island */}
      {respawnFade > 0.005 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-20 bg-[#9aa7b0]"
          style={{ opacity: respawnFade }}
        />
      )}

      {/* Brief warm-ember strike flash on Summit Dragon Finale lunge impact */}
      {emberFlash > 0.005 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-30 bg-[#e86b35]"
          style={{ opacity: emberFlash }}
        />
      )}

      {/* Dark obsidian storm fade as impacts settle */}
      {stormFade > 0.005 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-30 bg-[#07080a]"
          style={{ opacity: stormFade }}
        />
      )}

      {/* Stage 5 Editorial Finale Ending Screen */}
      <FinaleOverlay
        visible={finaleEnding}
        onReplay={handleReplayClimb}
        onDownloadAgain={handleDownloadAgain}
      />

      {/* Explicit error surface if any GLB or WebGL error occurs */}
      {errorMsg && (
        <div
          role="alert"
          className="pointer-events-auto fixed right-4 bottom-14 z-30 max-w-sm rounded-sm border border-[#7c2d12]/40 bg-[#2a1a15]/95 px-3.5 py-2.5 text-xs text-[#fed7aa]"
        >
          <p className="font-medium">Asset or WebGL issue</p>
          <p className="mt-1 text-[11px] text-[#fdba74]/90">{errorMsg}</p>
        </div>
      )}
    </main>
  );
}
