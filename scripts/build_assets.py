"""
Generates high-detail, smooth-shaded binary glTF 2.0 (.glb) 3D models for KinoVista 3D:
- frontend/public/models/cinema_seat.glb (ergonomic rounded red & black push-back cinema chair)
- frontend/public/models/speaker_cabinet.glb (chamfered cinema surround speaker)

Uses subdivided superellipsoid / rounded-box geometry with smooth vertex normals
so surfaces catch PBR lighting cleanly without blocky box edges.
"""
import json
import math
import struct
from pathlib import Path
import numpy as np


def _rounded_box(
    cx: float,
    cy: float,
    cz: float,
    sx: float,
    sy: float,
    sz: float,
    radius: float = 0.035,
    seg: int = 4,
    tilt_x_deg: float = 0.0,
    curve_z_strength: float = 0.0,
):
    hx = max(0.005, sx / 2.0 - radius)
    hy = max(0.005, sy / 2.0 - radius)
    hz = max(0.005, sz / 2.0 - radius)
    r = min(radius, sx * 0.45, sy * 0.45, sz * 0.45)

    n = seg * 2 + 1
    rad = math.radians(tilt_x_deg)
    ct, st = math.cos(rad), math.sin(rad)

    positions = []
    normals = []
    indices = []

    face_bases = [
        ((1, 0, 0), (0, 1, 0), (0, 0, 1)),
        ((-1, 0, 0), (0, 1, 0), (0, 0, -1)),
        ((0, 0, -1), (0, 1, 0), (1, 0, 0)),
        ((0, 0, 1), (0, 1, 0), (-1, 0, 0)),
        ((1, 0, 0), (0, 0, -1), (0, 1, 0)),
        ((1, 0, 0), (0, 0, 1), (0, -1, 0)),
    ]

    for u_ax, v_ax, w_ax in face_bases:
        base_idx = len(positions)
        for j in range(n):
            v = -1.0 + 2.0 * j / (n - 1)
            for i in range(n):
                u = -1.0 + 2.0 * i / (n - 1)
                px = u_ax[0] * u + v_ax[0] * v + w_ax[0]
                py = u_ax[1] * u + v_ax[1] * v + w_ax[1]
                pz = u_ax[2] * u + v_ax[2] * v + w_ax[2]
                length = math.sqrt(px * px + py * py + pz * pz) or 1.0
                nx, ny, nz = px / length, py / length, pz / length

                vx = math.copysign(1.0, px) * hx * abs(px) + r * nx
                vy = math.copysign(1.0, py) * hy * abs(py) + r * ny
                vz = math.copysign(1.0, pz) * hz * abs(pz) + r * nz

                if curve_z_strength != 0.0:
                    vz -= curve_z_strength * (vx * vx)

                vy_r = vy * ct - vz * st
                vz_r = vy * st + vz * ct
                ny_r = ny * ct - nz * st
                nz_r = ny * st + nz * ct

                positions.append([vx + cx, vy_r + cy, vz_r + cz])
                normals.append([nx, ny_r, nz_r])

        for j in range(n - 1):
            for i in range(n - 1):
                a = base_idx + j * n + i
                b = a + 1
                c = a + n
                d = c + 1
                indices.extend([a, b, d, a, d, c])

    return (
        np.array(positions, dtype=np.float32),
        np.array(normals, dtype=np.float32),
        np.array(indices, dtype=np.uint16),
    )


