import React, { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { LayoutConfig, ShowSeat } from '../../types';
import { AuditoriumArchitecture, type RowStepInfo } from './AuditoriumArchitecture';
import { InstancedAudience, type AudienceMode } from './InstancedAudience';
import { InstancedSeats } from './InstancedSeats';

export type CameraPreset = 'REAR_OVERVIEW' | 'FRONT_OVERVIEW' | 'SIDE_ANGLE' | 'FIRST_PERSON_SEAT' | 'FREE_ORBIT';

interface AuditoriumSceneProps {
  layout: LayoutConfig;
  seats: ShowSeat[];
  selectedSeatIds: number[];
  recommendedSeatIds?: number[];
  editorSelectedSeatId?: number | null;
  cameraPreset: CameraPreset;
  cameraResetNonce?: number;
  previewSeat?: ShowSeat | null;
  movieMode: boolean;
  lightsOn?: boolean;
  discoMode?: boolean;
  laserMode?: boolean;
  audienceMode?: AudienceMode;
  screenBrightness: number;
  ceilingLight: number;
  wallLight: number;
  aspectRatio: string;
  customProjectionUrl: string | null;
  onSeatClick: (seat: ShowSeat) => void;
  onSeatHover?: (seat: ShowSeat | null) => void;
  onRenderFallback?: () => void;
}

class SceneErrorBoundary extends Component<{ fallback: React.ReactNode; children: React.ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function CameraRig({
  preset,
  resetNonce,
  layout,
  previewSeat,
  rowElevations,
}: {
  preset: CameraPreset;
  resetNonce: number;
  layout: LayoutConfig;
  previewSeat?: ShowSeat | null;
  rowElevations: { z: number; y: number }[];
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const animRef = useRef<{ active: boolean; pos: THREE.Vector3; target: THREE.Vector3 }>({
    active: false,
    pos: new THREE.Vector3(0, 6.2, 13.5),
    target: new THREE.Vector3(0, layout.screen_y_m, layout.screen_z_m),
  });

  // Trigger camera glide ONLY on explicit preset/reset button clicks or seat-preview entry
  const lastTriggerRef = useRef<string>('');
  useEffect(() => {
    const triggerKey = `${preset}|${resetNonce}|${preset === 'FIRST_PERSON_SEAT' ? previewSeat?.seat_id ?? '' : ''}`;
    if (triggerKey === lastTriggerRef.current) return;
    lastTriggerRef.current = triggerKey;

    let pos = new THREE.Vector3(0, 6.4, 13.4);
    let target = new THREE.Vector3(0, layout.screen_y_m - 0.5, layout.screen_z_m);

    if (preset === 'FRONT_OVERVIEW') {
      pos = new THREE.Vector3(0, 5.4, layout.screen_z_m + 3.4);
      target = new THREE.Vector3(0, 2.2, 4.0);
    } else if (preset === 'SIDE_ANGLE') {
      pos = new THREE.Vector3(-layout.width_m / 2 + 2.4, 5.2, 8.8);
      target = new THREE.Vector3(0.5, layout.screen_y_m - 0.3, layout.screen_z_m + 1.0);
    } else if (preset === 'FIRST_PERSON_SEAT' && previewSeat) {
      // Accurate human eye position inside the selected chair
      const eye = new THREE.Vector3(previewSeat.x, previewSeat.y + 1.05, previewSeat.z - 0.05);
      const screenCenter = new THREE.Vector3(0, layout.screen_y_m, layout.screen_z_m);
      const lookDir = screenCenter.clone().sub(eye).normalize();
      pos = eye;
      // Place OrbitControls pivot 0.35m ahead of the eye so manual mouse drag turns head naturally!
      target = eye.clone().add(lookDir.multiplyScalar(0.35));
    } else if (preset === 'REAR_OVERVIEW') {
      pos = new THREE.Vector3(0, 6.4, 13.4);
      target = new THREE.Vector3(0, layout.screen_y_m - 0.5, layout.screen_z_m);
    }

    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = preset === 'FIRST_PERSON_SEAT' ? 58 : 50;
      camera.updateProjectionMatrix();
    }

    animRef.current = { active: true, pos, target };
  }, [preset, resetNonce, previewSeat, layout.screen_y_m, layout.screen_z_m, layout.width_m, camera]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (animRef.current.active) {
      const alpha = Math.min(1, delta * 6.5);
      camera.position.lerp(animRef.current.pos, alpha);
      if (controls) {
        controls.target.lerp(animRef.current.target, alpha);
        controls.update();
      } else {
        camera.lookAt(animRef.current.target);
      }
      if (camera.position.distanceTo(animRef.current.pos) < 0.03) {
        camera.position.copy(animRef.current.pos);
        if (controls) {
          controls.target.copy(animRef.current.target);
          controls.update();
        }
        animRef.current.active = false;
      }
    }

    // Clamp camera dynamically above the raked floor/riser height at its Z coordinate
    const getFloorY = (zPos: number) => {
      let yFloor = 0.1;
      for (const r of rowElevations) {
        if (zPos >= r.z - 0.75) {
          yFloor = Math.max(yFloor, r.y);
        }
      }
      return yFloor;
    };

    const maxW = layout.width_m / 2 - 0.85;
    const minZ = layout.screen_z_m + 1.4;
    const maxZ = layout.screen_z_m + layout.depth_m - 1.5;
    camera.position.x = THREE.MathUtils.clamp(camera.position.x, -maxW, maxW);
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, minZ, maxZ);
    const minCamY = preset === 'FIRST_PERSON_SEAT' ? getFloorY(camera.position.z) + 0.85 : getFloorY(camera.position.z) + 1.15;
    camera.position.y = THREE.MathUtils.clamp(camera.position.y, minCamY, layout.height_m - 0.75);

    if (controlsRef.current && preset !== 'FIRST_PERSON_SEAT') {
      controlsRef.current.target.x = THREE.MathUtils.clamp(controlsRef.current.target.x, -maxW, maxW);
      controlsRef.current.target.z = THREE.MathUtils.clamp(controlsRef.current.target.z, layout.screen_z_m, maxZ);
      controlsRef.current.target.y = THREE.MathUtils.clamp(
        controlsRef.current.target.y,
        getFloorY(controlsRef.current.target.z) + 0.35,
        layout.height_m - 0.9
      );
    }
  });

  const inSeat = preset === 'FIRST_PERSON_SEAT';

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableRotate
      enablePan={!inSeat}
      enableZoom={!inSeat}
      rotateSpeed={inSeat ? 0.55 : 0.75}
      enableDamping
      dampingFactor={0.08}
      minDistance={inSeat ? 0.1 : 1.5}
      maxDistance={inSeat ? 1.5 : 22}
      minPolarAngle={0.14}
      maxPolarAngle={inSeat ? Math.PI * 0.68 : Math.PI * 0.485}
      onStart={() => {
        animRef.current.active = false;
      }}
    />
  );
}

