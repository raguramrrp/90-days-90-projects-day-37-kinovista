import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ThreeEvent } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import type { ShowSeat } from '../../types';

interface InstancedSeatsProps {
  seats: ShowSeat[];
  selectedSeatIds: number[];
  recommendedSeatIds: number[];
  editorSelectedSeatId?: number | null;
  onSeatClick: (seat: ShowSeat) => void;
  onSeatHover?: (seat: ShowSeat | null) => void;
}

const COLOR_AVAILABLE_RED = new THREE.Color('#c81e2b');
const COLOR_SELECTED = new THREE.Color('#10b981');
const COLOR_LOCKED_MINE = new THREE.Color('#0ea5e9');
const COLOR_LOCKED_OTHER = new THREE.Color('#f59e0b');
const COLOR_BOOKED = new THREE.Color('#27272a');
const COLOR_BLOCKED = new THREE.Color('#6b21a8');
const COLOR_RECOMMENDED = new THREE.Color('#34d399');

const COLOR_SHELL_DEFAULT = new THREE.Color('#121216');
const COLOR_SHELL_SELECTED = new THREE.Color('#065f46');
const COLOR_SHELL_BOOKED = new THREE.Color('#18181c');
const COLOR_SHELL_LOCKED = new THREE.Color('#78350f');
const COLOR_SHELL_BLOCKED = new THREE.Color('#3b0764');

function createRRHeadrestBadgeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 144;
  const ctx = c.getContext('2d')!;

  // Rich crimson-tinted charcoal velvet headrest patch
  ctx.fillStyle = '#18141a';
  ctx.fillRect(0, 0, 256, 144);

  // Subtle gold embroidered border
  ctx.strokeStyle = '#d4a024';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 236, 124);

  ctx.strokeStyle = 'rgba(220, 38, 38, 0.65)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, 220, 108);

  // Stylish serif monogram "RR"
  ctx.fillStyle = '#f5d061';
  ctx.font = 'italic bold 76px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RR', 128, 70);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 13px Arial, sans-serif';
  ctx.fillText('CINEMAS', 128, 114);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createVelvetWeaveTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const n = ((x * 37 + y * 91) % 32) - 16;
      const v = Math.max(0, Math.min(255, 128 + n));
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