def _cylinder_mesh(
    cx: float,
    cy: float,
    cz: float,
    radius: float,
    height: float,
    segments: int = 24,
    hollow_top: bool = False,
):
    positions = []
    normals = []
    indices = []
    hy = height / 2.0

    for i in range(segments):
        a0 = 2.0 * math.pi * i / segments
        a1 = 2.0 * math.pi * (i + 1) / segments
        x0, z0 = math.cos(a0) * radius, math.sin(a0) * radius
        x1, z1 = math.cos(a1) * radius, math.sin(a1) * radius
        nx0, nz0 = math.cos(a0), math.sin(a0)
        nx1, nz1 = math.cos(a1), math.sin(a1)
        base = len(positions)
        positions.extend([
            [cx + x0, cy - hy, cz + z0],
            [cx + x1, cy - hy, cz + z1],
            [cx + x1, cy + hy, cz + z1],
            [cx + x0, cy + hy, cz + z0],
        ])
        normals.extend([[nx0, 0, nz0], [nx1, 0, nz1], [nx1, 0, nz1], [nx0, 0, nz0]])
        indices.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    caps = [(cy - hy, -1.0)]
    if not hollow_top:
        caps.append((cy + hy, 1.0))
    for cap_y, ny in caps:
        center_idx = len(positions)
        positions.append([cx, cap_y, cz])
        normals.append([0.0, ny, 0.0])
        for i in range(segments):
            a = 2.0 * math.pi * i / segments
            positions.append([cx + math.cos(a) * radius, cap_y, cz + math.sin(a) * radius])
            normals.append([0.0, ny, 0.0])
        for i in range(segments):
            nxt = (i + 1) % segments
            if ny > 0:
                indices.extend([center_idx, center_idx + 1 + nxt, center_idx + 1 + i])
            else:
                indices.extend([center_idx, center_idx + 1 + i, center_idx + 1 + nxt])

    if hollow_top:
        inner_r = radius * 0.72
        for i in range(segments):
            a0 = 2.0 * math.pi * i / segments
            a1 = 2.0 * math.pi * (i + 1) / segments
            c0, s0 = math.cos(a0), math.sin(a0)
            c1, s1 = math.cos(a1), math.sin(a1)
            b = len(positions)
            positions.extend([
                [cx + c0 * radius, cy + hy, cz + s0 * radius],
                [cx + c1 * radius, cy + hy, cz + s1 * radius],
                [cx + c1 * inner_r, cy + hy, cz + s1 * inner_r],
                [cx + c0 * inner_r, cy + hy, cz + s0 * inner_r],
            ])
            normals.extend([[0, 1, 0]] * 4)
            indices.extend([b, b + 1, b + 2, b, b + 2, b + 3])

    return (
        np.array(positions, dtype=np.float32),
        np.array(normals, dtype=np.float32),
        np.array(indices, dtype=np.uint16),
    )


def _merge_parts(parts):
    all_pos = []
    all_norm = []
    all_idx = []
    offset = 0
    for pos, norm, idx in parts:
        all_pos.append(pos)
        all_norm.append(norm)
        all_idx.append(idx + offset)
        offset += len(pos)
    return np.vstack(all_pos), np.vstack(all_norm), np.concatenate(all_idx)


def write_glb(out_path: Path, meshes_spec: list[dict]) -> None:
    bin_chunks = bytearray()
    buffer_views = []
    accessors = []
    materials = []
    meshes = []
    nodes = []

    def append_bytes(data: bytes) -> tuple[int, int]:
        while len(bin_chunks) % 4 != 0:
            bin_chunks.append(0)
        offset = len(bin_chunks)
        bin_chunks.extend(data)
        return offset, len(data)

    for idx, spec in enumerate(meshes_spec):
        pos, norm, indices = _merge_parts(spec["parts"])
        p_min = pos.min(axis=0).tolist()
        p_max = pos.max(axis=0).tolist()

        p_off, p_len = append_bytes(pos.tobytes())
        n_off, n_len = append_bytes(norm.tobytes())
        i_off, i_len = append_bytes(indices.tobytes())

        bv_pos = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": p_off, "byteLength": p_len, "target": 34962})
        bv_norm = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": n_off, "byteLength": n_len, "target": 34962})
        bv_idx = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": i_off, "byteLength": i_len, "target": 34963})

        acc_pos = len(accessors)
        accessors.append({
            "bufferView": bv_pos, "componentType": 5126, "count": len(pos),
            "type": "VEC3", "min": p_min, "max": p_max,
        })
        acc_norm = len(accessors)
        accessors.append({
            "bufferView": bv_norm, "componentType": 5126, "count": len(norm), "type": "VEC3",
        })
        acc_idx = len(accessors)
        accessors.append({
            "bufferView": bv_idx, "componentType": 5123, "count": len(indices), "type": "SCALAR",
        })

        materials.append({
            "name": spec["name"] + "_Mat",
            "pbrMetallicRoughness": {
                "baseColorFactor": spec["color"],
                "metallicFactor": spec.get("metallic", 0.06),
                "roughnessFactor": spec.get("roughness", 0.72),
            },
        })
        meshes.append({
            "name": spec["name"],
            "primitives": [{
                "attributes": {"POSITION": acc_pos, "NORMAL": acc_norm},
                "indices": acc_idx,
                "material": idx,
            }],
        })
        nodes.append({"name": spec["name"], "mesh": idx})

    while len(bin_chunks) % 4 != 0:
        bin_chunks.append(0)

    gltf = {
        "asset": {"version": "2.0", "generator": "KinoVista 3D Smooth Procedural GLB Builder"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_chunks)}],
    }
    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_length = 12 + 8 + len(json_bytes) + 8 + len(bin_chunks)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_length))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_chunks), 0x004E4942))
        f.write(bin_chunks)


