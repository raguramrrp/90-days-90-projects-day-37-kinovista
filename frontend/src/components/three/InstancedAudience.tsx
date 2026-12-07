import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ShowSeat } from '../../types';

export type AudienceMode = 'OFF' | 'BOOKED_ONLY' | 'ALL';

interface InstancedAudienceProps {
  seats: ShowSeat[];
  mode: AudienceMode;
  excludeSeatId?: number | null;
}

// 5 distinct audience character archetypes: Man, Woman, Child, Elder Man, Elder Woman
type Archetype = 0 | 1 | 2 | 3 | 4;

const SKIN_TONES = ['#8d5524', '#c68642', '#e0ac69', '#6f4225', '#b87a4b'];
const CLOTH_MAN = ['#1e3a5f', '#334155', '#2f4f4f', '#3f3f46', '#1e293b'];
const CLOTH_WOMAN = ['#9f1239', '#0f766e', '#7c2d12', '#4338ca', '#b45309'];
const CLOTH_CHILD = ['#dc2626', '#2563eb', '#eab308', '#16a34a', '#ea580c'];
const CLOTH_ELDER = ['#e2e8f0', '#cbd5e1', '#d6cfc7', '#94a3b8', '#78716c'];
const CLOTH_ELDER_W = ['#881337', '#78350f', '#065f46', '#9a3412', '#581c87'];

function deterministicPick(seatId: number, salt: number): number {
  const x = Math.sin(seatId * 12.9898 + salt * 78.233) * 43758.5453;
  return Math.abs(x - Math.floor(x));
}

export function InstancedAudience({ seats, mode, excludeSeatId }: InstancedAudienceProps) {
  const torsoRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);
  const hairRef = useRef<THREE.InstancedMesh>(null);
  const legsRef = useRef<THREE.InstancedMesh>(null);

  const visibleSeats = useMemo(() => {
    if (mode === 'OFF') return [];
    return seats.filter((s) => {
      if (excludeSeatId && s.seat_id === excludeSeatId) return false;
      if (mode === 'BOOKED_ONLY') return s.status === 'BOOKED';
      return s.status !== 'ADMIN_BLOCKED';
    });
  }, [seats, mode, excludeSeatId]);

  const count = visibleSeats.length;

  useEffect(() => {
    if (!count) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const s = visibleSeats[i];
      const yaw = THREE.MathUtils.degToRad(s.yaw_deg || 0);
      const r1 = deterministicPick(s.seat_id, 1);
      const r2 = deterministicPick(s.seat_id, 2);
      const r3 = deterministicPick(s.seat_id, 3);

      // Deterministic archetype: 0 Man, 1 Woman, 2 Child, 3 Elder Man, 4 Elder Woman
      const arch: Archetype =
        r1 < 0.30 ? 0 : r1 < 0.60 ? 1 : r1 < 0.76 ? 2 : r1 < 0.88 ? 3 : 4;

      const isChild = arch === 2;
      const isWoman = arch === 1 || arch === 4;
      const scaleH = isChild ? 0.76 : isWoman ? 0.94 : 1.0;
      const scaleW = isChild ? 0.74 : isWoman ? 0.88 : 1.04;

      const skinHex = SKIN_TONES[Math.floor(r2 * SKIN_TONES.length) % SKIN_TONES.length];
      let clothHex = CLOTH_MAN[Math.floor(r3 * CLOTH_MAN.length) % CLOTH_MAN.length];
      let hairHex = '#17171b';

      if (arch === 1) {
        clothHex = CLOTH_WOMAN[Math.floor(r3 * CLOTH_WOMAN.length) % CLOTH_WOMAN.length];
        hairHex = '#111115';
      } else if (arch === 2) {
        clothHex = CLOTH_CHILD[Math.floor(r3 * CLOTH_CHILD.length) % CLOTH_CHILD.length];
        hairHex = '#1c1917';
      } else if (arch === 3) {
        clothHex = CLOTH_ELDER[Math.floor(r3 * CLOTH_ELDER.length) % CLOTH_ELDER.length];
        hairHex = '#cbd5e1'; // silver hair
      } else if (arch === 4) {
        clothHex = CLOTH_ELDER_W[Math.floor(r3 * CLOTH_ELDER_W.length) % CLOTH_ELDER_W.length];
        hairHex = '#d1d5db'; // silver hair bun
      }

      // Compute local-to-world offsets respecting chair yaw
      const placePart = (
        mesh: THREE.InstancedMesh | null,
        lx: number,
        ly: number,
        lz: number,
        sx: number,
        sy: number,
        sz: number,
        colHex: string
      ) => {
        if (!mesh) return;
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        const wx = s.x + lx * cos + lz * sin;
        const wz = s.z - lx * sin + lz * cos;
        dummy.position.set(wx, s.y + ly, wz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.set(colHex);
        mesh.setColorAt(i, color);
      };

      // Seated torso resting against backrest
      placePart(
        torsoRef.current,
        0,
        0.34 + 0.22 * scaleH,
        0.04,
        0.34 * scaleW,
        0.44 * scaleH,
        0.21 * scaleW,
        clothHex
      );

      // Seated thighs/knees resting on seat cushion
      placePart(
        legsRef.current,
        0,
        0.26,
        -0.14,
        0.28 * scaleW,
        0.13 * scaleH,
        0.28 * scaleW,
        arch === 3 ? '#475569' : '#18181b'
      );

      // Head positioned naturally at eye/headrest level
      const headY = 0.34 + 0.44 * scaleH + 0.13 * scaleH;
      placePart(
        headRef.current,
        0,
        headY,
        0.02,
        0.19 * (isChild ? 0.86 : 1),
        0.21 * (isChild ? 0.86 : 1),
        0.20 * (isChild ? 0.86 : 1),
        skinHex
      );

      // Hair cap / bun slightly offset toward back & top of head
      placePart(
        hairRef.current,
        0,
        headY + (isWoman ? 0.03 : 0.045),
        isWoman ? 0.065 : 0.035,
        0.195 * (isChild ? 0.86 : 1),
        (isWoman ? 0.17 : 0.12) * (isChild ? 0.86 : 1),
        (isWoman ? 0.21 : 0.18) * (isChild ? 0.86 : 1),
        hairHex
      );
    }

    [torsoRef, headRef, hairRef, legsRef].forEach((ref) => {
      if (ref.current) {
        ref.current.instanceMatrix.needsUpdate = true;
        if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
      }
    });
  }, [visibleSeats, count]);

  if (!count) return null;

  return (
    <group name="InstancedAuditoriumAudience">
      <instancedMesh key={`torso-${count}`} ref={torsoRef} args={[undefined, undefined, count]}>
        <capsuleGeometry args={[0.45, 0.45, 2, 8]} />
        <meshStandardMaterial roughness={0.85} metalness={0.04} />
      </instancedMesh>

      <instancedMesh key={`legs-${count}`} ref={legsRef} args={[undefined, undefined, count]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.88} />
      </instancedMesh>

      <instancedMesh key={`head-${count}`} ref={headRef} args={[undefined, undefined, count]}>
        <sphereGeometry args={[0.5, 10, 8]} />
        <meshStandardMaterial roughness={0.68} />
      </instancedMesh>

      <instancedMesh key={`hair-${count}`} ref={hairRef} args={[undefined, undefined, count]}>
        <sphereGeometry args={[0.52, 8, 6]} />
        <meshStandardMaterial roughness={0.82} />
      </instancedMesh>
    </group>
  );
}
