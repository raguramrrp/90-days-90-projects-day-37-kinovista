import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';

export interface RowStepInfo {
  rowLabel: string;
  z: number;
  y: number;
  leftRange: string;
  centerRange: string;
  rightRange: string;
}

interface AuditoriumArchitectureProps {
  widthM: number;
  depthM: number;
  heightM: number;
  screenWidthM: number;
  screenHeightM: number;
  screenZM: number;
  screenYM: number;
  aspectRatio: string;
  screenBrightness: number;
  ceilingLight: number;
  wallLight: number;
  ambientLight: number;
  movieMode: boolean;
  lightsOn?: boolean;
  discoMode?: boolean;
  laserMode?: boolean;
  customProjectionUrl: string | null;
  rowElevations: { z: number; y: number }[];
  rowStepInfos?: RowStepInfo[];
  leftAisleX?: number;
  rightAisleX?: number;
}

function createRRScreenFallbackTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 540;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(640, 270, 40, 640, 270, 680);
  grad.addColorStop(0, '#2a1218');
  grad.addColorStop(0.55, '#141118');
  grad.addColorStop(1, '#08080c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 540);

  ctx.strokeStyle = 'rgba(212, 160, 36, 0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, 1224, 484);

  ctx.strokeStyle = 'rgba(229, 45, 50, 0.8)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(640, 250, 118, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 58px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('RR CINEMAS', 640, 260);

  ctx.fillStyle = '#f5d061';
  ctx.font = 'bold 18px Arial, sans-serif';
  ctx.fillText('TIRUNELVELI · SCREEN 1 · 4K RGB LASER · DOLBY ATMOS', 640, 315);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSignboardTexture(
  text: string,
  bg: string,
  fg: string,
  border: string,
  subtext?: string
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = border;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = subtext ? 'bold 48px Arial, sans-serif' : 'bold 58px Arial, sans-serif';
  ctx.fillText(text, 256, subtext ? 64 : 82);
  if (subtext) {
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(subtext, 256, 118);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStepLedTexture(label: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1f1604';
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 504, 88);
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 44px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPleatedCurtainTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const b = document.createElement('canvas');
  b.width = 256;
  b.height = 256;
  const bctx = b.getContext('2d')!;

  for (let x = 0; x < 256; x++) {
    const wave = Math.sin((x / 256) * Math.PI * 18) * 0.5 + 0.5;
    const r = Math.round(92 + wave * 88);
    const g = Math.round(10 + wave * 14);
    const bl = Math.round(18 + wave * 20);
    ctx.fillStyle = `rgb(${r},${g},${bl})`;
    ctx.fillRect(x, 0, 1, 256);

    const bv = Math.round(60 + wave * 175);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, 0, 1, 256);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(b);
  return { map, bump };
}

function createQuiltedAcousticTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#8b1620';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(20, 5, 8, 0.45)';
  ctx.lineWidth = 2;
  for (let i = -256; i < 512; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, 256);
    ctx.lineTo(i + 256, 0);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  return tex;
}

function createPerforatedCeilingTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2d2d36';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#121216';
  for (let y = 4; y < 128; y += 8) {
    for (let x = 4; x < 128; x += 8) {
      ctx.fillRect(x, y, 3, 3);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 20);
  return tex;
}

function RealisticSpeaker({
  position,
  rotation = [0, 0, 0],
  scale = 1,
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
}) {
  return (
    <group position={position} rotation={rotation} scale={scale}>
      {/* Steel Swivel Bracket */}
      <mesh position={[0, 0.04, -0.18]}>
        <boxGeometry args={[0.08, 0.12, 0.14]} />
        <meshStandardMaterial color="#3f3f46" metalness={0.8} roughness={0.28} />
      </mesh>
      {/* Matte Acoustic Cabinet */}
      <mesh>
        <boxGeometry args={[0.38, 0.56, 0.30]} />
        <meshStandardMaterial color="#16161b" roughness={0.55} metalness={0.25} />
      </mesh>
      {/* Front Perforated Grille Frame */}
      <mesh position={[0, 0, 0.152]}>
        <boxGeometry args={[0.34, 0.51, 0.015]} />
        <meshStandardMaterial color="#0b0b0f" roughness={0.82} metalness={0.15} />
      </mesh>
      {/* Lower 10" Woofer Cone + Crimson Trim Ring */}
      <mesh position={[0, -0.09, 0.16]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.115, 0.095, 0.02, 20]} />
        <meshStandardMaterial color="#27272a" roughness={0.45} metalness={0.35} />
      </mesh>
      <mesh position={[0, -0.09, 0.168]}>
        <ringGeometry args={[0.105, 0.122, 24]} />
        <meshStandardMaterial color="#b91c1c" roughness={0.4} metalness={0.5} />
      </mesh>
      {/* Upper High-Frequency Horn Waveguide */}
      <mesh position={[0, 0.13, 0.16]}>
        <boxGeometry args={[0.20, 0.11, 0.02]} />
        <meshStandardMaterial color="#374151" roughness={0.35} metalness={0.55} />
      </mesh>
    </group>
  );
}