export function InstancedSeats({
  seats,
  selectedSeatIds,
  recommendedSeatIds,
  editorSelectedSeatId,
  onSeatClick,
  onSeatHover,
}: InstancedSeatsProps) {
  const gltf = useGLTF('/models/cinema_seat.glb') as any;

  const shellRef = useRef<THREE.InstancedMesh>(null);
  const redRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);
  const armRef = useRef<THREE.InstancedMesh>(null);
  const baseRef = useRef<THREE.InstancedMesh>(null);
  const markerRef = useRef<THREE.InstancedMesh>(null);
  const badgeFrontRef = useRef<THREE.InstancedMesh>(null);

  const fabricBump = useMemo(() => createVelvetWeaveTexture(), []);
  const rrBadgeTex = useMemo(() => createRRHeadrestBadgeTexture(), []);

  const geometries = useMemo(() => {
    const n = gltf?.nodes || {};
    return {
      shell: n.BackrestShell?.geometry || new THREE.BoxGeometry(0.46, 0.6, 0.09),
      red: n.RedUpholstery?.geometry || new THREE.BoxGeometry(0.48, 0.35, 0.44),
      head: n.Headrest?.geometry || new THREE.BoxGeometry(0.32, 0.15, 0.09),
      arm: n.ArmrestsAndCupholder?.geometry || new THREE.BoxGeometry(0.54, 0.06, 0.4),
      base: n.PedestalBase?.geometry || new THREE.BoxGeometry(0.24, 0.22, 0.24),
    };
  }, [gltf]);

  const selectedSet = useMemo(() => new Set(selectedSeatIds), [selectedSeatIds]);
  const recSet = useMemo(() => new Set(recommendedSeatIds), [recommendedSeatIds]);
  const count = seats.length;

  useEffect(() => {
    if (!count) return;
    const dummy = new THREE.Object3D();
    const markerDummy = new THREE.Object3D();

    for (let i = 0; i < count; i++) {
      const s = seats[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, THREE.MathUtils.degToRad(s.yaw_deg || 0), 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();

      shellRef.current?.setMatrixAt(i, dummy.matrix);
      redRef.current?.setMatrixAt(i, dummy.matrix);
      headRef.current?.setMatrixAt(i, dummy.matrix);
      armRef.current?.setMatrixAt(i, dummy.matrix);
      baseRef.current?.setMatrixAt(i, dummy.matrix);

      // Position stylized RR badge on the front (-Z) of each headrest only
      const yaw = THREE.MathUtils.degToRad(s.yaw_deg || 0);
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);

      if (badgeFrontRef.current) {
        const fz = 0.143;
        dummy.position.set(s.x + fz * sin, s.y + 0.892, s.z + fz * cos);
        dummy.rotation.set(0, yaw + Math.PI, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        badgeFrontRef.current.setMatrixAt(i, dummy.matrix);
      }

      const isSelected = selectedSet.has(s.seat_id) || editorSelectedSeatId === s.seat_id;
      const isRec = recSet.has(s.seat_id);

      let redCol = COLOR_AVAILABLE_RED;
      let shellCol = COLOR_SHELL_DEFAULT;
      let showMarker = false;
      let markerColor = COLOR_SELECTED;

      if (isSelected) {
        redCol = COLOR_SELECTED;
        shellCol = COLOR_SHELL_SELECTED;
        showMarker = true;
        markerColor = COLOR_SELECTED;
      } else if (s.status === 'BOOKED') {
        redCol = COLOR_BOOKED;
        shellCol = COLOR_SHELL_BOOKED;
      } else if (s.status === 'ADMIN_BLOCKED') {
        redCol = COLOR_BLOCKED;
        shellCol = COLOR_SHELL_BLOCKED;
      } else if (s.status === 'LOCKED') {
        redCol = s.locked_by_me ? COLOR_LOCKED_MINE : COLOR_LOCKED_OTHER;
        shellCol = s.locked_by_me ? COLOR_SHELL_SELECTED : COLOR_SHELL_LOCKED;
        showMarker = true;
        markerColor = redCol;
      } else if (isRec) {
        redCol = COLOR_RECOMMENDED;
        showMarker = true;
        markerColor = COLOR_RECOMMENDED;
      } else if (s.is_accessible) {
        showMarker = true;
        markerColor = COLOR_LOCKED_MINE;
      }

      redRef.current?.setColorAt(i, redCol);
      shellRef.current?.setColorAt(i, shellCol);

      if (markerRef.current) {
        markerDummy.position.set(s.x, s.y + 0.035, s.z);
        markerDummy.rotation.set(-Math.PI / 2, 0, 0);
        markerDummy.scale.setScalar(showMarker ? 1 : 0.0001);
        markerDummy.updateMatrix();
        markerRef.current.setMatrixAt(i, markerDummy.matrix);
        markerRef.current.setColorAt(i, markerColor);
      }
    }

    [shellRef, redRef, headRef, armRef, baseRef, markerRef, badgeFrontRef].forEach((ref) => {
      if (ref.current) {
        ref.current.instanceMatrix.needsUpdate = true;
        if (ref.current.instanceColor) {
          ref.current.instanceColor.needsUpdate = true;
        }
      }
    });
  }, [seats, count, selectedSet, recSet, editorSelectedSeatId]);

  const handlePointerClick = (e: ThreeEvent<MouseEvent>) => {
    // Ignore drag gestures so users can orbit freely starting over any seat
    if (e.delta > 5) return;
    e.stopPropagation();
    if (typeof e.instanceId === 'number' && seats[e.instanceId]) {
      onSeatClick(seats[e.instanceId]);
    }
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (onSeatHover && typeof e.instanceId === 'number' && seats[e.instanceId]) {
      onSeatHover(seats[e.instanceId]);
      document.body.style.cursor = 'pointer';
    }
  };

  const handlePointerOut = () => {
    if (onSeatHover) onSeatHover(null);
    document.body.style.cursor = 'grab';
  };

  if (!count) return null;

  return (
    <group name="InstancedCinemaSeats">
      <instancedMesh
        key={`red-${count}`}
        ref={redRef}
        args={[geometries.red, undefined, count]}
        castShadow
        receiveShadow
        onClick={handlePointerClick}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
      >
        <meshPhysicalMaterial
          roughness={0.82}
          metalness={0.02}
          sheen={0.55}
          sheenRoughness={0.65}
          sheenColor="#fda4af"
          bumpMap={fabricBump}
          bumpScale={0.008}
        />
      </instancedMesh>

      <instancedMesh
        key={`shell-${count}`}
        ref={shellRef}
        args={[geometries.shell, undefined, count]}
        receiveShadow
        onClick={handlePointerClick}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
      >
        <meshPhysicalMaterial
          roughness={0.62}
          metalness={0.08}
          sheen={0.25}
          sheenRoughness={0.7}
          bumpMap={fabricBump}
          bumpScale={0.005}
        />
      </instancedMesh>

      <instancedMesh key={`head-${count}`} ref={headRef} args={[geometries.head, undefined, count]}>
        <meshPhysicalMaterial
          color="#16161b"
          roughness={0.72}
          metalness={0.04}
          sheen={0.35}
          sheenRoughness={0.6}
          bumpMap={fabricBump}
          bumpScale={0.006}
        />
      </instancedMesh>

      <instancedMesh key={`arm-${count}`} ref={armRef} args={[geometries.arm, undefined, count]}>
        <meshStandardMaterial color="#1f1f26" roughness={0.44} metalness={0.22} />
      </instancedMesh>

      <instancedMesh key={`base-${count}`} ref={baseRef} args={[geometries.base, undefined, count]}>
        <meshStandardMaterial color="#18181e" roughness={0.35} metalness={0.65} />
      </instancedMesh>

      <instancedMesh key={`marker-${count}`} ref={markerRef} args={[undefined, undefined, count]}>
        <ringGeometry args={[0.28, 0.36, 24]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      {/* Stylized RR Emblem Badge on Front of Every Seat Headrest */}
      <instancedMesh key={`rr-front-${count}`} ref={badgeFrontRef} args={[undefined, undefined, count]}>
        <planeGeometry args={[0.17, 0.095]} />
        <meshStandardMaterial map={rrBadgeTex} roughness={0.55} metalness={0.25} />
      </instancedMesh>
    </group>
  );
}

useGLTF.preload('/models/cinema_seat.glb');
useGLTF.preload('/models/speaker_cabinet.glb');
