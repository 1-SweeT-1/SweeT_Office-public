import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, X } from 'lucide-react';
import type { AgentAppearance, RunMode } from '@shared/types';
import floorplanUrl from '../assets/office-floorplan.jpg';
import {
  WORLD_W,
  WORLD_H,
  SpriteDirection,
  findOfficePath,
  getAgentSeat,
  getMeetingSeat,
} from './officePathfinding';
import {
  drawDirectionalPixelSprite,
  resolveAgentAppearance,
  resolveWalkDirection,
} from './characterSprites';

export interface Office3DAgent {
  id: string;
  name: string;
  active?: boolean;
  awaiting?: boolean;
  color?: string;
  statusLabel?: string;
  speechSnippet?: string;
  appearance?: AgentAppearance;
}

interface Office3DModalProps {
  open: boolean;
  onClose: () => void;
  agents: Office3DAgent[];
  isRunning: boolean;
  lang: 'ar' | 'en';
  embedded?: boolean;
  hideHeader?: boolean;
  fitMode?: 'fit' | 'fill';
  selectedAgentId?: string;
  onSelectAgent?: (agentId: string) => void;
  mode?: RunMode;
  activePrompt?: string;
  totalTokens?: number;
}

interface AgentSimState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dir: SpriteDirection;
  walkPhase: number;
  waypoints: Array<{ x: number; y: number }>;
  destKey: string;
  blinkUntil: number;
  nextBlink: number;
}