function DiscoAndLaserEffects({
  discoMode,
  laserMode,
  screenZM,
  screenYM,
  heightM,
  depthM,
}: {
  discoMode: boolean;
  laserMode: boolean;
  screenZM: number;
  screenYM: number;
  heightM: number;
  depthM: number;
}) {
  const discoGroupRef = useRef<THREE.Group>(null);
  const spot1Ref = useRef<THREE.PointLight>(null);
  const spot2Ref = useRef<THREE.PointLight>(null);
  const laserGroupRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (discoMode && discoGroupRef.current) {
      discoGroupRef.current.rotation.y = t * 1.4;
      if (spot1Ref.current) {
        spot1Ref.current.position.x = Math.sin(t * 2.1) * 7.5;
        spot1Ref.current.position.z = Math.cos(t * 1.6) * 8.0;
        const hues = ['#ef4444', '#3b82f6', '#ec4899', '#10b981', '#f59e0b'];
        spot1Ref.current.color.set(hues[Math.floor(t * 2.5) % hues.length]);
      }
      if (spot2Ref.current) {
        spot2Ref.current.position.x = Math.cos(t * 1.8) * 7.5;
        spot2Ref.current.position.z = Math.sin(t * 2.2) * 7.5;
        const hues2 = ['#22d3ee', '#a855f7', '#f43f5e', '#eab308'];
        spot2Ref.current.color.set(hues2[Math.floor(t * 2.2) % hues2.length]);
      }
    }
    if (laserMode && laserGroupRef.current) {
      laserGroupRef.current.children.forEach((child, idx) => {
        const speed = 0.9 + (idx % 3) * 0.45;
        child.rotation.z = Math.sin(t * speed + idx * 0.8) * 0.45;
        child.rotation.x = Math.cos(t * 0.7 + idx) * 0.08 - 0.14;
      });
    }
  });

  const discoConeGeo = useMemo(() => {
    const g = new THREE.ConeGeometry(1.85, 9.2, 16, 1, true);
    // Shift apex directly to local (0,0,0) so beams originate inside the ceiling disco pod
    g.translate(0, -4.6, 0);
    return g;
  }, []);

  const rearBoothZ = screenZM + depthM - 1.2;

  return (
    <>
      {discoMode && (
        <group>
          <pointLight ref={spot1Ref} position={[0, heightM - 1.4, 0]} intensity={32} distance={34} decay={1.2} />
          <pointLight ref={spot2Ref} position={[0, heightM - 1.4, 2]} intensity={32} distance={34} decay={1.2} />
          {/* Ceiling-Mounted Motorized Disco Rig Flush With Auditorium Ceiling */}
          <group position={[0, heightM - 0.14, 0]}>
            {/* Ceiling Mount Plate & Stem */}
            <mesh>
              <cylinderGeometry args={[0.42, 0.42, 0.08, 20]} />
              <meshStandardMaterial color="#18181b" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh position={[0, -0.18, 0]}>
              <cylinderGeometry args={[0.05, 0.05, 0.36, 12]} />
              <meshStandardMaterial color="#52525b" metalness={0.85} roughness={0.25} />
            </mesh>
            {/* Rotating Multi-Lens Mirror/LED Pod + Beams Anchored Inside Housing */}
            <group ref={discoGroupRef} position={[0, -0.38, 0]}>
              <mesh>
                <sphereGeometry args={[0.28, 18, 14]} />
                <meshStandardMaterial color="#e4e4e7" emissive="#c084fc" emissiveIntensity={0.6} metalness={0.95} roughness={0.12} />
              </mesh>
              {[
                { color: '#ec4899', rot: [0.58, 0, 0.32] },
                { color: '#22d3ee', rot: [0.58, 1.57, -0.32] },
                { color: '#f59e0b', rot: [0.58, 3.14, 0.32] },
                { color: '#a855f7', rot: [0.58, 4.71, -0.32] },
              ].map((beam, i) => (
                <mesh key={i} geometry={discoConeGeo} rotation={beam.rot as [number, number, number]}>
                  <meshBasicMaterial
                    color={beam.color}
                    transparent
                    opacity={0.085}
                    side={THREE.DoubleSide}
                    depthWrite={false}
                    blending={THREE.AdditiveBlending}
                  />
                </mesh>
              ))}
            </group>
          </group>
        </group>
      )}

      {laserMode && (
        <group ref={laserGroupRef} position={[0, heightM - 1.2, rearBoothZ - 0.5]}>
          {[
            { x: -3.2, color: '#ef4444' },
            { x: -1.8, color: '#22d3ee' },
            { x: -0.6, color: '#10b981' },
            { x: 0.6, color: '#f43f5e' },
            { x: 1.8, color: '#38bdf8' },
            { x: 3.2, color: '#a855f7' },
          ].map((ray, idx) => (
            <group key={idx} position={[ray.x, 0, 0]}>
              <mesh position={[0, screenYM * 0.2 - 1.5, -depthM * 0.45]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.015, 0.08, depthM * 0.92, 8]} />
                <meshBasicMaterial
                  color={ray.color}
                  transparent
                  opacity={0.62}
                  depthWrite={false}
                  blending={THREE.AdditiveBlending}
                />
              </mesh>
            </group>
          ))}
        </group>
      )}
    </>
  );
}

