import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, FlaskConical, Play, RotateCcw, ShieldCheck, Users, Zap } from 'lucide-react';
import { apiFetch, wsUrl } from '../../api/client';
import type { LayoutConfig, ShowSeat } from '../../types';
import { AuditoriumScene, type CameraPreset } from '../../components/three/AuditoriumScene';
import type { AudienceMode } from '../../components/three/InstancedAudience';

type SimTab = 'WALKTHROUGH' | 'LIVE_BOOKING' | 'STRESS_TEST' | 'OCCUPANCY' | 'PRICING' | 'ANGLES';

export function SimulationLabPage() {
  const [tab, setTab] = useState<SimTab>('LIVE_BOOKING');
  const [sessionId, setSessionId] = useState<number | null>(null);

  // Walkthrough / Camera / Lighting
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('REAR_OVERVIEW');
  const [cameraNonce, setCameraNonce] = useState(0);
  const [movieMode, setMovieMode] = useState(false);
  const [lightsOn, setLightsOn] = useState(true);
  const [discoMode, setDiscoMode] = useState(false);
  const [laserMode, setLaserMode] = useState(false);
  const [audienceMode, setAudienceMode] = useState<AudienceMode>('OFF');
  const [screenBrightness, setScreenBrightness] = useState(0.95);
  const [ceilingLight, setCeilingLight] = useState(1.0);
  const [wallLight, setWallLight] = useState(1.0);

  // Live booking sim
  const [simCustomers, setSimCustomers] = useState(10);
  const [conflictProb, setConflictProb] = useState(0.3);

  // Stress test
  const [stressSeatId, setStressSeatId] = useState<number | null>(null);
  const [stressWorkers, setStressWorkers] = useState(16);
  const [stressResult, setStressResult] = useState<any>(null);

  // Occupancy sim
  const [occPct, setOccPct] = useState(65);
  const [occPattern, setOccPattern] = useState('CENTER_OUT');

  // Pricing sim
  const [pOcc, setPOcc] = useState(65);
  const [pHours, setPHours] = useState(2.5);
  const [pWeekend, setPWeekend] = useState(true);
  const [pDemand, setPDemand] = useState(true);
  const [pricingPreview, setPricingPreview] = useState<any>(null);

  // Viewing angle comparison
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [angleData, setAngleData] = useState<any[]>([]);
  const [previewSeat, setPreviewSeat] = useState<ShowSeat | null>(null);

  const { data: auds = [] } = useQuery({
    queryKey: ['auditoriums'],
    queryFn: () => apiFetch<any[]>('/api/auditoriums'),
  });
  const layoutId: number | null = auds[0]?.published_layout_version_id || null;

  const { data: layout } = useQuery({
    queryKey: ['sim-layout', layoutId],
    queryFn: () => apiFetch<LayoutConfig & { seats: any[] }>(`/api/auditoriums/layouts/${layoutId}`),
    enabled: !!layoutId,
  });

  // Create or restore isolated simulation session
  useEffect(() => {
    if (!layoutId || sessionId) return;
    apiFetch<any>('/api/simulation/sessions', {
      method: 'POST',
      body: JSON.stringify({ name: 'Interactive 3D Lab Session', mode: 'LIVE_BOOKING', layout_version_id: layoutId }),
    })
      .then((s) => setSessionId(s.id))
      .catch(() => {});
  }, [layoutId, sessionId]);

  const { data: simState, refetch: refetchSim } = useQuery({
    queryKey: ['sim-session', sessionId],
    queryFn: () => apiFetch<any>(`/api/simulation/sessions/${sessionId}`),
    enabled: !!sessionId,
  });

  // Live WS for sim
  useEffect(() => {
    if (!sessionId) return;
    const ws = new WebSocket(wsUrl(`/ws/simulation/${sessionId}`));
    ws.onmessage = () => refetchSim();
    return () => ws.close();
  }, [sessionId, refetchSim]);

  const simSeats: ShowSeat[] = useMemo(() => {
    if (!layout) return [];
    const stateMap = new Map<number, { status: string; holder_label: string }>();
    (simState?.seat_states || []).forEach((st: any) => stateMap.set(st.seat_id, st));

    return layout.seats.map((s: any) => {
      const st = stateMap.get(s.id);
      return {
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
        status: (st?.status as any) || 'AVAILABLE',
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
      };
    });
  }, [layout, simState]);

  useEffect(() => {
    if (!stressSeatId && simSeats.length > 0) {
      const mid = simSeats[Math.floor(simSeats.length / 2)];
      setStressSeatId(mid.seat_id);
    }
  }, [simSeats, stressSeatId]);

  const runLiveStep = async () => {
    if (!sessionId) return;
    await apiFetch(`/api/simulation/sessions/${sessionId}/step`, {
      method: 'POST',
      body: JSON.stringify({ num_customers: simCustomers, conflict_probability: conflictProb }),
    });
    refetchSim();
  };

  const runStress = async () => {
    if (!sessionId || !stressSeatId) return;
    const res = await apiFetch<any>(`/api/simulation/sessions/${sessionId}/stress-test`, {
      method: 'POST',
      body: JSON.stringify({ target_seat_id: stressSeatId, concurrent_users: stressWorkers }),
    });
    setStressResult(res);
    refetchSim();
  };

  const runOccupancy = async () => {
    if (!sessionId) return;
    await apiFetch(`/api/simulation/sessions/${sessionId}/occupancy`, {
      method: 'POST',
      body: JSON.stringify({ target_occupancy_pct: occPct, pattern: occPattern }),
    });
    refetchSim();
  };

  const resetSim = async () => {
    if (!sessionId) return;
    await apiFetch(`/api/simulation/sessions/${sessionId}/reset`, { method: 'POST' });
    setStressResult(null);
    refetchSim();
  };

  const runPricingPreview = async () => {
    if (!layoutId) return;
    const res = await apiFetch<any>('/api/simulation/pricing-preview', {
      method: 'POST',
      body: JSON.stringify({
        layout_version_id: layoutId,
        occupancy_pct: pOcc,
        hours_before_show: pHours,
        is_weekend: pWeekend,
        demand_pricing_enabled: pDemand,
      }),
    });
    setPricingPreview(res);
  };

  useEffect(() => {
    if (tab === 'PRICING' && layoutId) {
      runPricingPreview().catch(() => {});
    }
  }, [tab, layoutId, pOcc, pHours, pWeekend, pDemand]);

  const handleSeatClick = async (seat: ShowSeat) => {
    if (tab === 'STRESS_TEST') {
      setStressSeatId(seat.seat_id);
      return;
    }
    if (tab === 'ANGLES') {
      const next = compareIds.includes(seat.seat_id)
        ? compareIds.filter((id) => id !== seat.seat_id)
        : [...compareIds.slice(-2), seat.seat_id];
      setCompareIds(next);
      setPreviewSeat(seat);
      if (next.length && layoutId) {
        const res = await apiFetch<{ seats: any[] }>('/api/simulation/viewing-angles', {
          method: 'POST',
          body: JSON.stringify({ layout_version_id: layoutId, seat_ids: next }),
        });
        setAngleData(res.seats);
      } else {
        setAngleData([]);
      }
      return;
    }
    setPreviewSeat(seat);
  };

  const metrics = simState?.metrics || {};

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E6E6] pb-4">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-[#171A24]">
            <FlaskConical className="h-5 w-5 text-[#E52D32]" />
            3D Auditorium Simulation Laboratory
          </h1>
          <p className="mt-0.5 text-xs text-[#626775]">
            Isolated sandbox for concurrency stress tests, live lock contention, occupancy patterns, dynamic pricing, and sightlines.
          </p>
        </div>

        <button
          onClick={resetSim}
          className="flex items-center gap-1.5 rounded-lg border border-[#E6E6E6] bg-white px-3 py-2 text-xs font-medium text-[#171A24] hover:bg-[#F7F7F5] shadow-xs transition"
        >
          <RotateCcw className="h-3.5 w-3.5 text-[#626775]" /> Reset Simulation State
        </button>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E6E6E6] bg-white p-1.5 text-xs shadow-xs">
        {(
          [
            ['LIVE_BOOKING', 'Live Booking Sim'],
            ['STRESS_TEST', 'Concurrency Stress Test'],
            ['OCCUPANCY', 'Occupancy Patterns'],
            ['PRICING', 'Dynamic Pricing Lab'],
            ['ANGLES', 'Viewing-Angle Comparison'],
            ['WALKTHROUGH', '3D Walkthrough & Lighting'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`rounded-lg px-3 py-1.5 font-medium transition ${
              tab === k ? 'bg-[#E52D32] text-white' : 'text-[#626775] hover:bg-[#F7F7F5] hover:text-[#171A24]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Shared 3D Auditorium */}
        <div className="lg:col-span-8 h-[560px] overflow-hidden rounded-xl border border-[#E6E6E6] bg-[#070709] shadow-sm">
          {layout && (
            <AuditoriumScene
              layout={layout}
              seats={simSeats}
              selectedSeatIds={
                tab === 'STRESS_TEST' && stressSeatId
                  ? [stressSeatId]
                  : tab === 'ANGLES'
                  ? compareIds
                  : previewSeat
                  ? [previewSeat.seat_id]
                  : []
              }
              cameraPreset={cameraPreset}
              cameraResetNonce={cameraNonce}
              previewSeat={previewSeat}
              movieMode={movieMode}
              lightsOn={lightsOn}
              discoMode={discoMode}
              laserMode={laserMode}
              audienceMode={audienceMode}
              screenBrightness={screenBrightness}
              ceilingLight={ceilingLight}
              wallLight={wallLight}
              aspectRatio={layout.screen_aspect_ratio}
              customProjectionUrl={null}
              onSeatClick={handleSeatClick}
            />
          )}
        </div>

        {/* Lab Control Panel */}
        <div className="lg:col-span-4 rounded-xl border border-[#E6E6E6] bg-white p-4 space-y-4 text-xs overflow-y-auto max-h-[560px] shadow-sm">
          {tab === 'LIVE_BOOKING' && (
            <div className="space-y-3">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[#171A24]">
                <Users className="h-4 w-4 text-[#E52D32]" /> Live Customer Contention Simulator
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-[#626775] mb-1">Simulated Customers</label>
                  <input type="number" min={1} max={50} value={simCustomers} onChange={(e) => setSimCustomers(Number(e.target.value))} className="w-full rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 py-1.5 text-[#171A24] focus:border-[#E52D32] focus:outline-none" />
                </div>
                <div>
                  <label className="block font-medium text-[#626775] mb-1">Hot-Seat Contention</label>
                  <input type="number" min={0} max={1} step={0.05} value={conflictProb} onChange={(e) => setConflictProb(Number(e.target.value))} className="w-full rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 py-1.5 text-[#171A24] focus:border-[#E52D32] focus:outline-none" />
                </div>
              </div>
              <button onClick={runLiveStep} className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#E52D32] py-2 font-semibold text-white hover:bg-[#C91F27] transition">
                <Play className="h-3.5 w-3.5" /> Run Simulation Step
              </button>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <div className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] p-2.5 text-[#171A24]">Requests: <strong>{metrics.total_requests || 0}</strong></div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-700">Confirmed: <strong>{metrics.successful_bookings || 0}</strong></div>
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-800">Conflicts: <strong>{metrics.conflicted_requests || 0}</strong></div>
                <div className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] p-2.5 text-[#171A24]">Occupancy: <strong>{metrics.occupancy_pct || 0}%</strong></div>
              </div>

              <div className="space-y-1 max-h-48 overflow-y-auto pt-2">
                <p className="font-semibold text-[#626775]">Recent Isolated Simulation Events</p>
                {(simState?.events || []).slice(0, 12).map((ev: any) => (
                  <div key={ev.id} className="flex justify-between rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 py-1.5 text-[#171A24]">
                    <span>{ev.actor_label} → {ev.seat_code || '-'}</span>
                    <span className={ev.outcome === 'CONFLICT' ? 'font-medium text-amber-700' : 'font-medium text-emerald-700'}>{ev.outcome}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'STRESS_TEST' && (
            <div className="space-y-3">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[#171A24]">
                <Zap className="h-4 w-4 text-amber-600" /> Parallel Lock Race Stress Test
              </h2>
              <p className="text-[#626775]">
                Click any seat in 3D to target it, then launch parallel database transactions competing for that exact seat.
              </p>
              <div className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] p-2.5 text-[#626775]">
                Target Seat: <strong className="text-[#171A24]">{simSeats.find((s) => s.seat_id === stressSeatId)?.seat_code || 'Select seat'}</strong>
              </div>
              <div>
                <label className="block font-medium text-[#626775] mb-1">Simultaneous Threads</label>
                <input type="number" min={2} max={32} value={stressWorkers} onChange={(e) => setStressWorkers(Number(e.target.value))} className="w-full rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 py-1.5 text-[#171A24] focus:border-[#E52D32] focus:outline-none" />
              </div>
              <button
                disabled={!sessionId || !stressSeatId}
                onClick={runStress}
                className="w-full rounded-lg bg-[#E52D32] py-2 font-semibold text-white hover:bg-[#C91F27] disabled:opacity-40 transition"
              >
                {!sessionId || !stressSeatId ? 'Initializing Session...' : `Fire ${stressWorkers} Simultaneous Requests`}
              </button>

              {stressResult && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 space-y-1.5 text-[#171A24]">
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-800">
                    <ShieldCheck className="h-4 w-4" />
                    Single Owner Verified: {stressResult.single_owner_verified ? 'PASS (1 Winner)' : 'FAIL'}
                  </div>
                  <p>Target: {stressResult.target_seat_code} · Winner: <strong>{stressResult.winner_actor}</strong></p>
                  <p className="text-[#626775]">Total: {stressResult.total_requests} · Conflicts (409): {stressResult.conflicts} · Failed: {stressResult.failed}</p>
                </div>
              )}
            </div>
          )}

          {tab === 'OCCUPANCY' && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-[#171A24]">Occupancy Pattern Generator</h2>
              <div>
                <label className="block font-medium text-[#626775] mb-1">Target Occupancy ({occPct}%)</label>
                <input type="range" min={0} max={100} step={5} value={occPct} onChange={(e) => setOccPct(Number(e.target.value))} className="w-full accent-[#E52D32]" />
              </div>
              <div>
                <label className="block font-medium text-[#626775] mb-1">Fill Pattern</label>
                <select value={occPattern} onChange={(e) => setOccPattern(e.target.value)} className="w-full rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 py-2 text-[#171A24] focus:border-[#E52D32] focus:outline-none">
                  <option value="CENTER_OUT">Center Sweet-Spot Outward</option>
                  <option value="FRONT_TO_BACK">Front Rows First</option>
                  <option value="BACK_TO_FRONT">Balcony / Rear First</option>
                  <option value="RANDOM">Random Audience</option>
                </select>
              </div>
              <button onClick={runOccupancy} className="w-full rounded-lg bg-[#E52D32] py-2 font-semibold text-white hover:bg-[#C91F27] transition">
                Populate Simulated Occupancy
              </button>
              <p className="text-[#626775]">Current Simulated Occupancy: <strong className="text-[#171A24]">{metrics.occupancy_pct || 0}%</strong></p>
            </div>
          )}

          {tab === 'PRICING' && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-[#171A24]">Dynamic Pricing Engine Lab</h2>
              <div>
                <label className="block font-medium text-[#626775] mb-1">Simulated Occupancy ({pOcc}%)</label>
                <input type="range" min={0} max={100} step={5} value={pOcc} onChange={(e) => setPOcc(Number(e.target.value))} className="w-full accent-[#E52D32]" />
              </div>
              <div>
                <label className="block font-medium text-[#626775] mb-1">Hours Until Showtime ({pHours}h)</label>
                <input type="range" min={0.5} max={48} step={0.5} value={pHours} onChange={(e) => setPHours(Number(e.target.value))} className="w-full accent-[#E52D32]" />
              </div>
              <div className="flex gap-4 text-[#171A24]">
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={pWeekend} onChange={(e) => setPWeekend(e.target.checked)} className="accent-[#E52D32]" /> Weekend</label>
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={pDemand} onChange={(e) => setPDemand(e.target.checked)} className="accent-[#E52D32]" /> Demand Surge ON</label>
              </div>
              {pricingPreview?.sections?.map((sec: any) => (
                <div key={sec.category} className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] p-2.5">
                  <div className="flex justify-between font-semibold text-[#171A24]">
                    <span>{sec.section_name}</span>
                    <span>₹{sec.base_price} → <span className="text-emerald-700">₹{sec.simulated_price}</span> ({sec.delta_pct >= 0 ? '+' : ''}{sec.delta_pct}%)</span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#626775]">
                    Rules: {sec.applied_rules.map((r: any) => r.rule_name).join(', ') || 'Base rate only'}
                  </p>
                </div>
              ))}
            </div>
          )}

          {tab === 'ANGLES' && (
            <div className="space-y-3">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[#171A24]">
                <Eye className="h-4 w-4 text-emerald-700" /> Viewing-Angle Comparison Lab
              </h2>
              <p className="text-[#626775]">Click up to 3 seats in 3D to compare sightlines and jump into each seat's first-person view.</p>
              {angleData.map((a) => (
                <div key={a.seat_id} className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <strong className="text-[#171A24]">{a.seat_code} ({a.category})</strong>
                    <span className="text-emerald-700 font-semibold">Score {a.score}/100</span>
                  </div>
                  <p className="text-[#626775]">Dist: {a.distance_m}m · H-Angle: {a.horiz_angle_deg}° · V-Angle: {a.vert_angle_deg}° · FOV: {a.screen_fov_deg}°</p>
                  <button
                    onClick={() => {
                      const s = simSeats.find((x) => x.seat_id === a.seat_id);
                      if (s) {
                        setPreviewSeat(s);
                        setCameraPreset('FIRST_PERSON_SEAT');
                        setCameraNonce((n) => n + 1);
                      }
                    }}
                    className="mt-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 transition"
                  >
                    Enter {a.seat_code} First-Person View
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'WALKTHROUGH' && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-[#171A24]">Auditorium Walkthrough & Lighting</h2>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => { setCameraPreset('REAR_OVERVIEW'); setCameraNonce((n) => n + 1); }} className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] py-1.5 font-medium text-[#171A24] hover:bg-gray-200 transition">Rear Overview</button>
                <button onClick={() => { setCameraPreset('FRONT_OVERVIEW'); setCameraNonce((n) => n + 1); }} className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] py-1.5 font-medium text-[#171A24] hover:bg-gray-200 transition">Front Stage</button>
                <button onClick={() => { setCameraPreset('SIDE_ANGLE'); setCameraNonce((n) => n + 1); }} className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] py-1.5 font-medium text-[#171A24] hover:bg-gray-200 transition">Side Balcony</button>
                <button onClick={() => setMovieMode((m) => !m)} className={`rounded-lg border py-1.5 font-medium transition ${movieMode ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-[#E6E6E6] bg-[#F7F7F5] text-[#171A24]'}`}>
                  {movieMode ? 'Movie Mode ON' : 'Inspection Mode'}
                </button>
                <button onClick={() => setLightsOn((v) => !v)} className={`rounded-lg border py-1.5 font-medium transition ${lightsOn ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-[#171A24] bg-[#171A24] text-white'}`}>
                  {lightsOn ? 'Lights: On' : 'Lights: Off'}
                </button>
                <button onClick={() => setDiscoMode((v) => !v)} className={`rounded-lg border py-1.5 font-medium transition ${discoMode ? 'border-[#E52D32] bg-[#E52D32] text-white' : 'border-[#E6E6E6] bg-[#F7F7F5] text-[#171A24]'}`}>
                  {discoMode ? 'Disco ON' : 'Disco Lights'}
                </button>
                <button onClick={() => setLaserMode((v) => !v)} className={`rounded-lg border py-1.5 font-medium transition ${laserMode ? 'border-[#E52D32] bg-[#E52D32] text-white' : 'border-[#E6E6E6] bg-[#F7F7F5] text-[#171A24]'}`}>
                  {laserMode ? 'Laser ON' : 'Laser Beams'}
                </button>
                <button onClick={() => setAudienceMode((m) => (m === 'OFF' ? 'ALL' : 'OFF'))} className={`rounded-lg border py-1.5 font-medium transition ${audienceMode !== 'OFF' ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-[#E6E6E6] bg-[#F7F7F5] text-[#171A24]'}`}>
                  {audienceMode !== 'OFF' ? 'Audience ON' : 'Fill Audience'}
                </button>
              </div>
              <div>
                <label className="block font-medium text-[#626775] mb-1">Screen Luminance ({Math.round(screenBrightness * 100)}%)</label>
                <input type="range" min={0.2} max={1.5} step={0.05} value={screenBrightness} onChange={(e) => setScreenBrightness(Number(e.target.value))} className="w-full accent-[#E52D32]" />
              </div>
              <div>
                <label className="block font-medium text-[#626775] mb-1">Ceiling Red Cove LEDs ({Math.round(ceilingLight * 100)}%)</label>
                <input type="range" min={0} max={1.5} step={0.05} value={ceilingLight} onChange={(e) => setCeilingLight(Number(e.target.value))} className="w-full accent-[#E52D32]" />
              </div>
              <div>
                <label className="block font-medium text-[#626775] mb-1">Wall Curtain Sconces ({Math.round(wallLight * 100)}%)</label>
                <input type="range" min={0} max={1.5} step={0.05} value={wallLight} onChange={(e) => setWallLight(Number(e.target.value))} className="w-full accent-[#E52D32]" />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