export const Office3DModal: React.FC<Office3DModalProps> = ({
  open,
  onClose,
  agents,
  isRunning,
  lang,
  embedded = false,
  hideHeader = false,
  fitMode = 'fit',
  selectedAgentId,
  onSelectAgent,
  mode = 'chat',
  activePrompt = '',
  totalTokens = 0,
}) => {
  const isAr = lang === 'ar';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const floorImgRef = useRef<HTMLImageElement | null>(null);
  const simRef = useRef<Map<string, AgentSimState>>(new Map());
  const spriteImgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const viewMetricsRef = useRef({ cw: 640, ch: 360, scale: 0.64, ox: 0, oy: 0 });
  const [labelRects, setLabelRects] = useState<Array<{ id: string; leftPct: number; topPct: number }>>([]);

  const propsRef = useRef({ agents, isRunning, selectedAgentId, mode, isAr, activePrompt, totalTokens, fitMode });
  propsRef.current = { agents, isRunning, selectedAgentId, mode, isAr, activePrompt, totalTokens, fitMode };

  const displayAgents = useMemo(() => {
    if (agents.length > 0) return agents;
    return [
      { id: 'assistant', name: isAr ? 'المساعد العام' : 'Assistant' },
      { id: 'ceo', name: isAr ? 'المدير التنفيذي' : 'CEO' },
    ] as Office3DAgent[];
  }, [agents, isAr]);

  const activeCount = agents.filter((a) => a.active).length;
  const awaitingCount = agents.filter((a) => a.awaiting).length;
  const teamMeeting = isRunning && (mode === 'company' || mode === 'council' || mode === 'chain');

  // Preload static pixel-art office floorplan once
  useEffect(() => {
    if (typeof Image === 'undefined') return;
    const img = new Image();
    img.src = floorplanUrl;
    floorImgRef.current = img;
  }, []);

  // Recompute fallback pill percentage coords whenever roster changes (covers jsdom tests too)
  useEffect(() => {
    const { cw, ch, scale, ox, oy } = viewMetricsRef.current;
    const next = displayAgents.map((ag, idx) => {
      const seat = teamMeeting ? getMeetingSeat(idx) : getAgentSeat(idx);
      const cur = simRef.current.get(ag.id);
      const px = cur ? cur.x : seat.x;
      const py = cur ? cur.y : seat.y;
      const vx = ox + px * scale;
      const vy = oy + py * scale;
      return {
        id: ag.id,
        leftPct: Math.max(4, Math.min(96, (vx / Math.max(1, cw)) * 100)),
        topPct: Math.max(6, Math.min(94, (vy / Math.max(1, ch)) * 100)),
      };
    });
    setLabelRects(next);
  }, [displayAgents, teamMeeting]);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;

    let rafId = 0;
    let lastTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let labelTick = 0;

    const getCustomSpriteImg = (url?: string): HTMLImageElement | null => {
      if (!url || typeof Image === 'undefined') return null;
      let cached = spriteImgCacheRef.current.get(url);
      if (!cached) {
        cached = new Image();
        cached.src = url;
        spriteImgCacheRef.current.set(url, cached);
      }
      return cached.complete && cached.naturalWidth > 0 ? cached : null;
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const t = now / 1000;

      const {
        agents: curAgents,
        isRunning: running,
        selectedAgentId: selId,
        mode: curMode,
        activePrompt: curPrompt,
        totalTokens: curTokens,
      } = propsRef.current;
      const roster =
        curAgents.length > 0
          ? curAgents
          : [{ id: 'assistant', name: propsRef.current.isAr ? 'المساعد العام' : 'Assistant' }];

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(320, Math.round(canvas.clientWidth || 720));
      const ch = Math.max(220, Math.round(canvas.clientHeight || 420));
      if (canvas.width !== cw * dpr || canvas.height !== ch * dpr) {
        canvas.width = cw * dpr;
        canvas.height = ch * dpr;
      }

      const scale =
        propsRef.current.fitMode === 'fill'
          ? Math.max(cw / WORLD_W, ch / WORLD_H)
          : Math.min(cw / WORLD_W, ch / WORLD_H);
      const ox = (cw - WORLD_W * scale) / 2;
      const oy = (ch - WORLD_H * scale) / 2;
      viewMetricsRef.current = { cw, ch, scale, ox, oy };

      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.fillStyle = '#0c0e14';
      ctx!.fillRect(0, 0, cw, ch);

      ctx!.save();
      ctx!.translate(ox, oy);
      ctx!.scale(scale, scale);

      // 1. Pixel-art floorplan backdrop
      const floorImg = floorImgRef.current;
      if (floorImg && floorImg.complete && floorImg.naturalWidth > 0) {
        ctx!.drawImage(floorImg, 0, 0, WORLD_W, WORLD_H);
      } else {
        ctx!.fillStyle = '#141720';
        ctx!.fillRect(0, 0, WORLD_W, WORLD_H);
      }

      // 2. Wall Telemetry TV Bezel Overlay (centered in top Engineering monitor bezel)
      ctx!.save();
      const tx = 456;
      const ty = 58;
      const tw = 88;
      const th = 42;
      ctx!.fillStyle = awaitingCount > 0 ? 'rgba(245, 158, 11, 0.16)' : running ? 'rgba(94, 106, 210, 0.18)' : 'rgba(10, 13, 20, 0.45)';
      ctx!.fillRect(tx, ty, tw, th);
      if (running) {
        for (let i = 0; i < 8; i++) {
          const bh = 4 + Math.abs(Math.sin(t * 5 + i * 0.7)) * 18;
          ctx!.fillStyle = awaitingCount > 0 ? '#fbbf24' : '#34d399';
          ctx!.fillRect(tx + 10 + i * 9, ty + th - 6 - bh, 5, bh);
        }
      }
      if (curPrompt || curTokens > 0) {
        const bannerText = [
          curPrompt ? (curPrompt.length > 26 ? `${curPrompt.slice(0, 26)}…` : curPrompt) : '',
          curTokens > 0 ? `${curTokens.toLocaleString()} tok` : '',
        ]
          .filter(Boolean)
          .join(' • ');
        ctx!.font = '600 9.5px Segoe UI, sans-serif';
        const bw = Math.min(280, Math.max(110, ctx!.measureText(bannerText).width + 20));
        ctx!.beginPath();
        ctx!.roundRect(500 - bw / 2, 12, bw, 18, 6);
        ctx!.fillStyle = 'rgba(11, 13, 18, 0.85)';
        ctx!.fill();
        ctx!.strokeStyle = 'rgba(94, 106, 210, 0.45)';
        ctx!.lineWidth = 1;
        ctx!.stroke();
        ctx!.fillStyle = '#e5e7eb';
        ctx!.textAlign = 'center';
        ctx!.fillText(bannerText, 500, 24);
      }
      ctx!.restore();

      const inTeamMeeting = running && (curMode === 'company' || curMode === 'council' || curMode === 'chain');

      // 3. Update grounded A* physics & render overflow pads
      roster.forEach((ag, idx) => {
        const homeSeat = getAgentSeat(idx);
        const destSeat = inTeamMeeting && (ag.active || curMode === 'company') ? getMeetingSeat(idx) : homeSeat;

        if (homeSeat.overflow) {
          ctx!.fillStyle = 'rgba(28, 33, 45, 0.9)';
          ctx!.beginPath();
          ctx!.roundRect(homeSeat.x - 18, homeSeat.y - 22, 36, 12, 3);
          ctx!.fill();
          ctx!.fillStyle = ag.active ? '#34d399' : '#38bdf8';
          ctx!.fillRect(homeSeat.x - 10, homeSeat.y - 20, 20, 5);
        }

        let st = simRef.current.get(ag.id);
        if (!st) {
          st = {
            x: homeSeat.x,
            y: homeSeat.y,
            vx: 0,
            vy: 0,
            dir: homeSeat.dir,
            walkPhase: 0,
            waypoints: [],
            destKey: `${homeSeat.x},${homeSeat.y}`,
            blinkUntil: 0,
            nextBlink: 2.2 + (idx % 5) * 0.9,
          };
          simRef.current.set(ag.id, st);
        }

        if (t >= st.nextBlink) {
          st.blinkUntil = t + 0.14;
          st.nextBlink = t + 3.4 + (idx % 4) * 1.1;
        }

        const dk = `${destSeat.x},${destSeat.y}`;
        if (st.destKey !== dk) {
          st.destKey = dk;
          st.waypoints = findOfficePath({ x: st.x, y: st.y }, destSeat);
        }

        if (st.waypoints.length > 0) {
          const wp = st.waypoints[0];
          const dx = wp.x - st.x;
          const dy = wp.y - st.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 2.5) {
            const speed = 115;
            st.vx = (dx / dist) * speed;
            st.vy = (dy / dist) * speed;
            st.x += st.vx * dt;
            st.y += st.vy * dt;
            st.walkPhase += dt * 11;
            st.dir = resolveWalkDirection(st.vx, st.vy);
          } else {
            st.x = wp.x;
            st.y = wp.y;
            st.waypoints.shift();
            if (st.waypoints.length === 0) {
              st.vx = 0;
              st.vy = 0;
              st.dir = destSeat.dir;
            }
          }
        } else {
          st.vx = 0;
          st.vy = 0;
          st.dir = destSeat.dir;
        }
      });

      // 4. Depth-sort & draw 3-direction sprites (zero idle bounce loops!)
      const sorted = roster
        .map((ag, idx) => ({ ag, idx, seat: getAgentSeat(idx), st: simRef.current.get(ag.id)! }))
        .filter((item) => Boolean(item.st))
        .sort((a, b) => a.st.y - b.st.y);

      for (const { ag, idx, seat, st } of sorted) {
        const moving = Math.hypot(st.vx, st.vy) > 4;
        const stepBob = moving ? Math.abs(Math.sin(st.walkPhase)) * 2.2 : 0;
        const stride = moving ? Math.round(Math.sin(st.walkPhase) * 3.5) : 0;
        const isSel = selId === ag.id;
        const app = resolveAgentAppearance(idx, ag.color, ag.appearance);
        const atSeat = Math.hypot(st.x - seat.x, st.y - seat.y) < 12;

        const rawSpeech = ag.speechSnippet?.trim();
        const bubbleText = ag.awaiting
          ? propsRef.current.isAr
            ? 'ينتظر موافقتك!'
            : 'Needs approval!'
          : ag.active
            ? rawSpeech || ag.statusLabel || (propsRef.current.isAr ? 'يعمل الآن...' : 'Working...')
            : isSel && rawSpeech
              ? rawSpeech
              : undefined;

        const customUrl =
          st.dir === 'back'
            ? ag.appearance?.customSprites?.back
            : st.dir === 'left' || st.dir === 'right'
              ? ag.appearance?.customSprites?.side
              : ag.appearance?.customSprites?.front;
        const customImg = getCustomSpriteImg(customUrl);

        if (customImg && ag.appearance?.designPrompt) {
          ctx!.save();
          ctx!.translate(st.x, st.y - stepBob);
          if (st.dir === 'left') ctx!.scale(-1, 1);
          ctx!.drawImage(customImg, -22, -34, 44, 44);
          ctx!.restore();
          // Overlay status & name badge cleanly
          drawDirectionalPixelSprite(ctx!, st.x, st.y - stepBob, {
            shirt: 'transparent',
            hair: 'transparent',
            skin: 'transparent',
            hairStyle: 'bald',
            dir: st.dir,
            isSelected: isSel,
            statusColor: ag.awaiting ? '#f59e0b' : ag.active ? '#34d399' : undefined,
            bubbleText,
            bubbleWarn: Boolean(ag.awaiting),
            label: roster.length <= 12 || isSel || ag.active ? ag.name : null,
            labelAbove: Boolean(seat.labelAbove && atSeat),
          });
        } else {
          drawDirectionalPixelSprite(ctx!, st.x, st.y - stepBob, {
            shirt: app.shirtColor,
            hair: app.hairColor,
            skin: app.skinTone,
            hairStyle: app.hairStyle,
            acc: app.accessory,
            dir: st.dir,
            stride,
            blink: t < st.blinkUntil,
            isSelected: isSel,
            statusColor: ag.awaiting ? '#f59e0b' : ag.active ? '#34d399' : undefined,
            bubbleText,
            bubbleWarn: Boolean(ag.awaiting),
            label: roster.length <= 12 || isSel || ag.active ? ag.name : null,
            labelAbove: Boolean(seat.labelAbove && atSeat),
          });
        }
      }

      ctx!.restore();

      // Periodically sync DOM clickable hit targets with live positions
      labelTick++;
      if (labelTick % 12 === 1) {
        const rects = roster.map((ag) => {
          const st = simRef.current.get(ag.id);
          const vx = ox + (st?.x ?? 500) * scale;
          const vy = oy + (st?.y ?? 280) * scale;
          return {
            id: ag.id,
            leftPct: Math.max(3, Math.min(97, (vx / Math.max(1, cw)) * 100)),
            topPct: Math.max(5, Math.min(95, (vy / Math.max(1, ch)) * 100)),
          };
        });
        setLabelRects(rects);
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [open]);

  if (!open) return null;

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onSelectAgent || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const { scale, ox, oy } = viewMetricsRef.current;
    const px = (e.clientX - rect.left - ox) / Math.max(0.01, scale);
    const py = (e.clientY - rect.top - oy) / Math.max(0.01, scale);

    let bestId: string | null = null;
    let bestDist = 42;
    displayAgents.forEach((ag, idx) => {
      const seat = getAgentSeat(idx);
      const st = simRef.current.get(ag.id);
      const ax = st ? st.x : seat.x;
      const ay = st ? st.y : seat.y;
      const d = Math.hypot(ax - px, ay - py);
      if (d < bestDist) {
        bestDist = d;
        bestId = ag.id;
      }
    });
    if (bestId) onSelectAgent(bestId);
  };

  const sceneBody = (
    <div
      className="isometric-office"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: '#0c0e14',
      }}
    >
      <canvas
        ref={canvasRef}
        className="live-office-canvas"
        onClick={handleCanvasClick}
        style={{ width: '100%', height: '100%', display: 'block', cursor: onSelectAgent ? 'pointer' : 'default' }}
      />
      {/* Hairline SVG frame overlay */}
      <svg
        aria-hidden="true"
        className="office-hud-overlay"
        viewBox="0 0 960 600"
        preserveAspectRatio="none"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', opacity: 0.22 }}
      >
        <path
          d="M 14 36 L 14 14 L 36 14 M 924 14 L 946 14 L 946 36 M 14 564 L 14 586 L 36 586 M 924 586 L 946 586 L 946 564"
          fill="none"
          stroke="#5e6ad2"
          strokeWidth="1.5"
        />
      </svg>

      {/* Accessible hitboxes & overflow toggle pills over agents */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
        {displayAgents.map((ag, idx) => {
          const r = labelRects.find((x) => x.id === ag.id);
          const seat = getAgentSeat(idx);
          const leftPct = r ? r.leftPct : (seat.x / WORLD_W) * 100;
          const topPct = r ? r.topPct : (seat.y / WORLD_H) * 100;
          return (
            <div
              key={ag.id}
              data-agent-id={ag.id}
              title={ag.name}
              onClick={(e) => {
                e.stopPropagation();
                onSelectAgent?.(ag.id);
              }}
              style={{
                position: 'absolute',
                left: `${leftPct}%`,
                top: `${topPct}%`,
                width: 38,
                height: 44,
                transform: 'translate(-50%, -65%)',
                pointerEvents: onSelectAgent ? 'auto' : 'none',
                cursor: onSelectAgent ? 'pointer' : 'default',
                borderRadius: 10,
              }}
            />
          );
        })}
      </div>
    </div>
  );

  if (embedded) {
    return (
      <div
        className="office-modal"
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          minHeight: 320,
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-lg, 12px)',
          overflow: 'hidden',
          background: '#0c0e14',
          display: 'grid',
          gridTemplateRows: hideHeader ? '1fr' : 'auto 1fr',
        }}
      >
        {!hideHeader && (
          <div className="office-header" style={{ position: 'relative', padding: '7px 12px' }}>
            <div className="office-title" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Activity size={13} className={isRunning ? 'spin-icon' : ''} />
              <span>{isAr ? 'المكتب الحي' : 'Live Office'}</span>
              <span className="office-dot" />
              <span className="muted" style={{ fontSize: 11 }}>
                {isRunning
                  ? isAr
                    ? `يعمل الآن: ${activeCount || 1}${awaitingCount ? ` · بانتظارك: ${awaitingCount}` : ''}`
                    : `Working: ${activeCount || 1}${awaitingCount ? ` · awaiting: ${awaitingCount}` : ''}`
                  : isAr
                    ? 'اضغط على أي شخصية لفتح محادثتها'
                    : 'Click any character to open chat'}
              </span>
            </div>
            <div className="office-hint" style={{ fontSize: 11 }}>
              {agents.length} {isAr ? 'وكلاء' : 'agents'}
            </div>
          </div>
        )}
        {sceneBody}
      </div>
    );
  }

  return (
    <div className="office-overlay" role="dialog" aria-modal="true" aria-label={isAr ? 'المكتب التفاعلي' : 'Live Office'}>
      <div className="office-modal">
        <div className="office-header">
          <div className="office-title">
            <Activity size={15} className={isRunning ? 'spin-icon' : ''} />
            <span>{isAr ? 'المكتب التفاعلي' : 'Live Office'}</span>
            <span className="office-dot" />
            <span className="muted">
              {isRunning
                ? isAr
                  ? `يعمل الآن: ${activeCount || 1} وكيل${awaitingCount ? ` · بانتظار موافقة: ${awaitingCount}` : ''}`
                  : `Working: ${activeCount || 1}${awaitingCount ? ` · awaiting approval: ${awaitingCount}` : ''}`
                : isAr
                  ? 'اضغط على أي وكيل للدخول إلى محادثته'
                  : 'Click any agent to open chat'}
            </span>
          </div>
          <button
            type="button"
            className="btn ghost icon sm"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            title={isAr ? 'إغلاق' : 'Close'}
          >
            <X size={16} />
          </button>
        </div>
        {sceneBody}
      </div>
    </div>
  );
};