export function AuditoriumArchitecture({
  widthM,
  depthM,
  heightM,
  screenWidthM,
  screenHeightM,
  screenZM,
  screenYM,
  aspectRatio,
  screenBrightness,
  ceilingLight,
  wallLight,
  movieMode,
  lightsOn = true,
  discoMode = false,
  laserMode = false,
  customProjectionUrl,
  rowElevations,
  rowStepInfos = [],
  leftAisleX = -4.2,
  rightAisleX = 4.2,
}: AuditoriumArchitectureProps) {
  useGLTF('/models/speaker_cabinet.glb');

  const fallbackScreenTex = useMemo(() => createRRScreenFallbackTexture(), []);
  const curtainTex = useMemo(() => createPleatedCurtainTextures(), []);
  const quiltedTex = useMemo(() => createQuiltedAcousticTexture(), []);
  const ceilingTex = useMemo(() => createPerforatedCeilingTexture(), []);

  // Architectural Signboard Textures
  const marqueeTex = useMemo(
    () => createSignboardTexture('RR CINEMAS', '#450a0a', '#f5d061', '#d4a024', 'TIRUNELVELI · SCREEN 1'),
    []
  );
  const exitLedTex = useMemo(() => createSignboardTexture('EXIT', '#052e16', '#4ade80', '#22c55e'), []);
  const emergencyDoorTex = useMemo(
    () => createSignboardTexture('EMERGENCY EXIT', '#7f1d1d', '#ffffff', '#fca5a5', 'PUSH BAR TO OPEN'),
    []
  );
  const menRestroomTex = useMemo(
    () => createSignboardTexture('← MEN RESTROOM', '#0f172a', '#60a5fa', '#3b82f6', 'WASHROOM · CORRIDOR'),
    []
  );
  const womenRestroomTex = useMemo(
    () => createSignboardTexture('WOMEN RESTROOM →', '#2e1065', '#f472b6', '#ec4899', 'WASHROOM · CORRIDOR'),
    []
  );

  // Per-row yellow step strip LED textures showing exact seat number ranges e.g. A (1-4) · A (5-18)
  const stepTextures = useMemo(() => {
    return rowStepInfos.map((info) => ({
      leftTex: createStepLedTexture(`${info.rowLabel} ${info.leftRange || ''}`.trim()),
      centerRightTex: createStepLedTexture(`${info.rowLabel} ${info.rightRange || info.centerRange || ''}`.trim()),
      centerLabelTex: createStepLedTexture(
        `${info.rowLabel} ${info.centerRange || ''}`.trim()
      ),
    }));
  }, [rowStepInfos]);

  const activeImgUrl = customProjectionUrl || '/posters/rr-cinemas-dooms.jpg';
  const [loadedScreenTex, setLoadedScreenTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let mounted = true;
    const loader = new THREE.TextureLoader();
    loader.load(
      activeImgUrl,
      (tex) => {
        if (!mounted) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        setLoadedScreenTex(tex);
      },
      undefined,
      () => {
        if (mounted) setLoadedScreenTex(null);
      }
    );
    return () => {
      mounted = false;
    };
  }, [activeImgUrl]);

  const activeScreenTex = loadedScreenTex || fallbackScreenTex;

  const { activeW, activeH } = useMemo(() => {
    if (aspectRatio === '1.85:1') {
      return { activeW: Math.min(screenWidthM, screenHeightM * 1.85), activeH: screenHeightM };
    }
    if (aspectRatio === '16:9') {
      return { activeW: Math.min(screenWidthM, screenHeightM * 1.777), activeH: screenHeightM };
    }
    return { activeW: screenWidthM, activeH: Math.min(screenHeightM, screenWidthM / 2.39) };
  }, [aspectRatio, screenWidthM, screenHeightM]);

  const houseMult = lightsOn ? 1.0 : 0.04;
  const ceilingFactor = (movieMode ? 0.22 : 1.0) * ceilingLight * houseMult;
  const wallFactor = (movieMode ? 0.25 : 1.0) * wallLight * houseMult;

  const cofferCols = 4;
  const cofferRows = 7;
  const { cofferPositions, roundLightPositions } = useMemo(() => {
    const coffers: [number, number][] = [];
    const rounds: [number, number][] = [];
    const spanX = widthM - 3.0;
    const spanZ = depthM - 5.2;
    for (let r = 0; r < cofferRows; r++) {
      const z = screenZM + 3.2 + (r + 0.5) * (spanZ / cofferRows);
      for (let c = 0; c < cofferCols; c++) {
        const x = -spanX / 2 + (c + 0.5) * (spanX / cofferCols);
        coffers.push([x, z]);
      }
    }
    // Recessed round ceiling downlights positioned cleanly in the grid gaps between red coffers
    for (let r = 0; r < cofferRows - 1; r++) {
      const z = screenZM + 3.2 + (r + 1) * (spanZ / cofferRows);
      for (let c = 0; c < cofferCols - 1; c++) {
        const x = -spanX / 2 + (c + 1) * (spanX / cofferCols);
        rounds.push([x, z]);
      }
      // Outer ceiling aisle downlights beside outer coffers
      rounds.push([-spanX / 2 + 0.25, z]);
      rounds.push([spanX / 2 - 0.25, z]);
    }
    return { cofferPositions: coffers, roundLightPositions: rounds };
  }, [widthM, depthM, screenZM]);

  const wallBayZ = useMemo(() => {
    const startZ = screenZM + 4.4;
    const endZ = depthM / 2 - 3.0;
    const count = 4;
    return Array.from({ length: count }, (_, i) => startZ + (i + 0.5) * ((endZ - startZ) / count));
  }, [screenZM, depthM]);

  const halfW = widthM / 2;
  const frontWallZ = screenZM - 0.85;
  const rearWallZ = frontWallZ + depthM;
  const topRowY = rowElevations.length > 0 ? rowElevations[rowElevations.length - 1].y : 2.8;

  return (
    <group name="AuditoriumArchitecture">
      {/* Base Floor Slab */}
      <mesh position={[0, -0.05, frontWallZ + depthM / 2]} receiveShadow>
        <boxGeometry args={[widthM, 0.1, depthM]} />
        <meshStandardMaterial color="#160c0e" roughness={0.94} metalness={0.02} />
      </mesh>

      {/* Rear Top Concourse Landing Deck behind last row */}
      <mesh position={[0, topRowY / 2, rearWallZ - 1.35]} receiveShadow>
        <boxGeometry args={[widthM - 0.4, Math.max(0.2, topRowY), 2.4]} />
        <meshStandardMaterial color="#180d11" roughness={0.92} />
      </mesh>

      {/* Raked Stepped Risers + Illuminated Yellow Step Range LED Strips */}
      {rowElevations.map((row, idx) => {
        const stepTex = stepTextures[idx];
        return (
          <group key={`riser-${idx}`}>
            <mesh position={[0, row.y / 2, row.z]} receiveShadow>
              <boxGeometry args={[widthM - 0.4, Math.max(0.08, row.y), 1.12]} />
              <meshStandardMaterial color="#1a0d11" roughness={0.92} metalness={0.02} />
            </mesh>
            {/* Left Aisle Yellow LED Step Strip + Row Range Plaque */}
            <mesh position={[leftAisleX, row.y + 0.012, row.z - 0.5]}>
              <boxGeometry args={[0.96, 0.024, 0.04]} />
              <meshStandardMaterial color="#f59e0b" emissive="#fbbf24" emissiveIntensity={movieMode || !lightsOn ? 1.45 : 0.85} />
            </mesh>
            {stepTex && (
              <>
                <mesh position={[leftAisleX, row.y + 0.018, row.z - 0.34]} rotation={[-Math.PI / 2.6, 0, 0]}>
                  <planeGeometry args={[0.92, 0.18]} />
                  <meshBasicMaterial map={stepTex.leftTex} toneMapped={false} />
                </mesh>
                <mesh position={[leftAisleX + 0.92, row.y + 0.018, row.z - 0.34]} rotation={[-Math.PI / 2.6, 0, 0]}>
                  <planeGeometry args={[0.92, 0.18]} />
                  <meshBasicMaterial map={stepTex.centerLabelTex} toneMapped={false} />
                </mesh>
              </>
            )}

            {/* Right Aisle Yellow LED Step Strip + Row Range Plaque */}
            <mesh position={[rightAisleX, row.y + 0.012, row.z - 0.5]}>
              <boxGeometry args={[0.96, 0.024, 0.04]} />
              <meshStandardMaterial color="#f59e0b" emissive="#fbbf24" emissiveIntensity={movieMode || !lightsOn ? 1.45 : 0.85} />
            </mesh>
            {stepTex && (
              <mesh position={[rightAisleX, row.y + 0.018, row.z - 0.34]} rotation={[-Math.PI / 2.6, 0, 0]}>
                <planeGeometry args={[0.92, 0.18]} />
                <meshBasicMaterial map={stepTex.centerRightTex} toneMapped={false} />
              </mesh>
            )}
          </group>
        );
      })}

      {/* Main Aisle Carpets */}
      {[leftAisleX, rightAisleX].map((ax, i) => (
        <mesh key={`aisle-${i}`} position={[ax, 0.02, frontWallZ + depthM / 2 + 1.5]} rotation={[-0.17, 0, 0]} receiveShadow>
          <boxGeometry args={[1.1, 0.03, depthM - 4.0]} />
          <meshStandardMaterial color="#3b0c14" roughness={0.95} />
        </mesh>
      ))}

      {/* Front Proscenium Wall & Stage Apron */}
      <mesh position={[0, heightM / 2, frontWallZ]} receiveShadow>
        <boxGeometry args={[widthM, heightM, 0.4]} />
        <meshStandardMaterial color="#09090b" roughness={0.88} />
      </mesh>
      <mesh position={[0, 0.55, screenZM + 0.35]} receiveShadow>
        <boxGeometry args={[screenWidthM + 3.0, 1.1, 1.3]} />
        <meshStandardMaterial color="#111115" roughness={0.86} />
      </mesh>

      {/* 3 Front Stage L/C/R Subwoofer & Acoustic Baffle Enclosures */}
      {[-screenWidthM * 0.38, 0, screenWidthM * 0.38].map((sx, idx) => (
        <RealisticSpeaker key={`stage-spk-${idx}`} position={[sx, 0.85, screenZM + 0.92]} scale={1.35} />
      ))}

      {/* Finished Recessed Screen Surround Frame */}
      <mesh position={[0, screenYM, screenZM - 0.08]}>
        <boxGeometry args={[screenWidthM + 0.9, screenHeightM + 0.85, 0.16]} />
        <meshStandardMaterial color="#050507" roughness={0.92} />
      </mesh>

      {/* Active Silver Projection Surface */}
      <mesh position={[0, screenYM, screenZM + 0.03]}>
        <planeGeometry args={[activeW, activeH]} />
        <meshStandardMaterial
          map={activeScreenTex}
          emissiveMap={activeScreenTex}
          emissive="#ffffff"
          emissiveIntensity={screenBrightness}
          roughness={0.38}
          metalness={0.04}
        />
      </mesh>

      {/* Motorized Aspect-Ratio Masking Bars */}
      {activeW < screenWidthM - 0.05 &&
        [-1, 1].map((side) => {
          const maskW = (screenWidthM - activeW) / 2;
          return (
            <mesh key={`mask-${side}`} position={[side * (activeW / 2 + maskW / 2), screenYM, screenZM + 0.05]}>
              <boxGeometry args={[maskW, screenHeightM, 0.06]} />
              <meshStandardMaterial color="#09090c" roughness={0.95} />
            </mesh>
          );
        })}

      {/* Finished Architectural Velvet Screen Pelmet + Gold Trim + RR CINEMAS Marquee */}
      <group position={[0, screenYM + screenHeightM / 2 + 0.44, screenZM + 0.22]}>
        {/* Main Seamless Pleated Velvet Valance Box */}
        <mesh>
          <boxGeometry args={[screenWidthM + 1.8, 0.62, 0.28]} />
          <meshPhysicalMaterial
            map={curtainTex.map}
            bumpMap={curtainTex.bump}
            bumpScale={0.03}
            roughness={0.82}
            sheen={0.45}
            sheenColor="#fda4af"
          />
        </mesh>
        {/* Crisp Lower Architectural Velvet Skirt (no jagged cylinder protrusions) */}
        <mesh position={[0, -0.34, 0.04]}>
          <boxGeometry args={[screenWidthM + 1.65, 0.16, 0.22]} />
          <meshPhysicalMaterial map={curtainTex.map} bumpMap={curtainTex.bump} bumpScale={0.025} roughness={0.84} />
        </mesh>
        {/* Clean Gold Trim Line */}
        <mesh position={[0, -0.43, 0.15]}>
          <boxGeometry args={[screenWidthM + 1.68, 0.045, 0.04]} />
          <meshStandardMaterial color="#d4a024" metalness={0.78} roughness={0.26} />
        </mesh>
        {/* Illuminated RR CINEMAS Proscenium Plaque */}
        <mesh position={[0, 0.02, 0.155]}>
          <planeGeometry args={[2.9, 0.46]} />
          <meshBasicMaterial map={marqueeTex} toneMapped={false} />
        </mesh>
      </group>

      {/* Side Masking Red Velvet Stage Curtains */}
      {[-1, 1].map((side) => (
        <mesh key={`side-curtain-${side}`} position={[side * (screenWidthM / 2 + 0.56), screenYM, screenZM + 0.18]}>
          <boxGeometry args={[0.76, screenHeightM + 0.9, 0.26]} />
          <meshPhysicalMaterial map={curtainTex.map} bumpMap={curtainTex.bump} bumpScale={0.04} roughness={0.85} sheen={0.45} />
        </mesh>
      ))}

      {/* Screen Bounce Point Light */}
      <pointLight
        position={[0, screenYM, screenZM + 3.4]}
        color="#e2e8f0"
        intensity={screenBrightness * 9.5}
        distance={28}
        decay={1.55}
      />

      {/* Left & Right Side Walls with Draped Curtains, 6 Surround Speakers Each, and Emergency Exits */}
      {[-1, 1].map((side) => {
        const wallX = side * halfW;
        const innerX = wallX - side * 0.22;
        const speakerZPositions = Array.from({ length: 6 }, (_, idx) => screenZM + 3.2 + idx * 3.8);

        return (
          <group key={`wall-${side}`}>
            <mesh position={[wallX, heightM / 2, frontWallZ + depthM / 2]} receiveShadow>
              <boxGeometry args={[0.36, heightM, depthM]} />
              <meshStandardMaterial color="#0d0d11" roughness={0.9} />
            </mesh>

            <mesh position={[innerX, 1.3, frontWallZ + depthM / 2]}>
              <boxGeometry args={[0.12, 2.6, depthM - 0.4]} />
              <meshStandardMaterial color="#16161b" roughness={0.82} />
            </mesh>

            {/* Tall warm-amber vertical sconce light strip near front bay */}
            <mesh position={[innerX - side * 0.04, 5.2, screenZM + 2.4]}>
              <boxGeometry args={[0.06, 4.4, 0.16]} />
              <meshStandardMaterial color="#fef08a" emissive="#f59e0b" emissiveIntensity={1.6 * wallFactor} />
            </mesh>

            {wallBayZ.map((bz, bIdx) => {
              const isCurtainBay = bIdx % 2 === 0;
              return (
                <group key={`bay-${side}-${bIdx}`} position={[innerX, 5.4, bz]}>
                  <mesh>
                    <boxGeometry args={[0.08, 4.7, 3.6]} />
                    <meshStandardMaterial color="#b78a28" metalness={0.65} roughness={0.32} />
                  </mesh>

                  {isCurtainBay ? (
                    <>
                      <mesh position={[-side * 0.04, 0, 0]}>
                        <boxGeometry args={[0.04, 4.35, 3.25]} />
                        <meshStandardMaterial
                          color="#fef3c7"
                          emissive="#fbbf24"
                          emissiveIntensity={0.85 * wallFactor}
                          roughness={0.7}
                        />
                      </mesh>
                      {[-1.12, 1.12].map((zOff, idx) => (
                        <mesh key={idx} position={[-side * 0.09, 0, zOff]}>
                          <boxGeometry args={[0.12, 4.3, 0.94]} />
                          <meshPhysicalMaterial
                            map={curtainTex.map}
                            bumpMap={curtainTex.bump}
                            bumpScale={0.04}
                            roughness={0.8}
                            sheen={0.5}
                          />
                        </mesh>
                      ))}
                      <mesh position={[-side * 0.11, 1.7, 0]}>
                        <boxGeometry args={[0.14, 0.9, 3.2]} />
                        <meshPhysicalMaterial map={curtainTex.map} bumpMap={curtainTex.bump} bumpScale={0.04} roughness={0.82} />
                      </mesh>
                    </>
                  ) : (
                    <mesh position={[-side * 0.04, 0, 0]}>
                      <boxGeometry args={[0.06, 4.35, 3.25]} />
                      <meshPhysicalMaterial
                        map={quiltedTex}
                        bumpMap={quiltedTex}
                        bumpScale={0.025}
                        emissive="#7f1d1d"
                        emissiveIntensity={0.24 * wallFactor}
                        roughness={0.85}
                      />
                    </mesh>
                  )}
                </group>
              );
            })}

            {/* 6 Realistic Side-Wall Surround Speakers per Wall */}
            {speakerZPositions.map((sz, idx) => (
              <RealisticSpeaker
                key={`side-spk-${side}-${idx}`}
                position={[innerX - side * 0.28, 4.2 + (idx % 2) * 0.35, sz]}
                rotation={[0.14, (side * -Math.PI) / 2.25, 0]}
              />
            ))}

            {/* Two Side Emergency Exit Doors with Push Bars + Top LED EXIT Signboard */}
            {[screenZM + 5.8, screenZM + 15.2].map((ez, eIdx) => {
              const doorBaseY = eIdx === 0 ? 1.15 : 2.15;
              return (
                <group key={`side-exit-${side}-${eIdx}`} position={[innerX - side * 0.06, doorBaseY, ez]}>
                  {/* Dark steel outer frame */}
                  <mesh>
                    <boxGeometry args={[0.08, 2.32, 1.78]} />
                    <meshStandardMaterial color="#1f2937" metalness={0.6} roughness={0.35} />
                  </mesh>
                  {/* Crimson Fire-Exit Door */}
                  <mesh position={[-side * 0.02, 0, 0]}>
                    <boxGeometry args={[0.06, 2.18, 1.62]} />
                    <meshStandardMaterial color="#991b1b" roughness={0.48} />
                  </mesh>
                  {/* Stainless Panic Push Bar */}
                  <mesh position={[-side * 0.07, -0.05, 0]}>
                    <boxGeometry args={[0.04, 0.08, 1.2]} />
                    <meshStandardMaterial color="#d4d4d8" metalness={0.85} roughness={0.22} />
                  </mesh>
                  {/* Door Emergency Plaque */}
                  <mesh
                    position={[-side * 0.065, 0.45, 0]}
                    rotation={[0, side === -1 ? Math.PI / 2 : -Math.PI / 2, 0]}
                  >
                    <planeGeometry args={[1.05, 0.34]} />
                    <meshBasicMaterial map={emergencyDoorTex} toneMapped={false} />
                  </mesh>
                </group>
              );
            })}
          </group>
        );
      })}

      {/* Rear Auditorium Wall: Projection Booth + 2 Rear Exits + Men/Women Restroom Signs + Rear Surrounds */}
      <group position={[0, heightM / 2, rearWallZ]}>
        <mesh receiveShadow>
          <boxGeometry args={[widthM, heightM, 0.4]} />
          <meshStandardMaterial color="#0b0b0f" roughness={0.9} />
        </mesh>

        {/* Illuminated Projection Booth Port Window */}
        <mesh position={[0, 2.0, -0.22]}>
          <boxGeometry args={[2.5, 0.82, 0.08]} />
          <meshStandardMaterial color="#1e293b" emissive="#93c5fd" emissiveIntensity={0.5} metalness={0.8} roughness={0.15} />
        </mesh>

        {/* Two Rear Exits aligned with Left & Right Aisles */}
        {[leftAisleX, rightAisleX].map((ax, idx) => {
          const doorCenterY = -heightM / 2 + topRowY + 1.15;
          return (
            <group key={`rear-exit-${idx}`} position={[ax, doorCenterY, -0.22]}>
              {/* Outer metallic frame */}
              <mesh>
                <boxGeometry args={[1.82, 2.34, 0.08]} />
                <meshStandardMaterial color="#1f2937" metalness={0.6} roughness={0.35} />
              </mesh>
              {/* Double Crimson Rear Exit Doors */}
              <mesh position={[0, 0, -0.02]}>
                <boxGeometry args={[1.66, 2.2, 0.06]} />
                <meshStandardMaterial color="#991b1b" roughness={0.48} />
              </mesh>
              {/* Center seam */}
              <mesh position={[0, 0, -0.055]}>
                <boxGeometry args={[0.03, 2.2, 0.02]} />
                <meshStandardMaterial color="#18181b" />
              </mesh>
              {/* Panic Push Bars */}
              <mesh position={[0, -0.05, -0.07]}>
                <boxGeometry args={[1.3, 0.08, 0.04]} />
                <meshStandardMaterial color="#e4e4e7" metalness={0.85} roughness={0.2} />
              </mesh>
              {/* Lit Green EXIT LED Sign Board above Rear Door */}
              <mesh position={[0, 1.38, -0.06]} rotation={[0, Math.PI, 0]}>
                <planeGeometry args={[0.92, 0.28]} />
                <meshBasicMaterial map={exitLedTex} toneMapped={false} />
              </mesh>
            </group>
          );
        })}

        {/* Separate Restroom Wayfinding Sign Boards (MEN Left / WOMEN Right) */}
        <mesh position={[leftAisleX - 2.6, -heightM / 2 + topRowY + 2.3, -0.25]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[1.9, 0.56]} />
          <meshBasicMaterial map={menRestroomTex} toneMapped={false} />
        </mesh>
        <mesh position={[rightAisleX + 2.6, -heightM / 2 + topRowY + 2.3, -0.25]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[1.9, 0.56]} />
          <meshBasicMaterial map={womenRestroomTex} toneMapped={false} />
        </mesh>

        {/* 4 Rear Wall Surround Speakers */}
        {[-6.5, -2.2, 2.2, 6.5].map((rx, idx) => (
          <RealisticSpeaker
            key={`rear-spk-${idx}`}
            position={[rx, 1.4, -0.36]}
            rotation={[0.18, Math.PI, 0]}
          />
        ))}
      </group>

      {/* Perforated Acoustic Base Ceiling + Crimson Coffer Grid + Round Downlights */}
      <mesh position={[0, heightM, frontWallZ + depthM / 2]}>
        <boxGeometry args={[widthM, 0.2, depthM]} />
        <meshStandardMaterial map={ceilingTex} roughness={0.85} />
      </mesh>

      {cofferPositions.map(([cx, cz], idx) => (
        <group key={`coffer-${idx}`} position={[cx, heightM - 0.24, cz]}>
          <mesh>
            <boxGeometry args={[3.4, 0.16, 2.3]} />
            <meshStandardMaterial color="#0e0e12" roughness={0.86} />
          </mesh>
          <mesh position={[0, 0.04, 0]}>
            <boxGeometry args={[3.72, 0.08, 2.58]} />
            <meshStandardMaterial color="#dc2626" emissive="#ef4444" emissiveIntensity={2.1 * ceilingFactor} />
          </mesh>
        </group>
      ))}

      {/* Round Recessed Roof Lights Between Red Ceiling Coffers */}
      {roundLightPositions.map(([rx, rz], idx) => (
        <group key={`round-light-${idx}`} position={[rx, heightM - 0.14, rz]}>
          {/* Dark brushed aluminum bezel ring */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.18, 0.24, 24]} />
            <meshStandardMaterial color="#52525b" metalness={0.7} roughness={0.3} side={THREE.DoubleSide} />
          </mesh>
          {/* Warm-white circular LED diffuser */}
          <mesh position={[0, -0.01, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.18, 24]} />
            <meshStandardMaterial
              color="#fef9c3"
              emissive="#fde68a"
              emissiveIntensity={2.6 * ceilingFactor}
            />
          </mesh>
        </group>
      ))}

      {/* 8 Overhead Dolby Atmos Ceiling Speakers */}
      {[-3.4, 3.4].map((sx) =>
        [-7.5, -2.5, 2.5, 7.5].map((sz, i) => (
          <group key={`atmos-${sx}-${i}`} position={[sx, heightM - 0.34, sz]}>
            <mesh>
              <boxGeometry args={[0.48, 0.28, 0.56]} />
              <meshStandardMaterial color="#141419" roughness={0.5} metalness={0.3} />
            </mesh>
            <mesh position={[0, -0.145, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.16, 20]} />
              <meshStandardMaterial color="#27272a" roughness={0.4} metalness={0.4} />
            </mesh>
            <mesh position={[0, -0.148, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.15, 0.175, 20]} />
              <meshStandardMaterial color="#b91c1c" roughness={0.4} />
            </mesh>
          </group>
        ))
      )}

      {/* Animated Disco & Laser Lighting Effects */}
      <DiscoAndLaserEffects
        discoMode={discoMode}
        laserMode={laserMode}
        screenZM={screenZM}
        screenYM={screenYM}
        heightM={heightM}
        depthM={depthM}
      />
    </group>
  );
}
