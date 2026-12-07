import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Copy, Plus, Save, Sliders, Trash2, UploadCloud } from 'lucide-react';
import { apiFetch } from '../../api/client';
import type { LayoutConfig, ShowSeat } from '../../types';
import { AuditoriumScene } from '../../components/three/AuditoriumScene';

interface LayoutFullResponse extends LayoutConfig {
  auditorium_id: number;
  status: string;
  is_locked_by_shows: boolean;
  seat_count: number;
  sections: { id: number; name: string; code: string; category: string; base_price: number; color_hex: string }[];
  seats: {
    id: number;
    section_id: number;
    seat_code: string;
    row_label: string;
    seat_number: number;
    block_name: string;
    category: string;
    base_price: number;
    is_accessible: boolean;
    default_blocked: boolean;
    x: number;
    y: number;
    z: number;
    yaw_deg: number;
  }[];
}

export function AuditoriumEditorPage() {
  const { data: auditoriums = [], refetch: refetchAuds } = useQuery({
    queryKey: ['auditoriums'],
    queryFn: () => apiFetch<any[]>('/api/auditoriums'),
  });

  const [selectedLayoutId, setSelectedLayoutId] = useState<number | null>(null);
  const [editMode, setEditMode] = useState<'VISUAL' | 'STRUCTURED'>('VISUAL');
  const [selectedSeatId, setSelectedSeatId] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState('');

  const [layoutName, setLayoutName] = useState('Grand Velvet Reconstruction');
  const [widthM, setWidthM] = useState(22.0);
  const [depthM, setDepthM] = useState(28.0);
  const [heightM, setHeightM] = useState(10.5);
  const [screenWidthM, setScreenWidthM] = useState(15.8);
  const [screenHeightM, setScreenHeightM] = useState(6.6);
  const [floorRake, setFloorRake] = useState(10.2);
  const [rowCount, setRowCount] = useState(16);
  const [leftSeats, setLeftSeats] = useState(4);
  const [centerSeats, setCenterSeats] = useState(14);
  const [rightSeats, setRightSeats] = useState(4);
  const [seatSpacing, setSeatSpacing] = useState(0.68);
  const [rowSpacing, setRowSpacing] = useState(1.06);
  const [aisleWidth, setAisleWidth] = useState(1.35);

  const [newRowLabel, setNewRowLabel] = useState('Q');
  const [newSeatNum, setNewSeatNum] = useState(1);

  const activeLayoutId = selectedLayoutId || auditoriums[0]?.published_layout_version_id || null;

  const { data: layout, refetch: refetchLayout } = useQuery({
    queryKey: ['layout-full', activeLayoutId],
    queryFn: () => apiFetch<LayoutFullResponse>(`/api/auditoriums/layouts/${activeLayoutId}`),
    enabled: !!activeLayoutId,
  });

  useEffect(() => {
    if (!layout) return;
    setLayoutName(layout.name);
    setWidthM(layout.width_m);
    setDepthM(layout.depth_m);
    setHeightM(layout.height_m);
    setScreenWidthM(layout.screen_width_m);
    setScreenHeightM(layout.screen_height_m);
    setFloorRake(layout.floor_rake_deg);
    const cfg = layout.config || {};
    if (cfg.row_count) setRowCount(cfg.row_count);
    if (cfg.left_block_seats !== undefined) setLeftSeats(cfg.left_block_seats);
    if (cfg.center_block_seats !== undefined) setCenterSeats(cfg.center_block_seats);
    if (cfg.right_block_seats !== undefined) setRightSeats(cfg.right_block_seats);
    if (cfg.seat_spacing_m) setSeatSpacing(cfg.seat_spacing_m);
    if (cfg.row_spacing_m) setRowSpacing(cfg.row_spacing_m);
    if (cfg.aisle_width_m) setAisleWidth(cfg.aisle_width_m);
  }, [layout]);

  const showSeats: ShowSeat[] = useMemo(() => {
    if (!layout) return [];
    return layout.seats.map((s) => ({
      seat_id: s.id,
      seat_code: s.seat_code,
      row_label: s.row_label,
      seat_number: s.seat_number,
      block_name: s.block_name,
      category: s.category,
      section_name: s.category,
      section_color: '#dc2626',
      is_accessible: s.is_accessible,
      is_aisle_edge: false,
      status: s.default_blocked ? 'ADMIN_BLOCKED' : 'AVAILABLE',
      locked_by_me: false,
      lock_expires_at: null,
      base_price: s.base_price,
      dynamic_price: s.base_price,
      x: s.x,
      y: s.y,
      z: s.z,
      yaw_deg: s.yaw_deg,
      score: 90,
      distance_m: 12,
      horiz_angle_deg: 5,
      vert_angle_deg: 5,
      screen_fov_deg: 40,
    }));
  }, [layout]);

  const selectedSeat = layout?.seats.find((s) => s.id === selectedSeatId) || null;

  const handleRegenerate = async () => {
    if (!layout) return;
    setStatusMsg('');
    const existingSections = layout.config?.sections || [
      { name: 'Front Executive', code: 'EXEC', category: 'EXECUTIVE', base_price: 150, color_hex: '#991B1B', start_row: 0, end_row: Math.max(0, Math.floor(rowCount * 0.25) - 1) },
      { name: 'Prime Velvet', code: 'PRIME', category: 'PREMIUM', base_price: 210, color_hex: '#DC2626', start_row: Math.floor(rowCount * 0.25), end_row: Math.max(1, Math.floor(rowCount * 0.75) - 1) },
      { name: 'Royal Balcony', code: 'ROYAL', category: 'ROYAL_RECLINER', base_price: 280, color_hex: '#D97706', start_row: Math.floor(rowCount * 0.75), end_row: rowCount - 1 },
    ];
    const res = await apiFetch<any>(`/api/auditoriums/layouts/${layout.id}/regenerate`, {
      method: 'PUT',
      body: JSON.stringify({
        name: layoutName,
        width_m: widthM,
        depth_m: depthM,
        height_m: heightM,
        screen_width_m: screenWidthM,
        screen_height_m: screenHeightM,
        screen_z_m: layout.screen_z_m,
        screen_y_m: layout.screen_y_m,
        screen_aspect_ratio: layout.screen_aspect_ratio,
        floor_rake_deg: floorRake,
        config: {
          ...layout.config,
          row_count: rowCount,
          left_block_seats: leftSeats,
          center_block_seats: centerSeats,
          right_block_seats: rightSeats,
          seat_spacing_m: seatSpacing,
          row_spacing_m: rowSpacing,
          aisle_width_m: aisleWidth,
          sections: existingSections,
        },
      }),
    });
    setSelectedLayoutId(res.id);
    setStatusMsg(
      res.branched_new_version
        ? `Historical shows protected: created editable Draft v${res.version_number} (${res.seat_count} seats).`
        : `Regenerated Layout v${res.version_number} (${res.seat_count} seats).`
    );
    refetchAuds();
    refetchLayout();
  };

  const handleEditSeat = async (patch: Record<string, any>) => {
    if (!layout || !selectedSeat) return;
    const res = await apiFetch<any>(`/api/auditoriums/layouts/${layout.id}/seats/${selectedSeat.id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (res.branched_new_version) {
      setSelectedLayoutId(res.layout_version_id);
      setSelectedSeatId(res.seat_id);
      setStatusMsg('Branched new draft version to preserve historical bookings.');
    } else {
      setStatusMsg(`Updated seat ${res.seat_code}.`);
    }
    refetchAuds();
    refetchLayout();
  };

  const handleDeleteSeat = async () => {
    if (!layout || !selectedSeat) return;
    const res = await apiFetch<any>(`/api/auditoriums/layouts/${layout.id}/seats/${selectedSeat.id}`, {
      method: 'DELETE',
    });
    setSelectedSeatId(null);
    if (res.branched_new_version) {
      setSelectedLayoutId(res.layout_version_id);
    }
    setStatusMsg('Seat removed from layout.');
    refetchAuds();
    refetchLayout();
  };

  const handleAddSeat = async () => {
    if (!layout) return;
    const secId = layout.sections[0]?.id || 1;
    const res = await apiFetch<any>(`/api/auditoriums/layouts/${layout.id}/seats`, {
      method: 'POST',
      body: JSON.stringify({
        row_label: newRowLabel,
        seat_number: newSeatNum,
        section_id: secId,
        block_name: 'CENTER',
        category: 'PREMIUM',
        x: 0.0,
        y: 3.4,
        z: 10.2,
        yaw_deg: 0.0,
      }),
    });
    setSelectedLayoutId(res.layout_version_id);
    setSelectedSeatId(res.seat_id);
    setStatusMsg(`Added seat ${res.seat_code} to layout.`);
    refetchAuds();
    refetchLayout();
  };

  const handleClone = async () => {
    if (!layout) return;
    const cloned = await apiFetch<LayoutFullResponse>(`/api/auditoriums/layouts/${layout.id}/clone`, {
      method: 'POST',
    });
    setSelectedLayoutId(cloned.id);
    setStatusMsg(`Cloned Draft v${cloned.version_number}.`);
    refetchAuds();
  };

  const handlePublish = async () => {
    if (!layout) return;
    const res = await apiFetch<any>(`/api/auditoriums/layouts/${layout.id}/publish`, { method: 'POST' });
    setStatusMsg(`Published Layout v${res.version_number}! New shows will now use this layout.`);
    refetchAuds();
    refetchLayout();
  };

  const allVersions = auditoriums[0]?.layout_versions || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E6E6] pb-4">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-[#171A24]">
            <Sliders className="h-5 w-5 text-[#E52D32]" />
            Interactive 3D Auditorium Editor
          </h1>
          <p className="text-xs text-[#626775]">
            Visual 3D seat manipulation + structured layout generator with immutable version history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={activeLayoutId || ''}
            onChange={(e) => {
              setSelectedLayoutId(Number(e.target.value));
              setSelectedSeatId(null);
            }}
            className="h-9 rounded-md border border-[#E6E6E6] bg-white px-3 font-medium text-[#171A24]"
          >
            {allVersions.map((v: any) => (
              <option key={v.id} value={v.id}>
                v{v.version_number} · {v.name} [{v.status}]
              </option>
            ))}
          </select>
          <button
            onClick={handleClone}
            className="flex h-9 items-center gap-1 rounded-md border border-[#E6E6E6] bg-white px-3 font-medium text-[#171A24] hover:border-[#171A24]"
          >
            <Copy className="h-3.5 w-3.5" /> Clone Draft
          </button>
          <button
            onClick={handlePublish}
            className="flex h-9 items-center gap-1 rounded-md bg-[#E52D32] px-3.5 font-semibold text-white hover:bg-[#C91F27]"
          >
            <UploadCloud className="h-3.5 w-3.5" /> Publish Layout
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">
          {statusMsg}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Realistic 3D Editor Viewport inside clean light frame */}
        <div className="h-[600px] overflow-hidden rounded-xl border border-[#E6E6E6] bg-[#070709] shadow-sm lg:col-span-8">
          {layout && (
            <AuditoriumScene
              layout={layout}
              seats={showSeats}
              selectedSeatIds={selectedSeatId ? [selectedSeatId] : []}
              editorSelectedSeatId={selectedSeatId}
              cameraPreset="REAR_OVERVIEW"
              movieMode={false}
              screenBrightness={0.9}
              ceilingLight={1.0}
              wallLight={1.0}
              aspectRatio={layout.screen_aspect_ratio}
              customProjectionUrl={null}
              onSeatClick={(s) => {
                setSelectedSeatId(s.seat_id);
                setEditMode('VISUAL');
              }}
            />
          )}
        </div>

        <div className="space-y-4 rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-sm lg:col-span-4">
          <div className="grid grid-cols-2 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] p-0.5 text-xs">
            <button
              onClick={() => setEditMode('VISUAL')}
              className={`rounded py-1.5 font-semibold ${editMode === 'VISUAL' ? 'bg-[#E52D32] text-white' : 'text-[#626775]'}`}
            >
              Visual 3D Seat Edit
            </button>
            <button
              onClick={() => setEditMode('STRUCTURED')}
              className={`rounded py-1.5 font-semibold ${editMode === 'STRUCTURED' ? 'bg-[#E52D32] text-white' : 'text-[#626775]'}`}
            >
              Structured Generator
            </button>
          </div>

          {editMode === 'VISUAL' ? (
            <div className="space-y-4 text-xs">
              {selectedSeat ? (
                <>
                  <div className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-[#171A24]">Seat {selectedSeat.seat_code}</span>
                      <span className="rounded border border-[#E6E6E6] bg-white px-2 py-0.5 text-[11px] font-medium text-[#626775]">
                        Row {selectedSeat.row_label} · #{selectedSeat.seat_number}
                      </span>
                    </div>
                    <p className="mt-1 text-[#626775]">
                      X: {selectedSeat.x}m · Y: {selectedSeat.y}m · Z: {selectedSeat.z}m · Yaw: {selectedSeat.yaw_deg}°
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="font-semibold text-[#171A24]">3D Position & Rotation</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button onClick={() => handleEditSeat({ x: selectedSeat.x - 0.15 })} className="rounded-md border border-[#E6E6E6] bg-[#F7F7F5] py-1.5 font-medium text-[#171A24] hover:border-[#171A24]">← Move X (-0.15m)</button>
                      <button onClick={() => handleEditSeat({ x: selectedSeat.x + 0.15 })} className="rounded-md border border-[#E6E6E6] bg-[#F7F7F5] py-1.5 font-medium text-[#171A24] hover:border-[#171A24]">Move X (+0.15m) →</button>
                      <button onClick={() => handleEditSeat({ z: selectedSeat.z - 0.15 })} className="rounded-md border border-[#E6E6E6] bg-[#F7F7F5] py-1.5 font-medium text-[#171A24] hover:border-[#171A24]">↑ Toward Screen</button>
                      <button onClick={() => handleEditSeat({ z: selectedSeat.z + 0.15 })} className="rounded-md border border-[#E6E6E6] bg-[#F7F7F5] py-1.5 font-medium text-[#171A24] hover:border-[#171A24]">↓ Toward Rear</button>
                      <button onClick={() => handleEditSeat({ yaw_deg: selectedSeat.yaw_deg - 5 })} className="rounded-md border border-[#E6E6E6] bg-[#F7F7F5] py-1.5 font-medium text-[#171A24] hover:border-[#171A24]">⟲ Rotate -5°</button>
                      <button onClick={() => handleEditSeat({ yaw_deg: selectedSeat.yaw_deg + 5 })} className="rounded-md border border-[#E6E6E6] bg-[#F7F7F5] py-1.5 font-medium text-[#171A24] hover:border-[#171A24]">⟳ Rotate +5°</button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block font-medium text-[#626775]">Category</label>
                    <select
                      value={selectedSeat.category}
                      onChange={(e) => handleEditSeat({ category: e.target.value })}
                      className="h-9 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 text-[#171A24]"
                    >
                      <option value="EXECUTIVE">EXECUTIVE</option>
                      <option value="PREMIUM">PREMIUM</option>
                      <option value="ROYAL_RECLINER">ROYAL_RECLINER</option>
                      <option value="ACCESSIBLE">ACCESSIBLE</option>
                    </select>

                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={() => handleEditSeat({ is_accessible: !selectedSeat.is_accessible })}
                        className="flex-1 rounded-md border border-sky-300 bg-sky-50 py-1.5 font-medium text-sky-800"
                      >
                        {selectedSeat.is_accessible ? 'Unset Accessible' : 'Mark Accessible'}
                      </button>
                      <button
                        onClick={() => handleEditSeat({ default_blocked: !selectedSeat.default_blocked })}
                        className="flex-1 rounded-md border border-purple-300 bg-purple-50 py-1.5 font-medium text-purple-800"
                      >
                        {selectedSeat.default_blocked ? 'Unblock Default' : 'Default Blocked'}
                      </button>
                    </div>
                  </div>

                  <button
                    onClick={handleDeleteSeat}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-red-200 bg-red-50 py-2 font-semibold text-[#E52D32] hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete Seat from Layout
                  </button>
                </>
              ) : (
                <p className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] p-4 text-[#626775]">
                  Click any seat in the 3D auditorium to reposition, rotate, tag accessible, or delete it.
                </p>
              )}

              <div className="space-y-2 border-t border-[#E6E6E6] pt-3">
                <p className="font-semibold text-[#171A24]">Add Individual Seat</p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={newRowLabel}
                    onChange={(e) => setNewRowLabel(e.target.value.toUpperCase())}
                    placeholder="Row (e.g. Q)"
                    className="h-9 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 text-[#171A24]"
                  />
                  <input
                    type="number"
                    value={newSeatNum}
                    onChange={(e) => setNewSeatNum(Number(e.target.value))}
                    placeholder="Seat #"
                    className="h-9 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 text-[#171A24]"
                  />
                </div>
                <button
                  onClick={handleAddSeat}
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] font-semibold text-[#171A24] hover:border-[#171A24]"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Seat
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium text-[#626775]">Layout Version Name</label>
                <input
                  value={layoutName}
                  onChange={(e) => setLayoutName(e.target.value)}
                  className="h-9 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 text-[#171A24]"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-[#626775]">Width (m)</label>
                  <input type="number" step="0.5" value={widthM} onChange={(e) => setWidthM(Number(e.target.value))} className="h-8 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2 text-[#171A24]" />
                </div>
                <div>
                  <label className="mb-1 block text-[#626775]">Depth (m)</label>
                  <input type="number" step="0.5" value={depthM} onChange={(e) => setDepthM(Number(e.target.value))} className="h-8 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2 text-[#171A24]" />
                </div>
                <div>
                  <label className="mb-1 block text-[#626775]">Height (m)</label>
                  <input type="number" step="0.5" value={heightM} onChange={(e) => setHeightM(Number(e.target.value))} className="h-8 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2 text-[#171A24]" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-[#626775]">Screen W</label>
                  <input type="number" step="0.2" value={screenWidthM} onChange={(e) => setScreenWidthM(Number(e.target.value))} className="h-8 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2 text-[#171A24]" />
                </div>
                <div>
                  <label className="mb-1 block text-[#626775]">Screen H</label>
                  <input type="number" step="0.2" value={screenHeightM} onChange={(e) => setScreenHeightM(Number(e.target.value))} className="h-8 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2 text-[#171A24]" />
                </div>
                <div>
                  <label className="mb-1 block text-[#626775]">Rake (°)</label>
                  <input type="number" step="0.5" value={floorRake} onChange={(e) => setFloorRake(Number(e.target.value))} className="h-8 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2 text-[#171A24]" />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="mb-1 block text-[#626775]">Rows</label>
                  <input type="number" min={2} max={26} value={rowCount} onChange={(e) => setRowCount(Number(e.target.value))} className="h-8 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2 text-[#171A24]" />
                </div>
                <div>
                  <label className="mb-1 block text-[#626775]">Left</label>
                  <input type="number" min={0} max={10} value={leftSeats} onChange={(e) => setLeftSeats(Number(e.target.value))} className="h-8 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2 text-[#171A24]" />
                </div>
                <div>
                  <label className="mb-1 block text-[#626775]">Center</label>
                  <input type="number" min={2} max={24} value={centerSeats} onChange={(e) => setCenterSeats(Number(e.target.value))} className="h-8 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2 text-[#171A24]" />
                </div>
                <div>
                  <label className="mb-1 block text-[#626775]">Right</label>
                  <input type="number" min={0} max={10} value={rightSeats} onChange={(e) => setRightSeats(Number(e.target.value))} className="h-8 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2 text-[#171A24]" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-[#626775]">Seat Gap</label>
                  <input type="number" step="0.02" value={seatSpacing} onChange={(e) => setSeatSpacing(Number(e.target.value))} className="h-8 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2 text-[#171A24]" />
                </div>
                <div>
                  <label className="mb-1 block text-[#626775]">Row Gap</label>
                  <input type="number" step="0.02" value={rowSpacing} onChange={(e) => setRowSpacing(Number(e.target.value))} className="h-8 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2 text-[#171A24]" />
                </div>
                <div>
                  <label className="mb-1 block text-[#626775]">Aisle W</label>
                  <input type="number" step="0.05" value={aisleWidth} onChange={(e) => setAisleWidth(Number(e.target.value))} className="h-8 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2 text-[#171A24]" />
                </div>
              </div>

              <button
                onClick={handleRegenerate}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-md bg-[#E52D32] font-semibold text-white hover:bg-[#C91F27]"
              >
                <Save className="h-4 w-4" /> Regenerate & Save Version
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