export function AuditoriumScene({
  layout,
  seats,
  selectedSeatIds,
  recommendedSeatIds = [],
  editorSelectedSeatId = null,
  cameraPreset,
  cameraResetNonce = 0,
  previewSeat = null,
  movieMode,
  lightsOn = true,
  discoMode = false,
  laserMode = false,
  audienceMode = 'OFF',
  screenBrightness,
  ceilingLight,
  wallLight,
  aspectRatio,
  customProjectionUrl,
  onSeatClick,
  onSeatHover,
  onRenderFallback,
}: AuditoriumSceneProps) {
  const [webglSupported] = useState(() => {
    try {
      const c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch {
      return false;
    }
  });

  const { rowElevations, rowStepInfos } = useMemo(() => {
    const byRow = new Map<
      string,
      { z: number; y: number; left: number[]; center: number[]; right: number[] }
    >();
    for (const s of seats) {
      let entry = byRow.get(s.row_label);
      if (!entry) {
        entry = { z: s.z, y: s.y, left: [], center: [], right: [] };
        byRow.set(s.row_label, entry);
      }
      if (s.block_name === 'LEFT') entry.left.push(s.seat_number);
      else if (s.block_name === 'RIGHT') entry.right.push(s.seat_number);
      else entry.center.push(s.seat_number);
    }
    const fmtRange = (nums: number[]) => {
      if (!nums.length) return '';
      const min = Math.min(...nums);
      const max = Math.max(...nums);
      return min === max ? `(${min})` : `(${min}-${max})`;
    };
    const sorted = Array.from(byRow.entries()).sort((a, b) => a[1].z - b[1].z);
    return {
      rowElevations: sorted.map(([, v]) => ({ z: v.z, y: v.y })),
      rowStepInfos: sorted.map(([rowLabel, v]): RowStepInfo => ({
        rowLabel,
        z: v.z,
        y: v.y,
        leftRange: fmtRange(v.left),
        centerRange: fmtRange(v.center),
        rightRange: fmtRange(v.right),
      })),
    };
  }, [seats]);

  const aislePositions = useMemo(() => {
    const leftSeats = seats.filter((s) => s.block_name === 'LEFT');
    const centerSeats = seats.filter((s) => s.block_name === 'CENTER');
    const rightSeats = seats.filter((s) => s.block_name === 'RIGHT');
    const maxLeft = leftSeats.length ? Math.max(...leftSeats.map((s) => s.x)) : -5.5;
    const minCenter = centerSeats.length ? Math.min(...centerSeats.map((s) => s.x)) : -4.2;
    const maxCenter = centerSeats.length ? Math.max(...centerSeats.map((s) => s.x)) : 4.2;
    const minRight = rightSeats.length ? Math.min(...rightSeats.map((s) => s.x)) : 5.5;
    return {
      leftAisleX: (maxLeft + minCenter) / 2,
      rightAisleX: (maxCenter + minRight) / 2,
    };
  }, [seats]);

  if (!webglSupported) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 p-6 text-center">
        <p className="text-sm font-medium text-zinc-200">WebGL 3D context unavailable in this browser/device.</p>
        <p className="mt-1 text-xs text-zinc-400">Switch to the synchronized 2D Accessibility Seat Map to continue booking.</p>
        {onRenderFallback && (
          <button
            onClick={onRenderFallback}
            className="mt-4 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
          >
            Open 2D Seat Map
          </button>
        )}
      </div>
    );
  }

  return (
    <SceneErrorBoundary
      fallback={
        <div className="flex h-full items-center justify-center bg-zinc-950 text-sm text-zinc-400">
          3D Renderer encountered an error. Please use the 2D Seat Map mode.
        </div>
      }
    >
      <div className="relative h-full w-full overflow-hidden rounded-xl bg-[#070709] cursor-grab active:cursor-grabbing">
        <Canvas
          shadows
          dpr={[1, 1.5]}
          camera={{ position: [0, 6.4, 13.4], fov: 50, near: 0.15, far: 90 }}
          gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.12 }}
        >
          <color attach="background" args={['#060608']} />
          <fog attach="fog" args={['#060608', 26, 52]} />

          {/* Smooth Multi-Point Cinema Lighting Rig */}
          <ambientLight intensity={!lightsOn ? 0.06 : movieMode ? 0.2 : 0.48} color="#f1f5f9" />
          <hemisphereLight intensity={!lightsOn ? 0.06 : movieMode ? 0.22 : 0.55} color="#fecdd3" groundColor="#18181b" />
          <directionalLight
            position={[4, layout.height_m - 1, 8]}
            intensity={!lightsOn ? 0.08 : movieMode ? 0.3 : 0.95}
            color="#fff1f2"
            castShadow
            shadow-mapSize={[512, 512]}
          />
          <directionalLight position={[-6, 6, -4]} intensity={!lightsOn ? 0.05 : movieMode ? 0.18 : 0.45} color="#fde68a" />
          <pointLight position={[-layout.width_m / 2 + 2.2, 6.2, -3]} color="#fbbf24" intensity={(!lightsOn ? 0.05 : movieMode ? 1.4 : 4.2) * wallLight} distance={18} />
          <pointLight position={[layout.width_m / 2 - 2.2, 6.2, -3]} color="#fbbf24" intensity={(!lightsOn ? 0.05 : movieMode ? 1.4 : 4.2) * wallLight} distance={18} />
          <pointLight position={[0, layout.height_m - 1.2, 0]} color="#ef4444" intensity={(!lightsOn ? 0.05 : movieMode ? 1.6 : 5.5) * ceilingLight} distance={24} />

          <Suspense fallback={null}>
            <AuditoriumArchitecture
              widthM={layout.width_m}
              depthM={layout.depth_m}
              heightM={layout.height_m}
              screenWidthM={layout.screen_width_m}
              screenHeightM={layout.screen_height_m}
              screenZM={layout.screen_z_m}
              screenYM={layout.screen_y_m}
              aspectRatio={aspectRatio}
              screenBrightness={screenBrightness}
              ceilingLight={ceilingLight}
              wallLight={wallLight}
              ambientLight={!lightsOn ? 0.05 : movieMode ? 0.2 : 0.6}
              movieMode={movieMode}
              lightsOn={lightsOn}
              discoMode={discoMode}
              laserMode={laserMode}
              customProjectionUrl={customProjectionUrl}
              rowElevations={rowElevations}
              rowStepInfos={rowStepInfos}
              leftAisleX={aislePositions.leftAisleX}
              rightAisleX={aislePositions.rightAisleX}
            />
            <InstancedSeats
              seats={seats}
              selectedSeatIds={selectedSeatIds}
              recommendedSeatIds={recommendedSeatIds}
              editorSelectedSeatId={editorSelectedSeatId}
              onSeatClick={onSeatClick}
              onSeatHover={onSeatHover}
            />
            <InstancedAudience
              seats={seats}
              mode={audienceMode}
              excludeSeatId={cameraPreset === 'FIRST_PERSON_SEAT' ? previewSeat?.seat_id : null}
            />
          </Suspense>

          <CameraRig
            preset={cameraPreset}
            resetNonce={cameraResetNonce}
            layout={layout}
            previewSeat={previewSeat}
            rowElevations={rowElevations}
          />
        </Canvas>

        {/* Manual Orbit Hint Badge */}
        <div className="pointer-events-none absolute right-3 top-3 rounded-md border border-zinc-800/80 bg-[#0d0d12]/80 px-2.5 py-1 text-[10px] text-zinc-400">
          {cameraPreset === 'FIRST_PERSON_SEAT' && previewSeat
            ? `Seated in ${previewSeat.seat_code} · Drag to look around · ${previewSeat.distance_m}m · ${previewSeat.horiz_angle_deg}° angle · ${previewSeat.screen_fov_deg}° FOV`
            : 'Drag anywhere to rotate 360° · Scroll to zoom · Right-drag to pan'}
        </div>
      </div>
    </SceneErrorBoundary>
  );
}
