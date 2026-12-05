import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Activity, X } from 'lucide-react';

export interface Office3DAgent {
  id: string;
  name: string;
  active?: boolean;
}

interface Office3DModalProps {
  open: boolean;
  onClose: () => void;
  agents: Office3DAgent[];
  isRunning: boolean;
  lang: 'ar' | 'en';
}

const SHIRT_COLORS = [0x38bdf8, 0x34d399, 0xa78bfa, 0xfbbf24, 0xf472b6, 0x60a5fa];
const SKIN_COLORS = [0xf1c27d, 0xe0ac69, 0xc68642, 0xffdbac];

const DESK_SLOTS: Array<[number, number]> = [
  [-1.3, 1.0],
  [1.2, 1.3],
  [0.2, -1.2],
  [-2.1, -1.0],
  [2.1, -0.5],
  [0.0, 2.3],
];

export const Office3DModal: React.FC<Office3DModalProps> = ({
  open,
  onClose,
  agents,
  isRunning,
  lang,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const labelLayerRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  const isAr = lang === 'ar';

  const displayAgents: Office3DAgent[] =
    agents.length > 0
      ? agents.slice(0, 6)
      : [
          { id: 'mgr', name: isAr ? 'المدير' : 'Manager' },
          { id: 'exec', name: isAr ? 'المنفّذ العام' : 'Lead Executor' },
          { id: 'rev', name: isAr ? 'المراجع' : 'Reviewer' },
        ];

  useEffect(() => {
    if (!open) return;
    const host = hostRef.current;
    const labelLayer = labelLayerRef.current;
    if (!host || !labelLayer) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      setWebglError(true);
      return;
    }

    setWebglError(false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 100);

    // Lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x3f3126, 1.35);
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xfff1d6, 1.15);
    dirLight.position.set(5, 9, 6);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.bias = -0.001;
    scene.add(dirLight);

    // Floor base
    const roomGroup = new THREE.Group();
    scene.add(roomGroup);

    const floorMat = new THREE.MeshStandardMaterial({ color: 0x5c4738, roughness: 0.78 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.22, 6.4), floorMat);
    floor.position.set(0, -0.11, 0);
    floor.receiveShadow = true;
    roomGroup.add(floor);

    // Trim around floor
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x453428, roughness: 0.85 });
    const trim = new THREE.Mesh(new THREE.BoxGeometry(7.36, 0.14, 6.56), trimMat);
    trim.position.set(0, -0.17, 0);
    roomGroup.add(trim);

    // Back wall (slatted wood on left) & window wall on back-right
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.85 });
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.7, 6.4), wallMat);
    leftWall.position.set(-3.51, 1.35, 0);
    leftWall.receiveShadow = true;
    roomGroup.add(leftWall);

    const slatMat = new THREE.MeshStandardMaterial({ color: 0x6f5139, roughness: 0.7 });
    for (let z = -3.0; z <= 3.0; z += 0.24) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.55, 0.12), slatMat);
      slat.position.set(-3.39, 1.28, z);
      slat.castShadow = true;
      slat.receiveShadow = true;
      roomGroup.add(slat);
    }

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.7, 0.18), wallMat);
    backWall.position.set(0, 1.35, -3.11);
    backWall.receiveShadow = true;
    roomGroup.add(backWall);

    // Night windows
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x22354f,
      emissive: 0x16253b,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    for (const wx of [-1.2, 1.4]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.35), glassMat);
      win.position.set(wx, 1.65, -3.0);
      roomGroup.add(win);
    }

    // Bookshelf against left wall
    const shelfMat = new THREE.MeshStandardMaterial({ color: 0x5c422f, roughness: 0.75 });
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.05, 1.9), shelfMat);
    shelf.position.set(-3.08, 0.53, -1.2);
    shelf.castShadow = true;
    shelf.receiveShadow = true;
    roomGroup.add(shelf);

    const bookColors = [0xdc2626, 0x2563eb, 0x16a34a, 0xd97706, 0x9333ea];
    for (let i = 0; i < 8; i++) {
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.3, 0.1),
        new THREE.MeshStandardMaterial({ color: bookColors[i % bookColors.length], roughness: 0.6 })
      );
      book.position.set(-3.06, 1.2, -1.85 + i * 0.16);
      book.castShadow = true;
      roomGroup.add(book);
    }

    // Round meeting table + stool
    const tableTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.75, 0.08, 24),
      new THREE.MeshStandardMaterial({ color: 0x735640, roughness: 0.65 })
    );
    tableTop.position.set(2.0, 0.72, -1.35);
    tableTop.castShadow = true;
    roomGroup.add(tableTop);

    const tableLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.12, 0.7, 12),
      new THREE.MeshStandardMaterial({ color: 0x2d323b })
    );
    tableLeg.position.set(2.0, 0.35, -1.35);
    roomGroup.add(tableLeg);

    const stool = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.42, 16),
      new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.8 })
    );
    stool.position.set(2.6, 0.21, -0.7);
    stool.castShadow = true;
    roomGroup.add(stool);

    // Floor lamps with warm glow
    const createFloorLamp = (x: number, z: number) => {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.04, 1.75, 8),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5 })
      );
      pole.position.set(x, 0.88, z);
      roomGroup.add(pole);

      const shade = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.22, 0.3, 14),
        new THREE.MeshStandardMaterial({
          color: 0xfef3c7,
          emissive: 0xfde68a,
          emissiveIntensity: 0.95,
        })
      );
      shade.position.set(x, 1.78, z);
      roomGroup.add(shade);

      const light = new THREE.PointLight(0xffd99a, 2.2, 6.5);
      light.position.set(x, 1.7, z);
      roomGroup.add(light);
    };
    createFloorLamp(-2.85, 2.35);
    createFloorLamp(2.85, -2.35);

    // Potted low-poly plants
    const createPlant = (x: number, z: number) => {
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.17, 0.34, 12),
        new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.8 })
      );
      pot.position.set(x, 0.17, z);
      pot.castShadow = true;
      roomGroup.add(pot);

      const foliageMat = new THREE.MeshStandardMaterial({
        color: 0x4ade80,
        roughness: 0.75,
        flatShading: true,
      });
      const leaf1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), foliageMat);
      leaf1.position.set(x, 0.62, z);
      leaf1.castShadow = true;
      roomGroup.add(leaf1);

      const leaf2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), foliageMat);
      leaf2.position.set(x + 0.15, 0.9, z - 0.08);
      leaf2.castShadow = true;
      roomGroup.add(leaf2);
    };
    createPlant(2.3, 2.25);
    createPlant(-2.3, -2.35);

    // Desks + Agents
    const actorHeads: Array<{
      id: string;
      name: string;
      group: THREE.Group;
      baseY: number;
      phase: number;
      active: boolean;
    }> = [];

    const rugMat = new THREE.MeshStandardMaterial({ color: 0x313640, roughness: 0.95 });
    const deskMat = new THREE.MeshStandardMaterial({ color: 0x4b4e57, roughness: 0.65 });
    const laptopMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 });
    const screenMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.28,
    });
    const redLampMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.4,
    });

    displayAgents.forEach((ag, idx) => {
      const [dx, dz] = DESK_SLOTS[idx % DESK_SLOTS.length];

      // Rug
      const rug = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.02, 1.5), rugMat);
      rug.position.set(dx, 0.01, dz);
      rug.receiveShadow = true;
      roomGroup.add(rug);

      // Desk
      const desk = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.08, 0.72), deskMat);
      desk.position.set(dx, 0.68, dz + 0.15);
      desk.castShadow = true;
      desk.receiveShadow = true;
      roomGroup.add(desk);

      for (const lx of [-0.56, 0.56]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.68, 0.6), deskMat);
        leg.position.set(dx + lx, 0.34, dz + 0.15);
        leg.castShadow = true;
        roomGroup.add(leg);
      }

      // Laptop
      const laptopBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.28), laptopMat);
      laptopBase.position.set(dx, 0.73, dz + 0.12);
      roomGroup.add(laptopBase);

      const laptopScreen = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.02), screenMat);
      laptopScreen.position.set(dx, 0.87, dz + 0.25);
      laptopScreen.rotation.x = -0.22;
      roomGroup.add(laptopScreen);

      // Small red desk lamp
      const miniLamp = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.14, 10), redLampMat);
      miniLamp.position.set(dx + 0.45, 0.85, dz + 0.1);
      roomGroup.add(miniLamp);

      // Character seated behind desk
      const charGroup = new THREE.Group();
      charGroup.position.set(dx, 0, dz - 0.32);
      roomGroup.add(charGroup);

      const torso = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.22, 0.52, 16),
        new THREE.MeshStandardMaterial({
          color: SHIRT_COLORS[idx % SHIRT_COLORS.length],
          roughness: 0.7,
        })
      );
      torso.position.y = 0.64;
      torso.castShadow = true;
      charGroup.add(torso);

      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.19, 18, 18),
        new THREE.MeshStandardMaterial({
          color: SKIN_COLORS[idx % SKIN_COLORS.length],
          roughness: 0.65,
        })
      );
      head.position.y = 1.07;
      head.castShadow = true;
      charGroup.add(head);

      const hair = new THREE.Mesh(
        new THREE.SphereGeometry(0.198, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
        new THREE.MeshStandardMaterial({ color: idx === 1 ? 0x9ca3af : 0x1f2937, roughness: 0.8 })
      );
      hair.position.y = 1.09;
      charGroup.add(hair);

      actorHeads.push({
        id: ag.id,
        name: ag.name,
        group: charGroup,
        baseY: 0,
        phase: idx * 1.4,
        active: Boolean(ag.active || isRunning),
      });
    });

    // Floating HTML labels
    labelLayer.innerHTML = '';
    const labelEls = actorHeads.map(a => {
      const el = document.createElement('div');
      el.textContent = a.name;
      el.style.cssText = [
        'position:absolute',
        'transform:translate(-50%,-100%)',
        'padding:2px 8px',
        'border-radius:999px',
        'font-size:11px',
        'font-weight:600',
        'background:rgba(15,23,42,0.86)',
        'color:#f1f5f9',
        'border:1px solid rgba(255,255,255,0.12)',
        'white-space:nowrap',
        'pointer-events:none',
      ].join(';');
      labelLayer.appendChild(el);
      return el;
    });

    // Camera orbit controls
    let yaw = 0.62;
    let pitch = 0.54;
    let dist = 12.2;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      yaw = Math.max(-0.6, Math.min(1.5, yaw - dx * 0.008));
      pitch = Math.max(0.25, Math.min(1.15, pitch + dy * 0.006));
    };
    const onPointerUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      dist = Math.max(7.5, Math.min(19, dist + e.deltaY * 0.008));
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    const resize = () => {
      const w = host.clientWidth || 760;
      const h = host.clientHeight || 460;
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    let raf = 0;
    const projVec = new THREE.Vector3();
    const start = performance.now();

    const animate = () => {
      const t = (performance.now() - start) * 0.001;
      const cx = Math.sin(yaw) * Math.cos(pitch) * dist;
      const cy = Math.sin(pitch) * dist + 0.6;
      const cz = Math.cos(yaw) * Math.cos(pitch) * dist;
      camera.position.set(cx, cy, cz);
      camera.lookAt(0, 0.75, 0);

      const w = host.clientWidth || 760;
      const h = host.clientHeight || 460;

      actorHeads.forEach((a, i) => {
        const amp = a.active ? 0.035 : 0.012;
        const speed = a.active ? 5.0 : 1.6;
        a.group.position.y = a.baseY + Math.sin(t * speed + a.phase) * amp;

        projVec.set(a.group.position.x, a.group.position.y + 1.48, a.group.position.z);
        projVec.project(camera);
        const sx = (projVec.x * 0.5 + 0.5) * w;
        const sy = (-projVec.y * 0.5 + 0.5) * h;
        const el = labelEls[i];
        if (el) {
          el.style.left = `${sx}px`;
          el.style.top = `${sy}px`;
        }
      });

      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      renderer.dispose();
    };
  }, [open, isRunning, agents.length, lang]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'نشاط الوكلاء' : 'Agent activity'}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(0,0,0,0.62)',
        display: 'grid',
        placeItems: 'center',
        padding: 24,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: 'min(960px, 92vw)',
          height: 'min(580px, 82vh)',
          background: '#1c1e24',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: 16,
          display: 'grid',
          gridTemplateRows: '44px 1fr',
          overflow: 'hidden',
          boxShadow: '0 24px 60px rgba(0,0,0,0.55)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingInline: 16,
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Activity size={15} />
            <strong>{isAr ? 'نشاط الوكلاء' : 'Agent activity'}</strong>
            <span style={{ color: '#94a3b8' }}>·</span>
            <span style={{ color: isRunning ? '#34d399' : '#94a3b8' }}>
              {isRunning
                ? isAr ? 'يعمل الآن' : 'Working now'
                : isAr ? 'لا شيء يعمل الآن' : 'Nothing is running'}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, color: '#94a3b8', fontSize: 12 }}>
            <span>{isAr ? 'اسحب للتدوير · مرّر للتكبير' : 'Drag to rotate · Scroll to zoom'}</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              style={{
                background: 'transparent',
                border: 'none',
                color: '#cbd5e1',
                cursor: 'pointer',
                display: 'inline-flex',
                padding: 4,
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
          {webglError ? (
            <div style={{ display: 'grid', placeItems: 'center', height: '100%', color: '#94a3b8', fontSize: 13 }}>
              {isAr ? 'تعذر تهيئة العرض ثلاثي الأبعاد (WebGL غير متاح).' : 'WebGL unavailable.'}
            </div>
          ) : (
            <>
              <div ref={hostRef} style={{ width: '100%', height: '100%', cursor: 'grab' }} />
              <div
                ref={labelLayerRef}
                style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
};