def build_all_assets() -> None:
    root = Path(__file__).resolve().parents[1]
    models_dir = root / "frontend" / "public" / "models"

    seat_specs = [
        {
            "name": "BackrestShell",
            "color": [0.055, 0.055, 0.07, 1.0],
            "metallic": 0.14,
            "roughness": 0.52,
            "parts": [
                _rounded_box(0.0, 0.56, 0.215, 0.49, 0.64, 0.075, radius=0.04, seg=2, tilt_x_deg=-11.0, curve_z_strength=0.45),
                _rounded_box(0.0, 0.53, 0.165, 0.34, 0.54, 0.075, radius=0.035, seg=2, tilt_x_deg=-11.0, curve_z_strength=0.35),
            ],
        },
        {
            "name": "RedUpholstery",
            "color": [0.78, 0.08, 0.14, 1.0],
            "metallic": 0.03,
            "roughness": 0.85,
            "parts": [
                _rounded_box(-0.205, 0.54, 0.17, 0.11, 0.56, 0.115, radius=0.045, seg=2, tilt_x_deg=-11.0),
                _rounded_box(0.205, 0.54, 0.17, 0.11, 0.56, 0.115, radius=0.045, seg=2, tilt_x_deg=-11.0),
                _rounded_box(0.0, 0.275, -0.025, 0.46, 0.125, 0.46, radius=0.05, seg=2, tilt_x_deg=4.5),
                _rounded_box(-0.265, 0.28, 0.01, 0.06, 0.34, 0.43, radius=0.025, seg=2),
                _rounded_box(0.265, 0.28, 0.01, 0.06, 0.34, 0.43, radius=0.025, seg=2),
            ],
        },
        {
            "name": "Headrest",
            "color": [0.08, 0.08, 0.095, 1.0],
            "metallic": 0.05,
            "roughness": 0.68,
            "parts": [
                _rounded_box(0.0, 0.88, 0.205, 0.36, 0.18, 0.115, radius=0.055, seg=2, tilt_x_deg=-6.0),
            ],
        },
        {
            "name": "ArmrestsAndCupholder",
            "color": [0.11, 0.11, 0.13, 1.0],
            "metallic": 0.2,
            "roughness": 0.45,
            "parts": [
                _rounded_box(-0.27, 0.465, -0.03, 0.075, 0.06, 0.41, radius=0.026, seg=2),
                _rounded_box(0.27, 0.465, -0.03, 0.075, 0.06, 0.41, radius=0.026, seg=2),
                _cylinder_mesh(0.27, 0.47, -0.24, 0.046, 0.065, segments=14, hollow_top=True),
            ],
        },
        {
            "name": "PedestalBase",
            "color": [0.10, 0.10, 0.12, 1.0],
            "metallic": 0.65,
            "roughness": 0.38,
            "parts": [
                _cylinder_mesh(0.0, 0.12, 0.01, 0.075, 0.22, segments=12),
                _rounded_box(0.0, 0.018, 0.01, 0.32, 0.035, 0.30, radius=0.014, seg=1),
            ],
        },
    ]
    write_glb(models_dir / "cinema_seat.glb", seat_specs)

    speaker_specs = [
        {
            "name": "SpeakerEnclosure",
            "color": [0.08, 0.08, 0.10, 1.0],
            "metallic": 0.22,
            "roughness": 0.5,
            "parts": [_rounded_box(0.0, 0.0, 0.0, 0.38, 0.54, 0.28, radius=0.03, seg=3, tilt_x_deg=14.0)],
        },
        {
            "name": "SpeakerTrim",
            "color": [0.55, 0.58, 0.62, 1.0],
            "metallic": 0.45,
            "roughness": 0.4,
            "parts": [_rounded_box(0.0, 0.0, 0.135, 0.32, 0.46, 0.03, radius=0.01, seg=2, tilt_x_deg=14.0)],
        },
    ]
    write_glb(models_dir / "speaker_cabinet.glb", speaker_specs)
    print(f"Built smooth high-detail GLB assets in {models_dir}")


if __name__ == "__main__":
    build_all_assets()
