import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  Compass,
  Disc,
  Eye,
  Grid,
  Info,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Trash2,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import { apiFetch, getClientSessionToken, wsUrl } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';
import type {
  BookingRecord,
  RecommendationResponse,
  ShowSeat,
  ShowSeatsPayload,
} from '../../types';
import { CustomerNavbar } from '../../components/ui/CustomerNavbar';
import { AuditoriumScene, type CameraPreset } from '../../components/three/AuditoriumScene';
import type { AudienceMode } from '../../components/three/InstancedAudience';
import { SeatMap2D } from '../../components/three/SeatMap2D';

export function BookingPage() {
  const { showId } = useParams<{ showId: string }>();
  const numericShowId = Number(showId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAppStore();
  const sessionToken = useMemo(() => getClientSessionToken(), []);

  const [viewMode, setViewMode] = useState<'3D' | '2D'>('3D');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('REAR_OVERVIEW');
  const [cameraResetNonce, setCameraResetNonce] = useState(0);
  const [movieMode, setMovieMode] = useState(false);
  const [lightsOn, setLightsOn] = useState(true);
  const [discoMode, setDiscoMode] = useState(false);
  const [laserMode, setLaserMode] = useState(false);
  const [audienceMode, setAudienceMode] = useState<AudienceMode>('OFF');
  const [screenBrightness, setScreenBrightness] = useState(0.95);
  const [ceilingLight, setCeilingLight] = useState(1.0);
  const [wallLight, setWallLight] = useState(1.0);
  const [aspectRatio, setAspectRatio] = useState('2.39:1');
  const [customProjUrl, setCustomProjUrl] = useState<string | null>(null);
  const [showLightingControls, setShowLightingControls] = useState(false);

  const [hoveredSeat, setHoveredSeat] = useState<ShowSeat | null>(null);
  const [previewSeat, setPreviewSeat] = useState<ShowSeat | null>(null);
  const [selectedSeatIds, setSelectedSeatIds] = useState<number[]>([]);
  const [lockExpiresAt, setLockExpiresAt] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [actionError, setActionError] = useState('');
  const [wsConnected, setWsConnected] = useState(false);

  // Recommendations & Group booking
  const [groupSize, setGroupSize] = useState(2);
  const [budgetMax, setBudgetMax] = useState<string>('');
  const [recs, setRecs] = useState<RecommendationResponse | null>(null);
  const [highlightedRecIds, setHighlightedRecIds] = useState<number[]>([]);
  const [loadingRecs, setLoadingRecs] = useState(false);

  // Checkout Modal state
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [customerName, setCustomerName] = useState(user?.full_name || '');
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [promoCode, setPromoCode] = useState('');
  const [pendingBooking, setPendingBooking] = useState<BookingRecord | null>(null);
  const [paymentModeLabel, setPaymentModeLabel] = useState<string>('PAYMENT_SIMULATION');
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['show-seats', numericShowId, sessionToken],
    queryFn: () =>
      apiFetch<ShowSeatsPayload>(
        `/api/shows/${numericShowId}/seats?session_token=${encodeURIComponent(sessionToken)}`
      ),
    enabled: !!numericShowId,
  });

  useEffect(() => {
    if (user) {
      setCustomerName((prev) => prev || user.full_name);
      setCustomerEmail((prev) => prev || user.email);
      setCustomerPhone((prev) => prev || user.phone);
    }
  }, [user]);

  useEffect(() => {
    if (!data) return;
    const myLocked = data.seats.filter((s) => s.status === 'LOCKED' && s.locked_by_me);
    if (myLocked.length > 0 && selectedSeatIds.length === 0) {
      setSelectedSeatIds(myLocked.map((s) => s.seat_id));
      setLockExpiresAt(myLocked[0].lock_expires_at);
    }
  }, [data]);

  useEffect(() => {
    if (!numericShowId) return;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl(`/ws/shows/${numericShowId}`));
      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => setWsConnected(false);
      ws.onmessage = () => {
        queryClient.invalidateQueries({ queryKey: ['show-seats', numericShowId] });
      };
    } catch {
      setWsConnected(false);
    }
    return () => {
      ws?.close();
    };
  }, [numericShowId, queryClient]);

  useEffect(() => {
    if (!lockExpiresAt || selectedSeatIds.length === 0) {
      setSecondsLeft(0);
      return;
    }
    const normalized = lockExpiresAt.endsWith('Z') || lockExpiresAt.includes('+') ? lockExpiresAt : `${lockExpiresAt}Z`;
    const update = () => {
      const diff = Math.max(0, Math.floor((new Date(normalized).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
      if (diff === 0 && selectedSeatIds.length > 0) {
        setSelectedSeatIds([]);
        setLockExpiresAt(null);
        setActionError('Seat reservation timer expired. Seats have been released.');
        refetch();
      }
    };
    update();
    const t = setInterval(update, 1000);
    return () => clearInterval(t);
  }, [lockExpiresAt, selectedSeatIds.length, refetch]);

  const seatMap = useMemo(() => {
    const m = new Map<number, ShowSeat>();
    data?.seats.forEach((s) => m.set(s.seat_id, s));
    return m;
  }, [data]);

  const selectedSeats = useMemo(
    () => selectedSeatIds.map((id) => seatMap.get(id)).filter(Boolean) as ShowSeat[],
    [selectedSeatIds, seatMap]
  );

  const subtotal = useMemo(
    () => selectedSeats.reduce((acc, s) => acc + s.dynamic_price, 0),
    [selectedSeats]
  );
  const convenienceFee = Math.round(subtotal * 0.06 * 100) / 100;
  const taxGst = Math.round((subtotal + convenienceFee) * 0.18 * 100) / 100;
  const grandTotal = Math.round((subtotal + convenienceFee + taxGst) * 100) / 100;

  const applySeatSelection = async (nextIds: number[]) => {
    setActionError('');
    if (nextIds.length === 0) {
      if (selectedSeatIds.length > 0) {
        try {
          await apiFetch(`/api/shows/${numericShowId}/locks/release`, {
            method: 'POST',
            body: JSON.stringify({ seat_ids: selectedSeatIds, session_token: sessionToken }),
          });
        } catch {
          // ignore
        }
      }
      setSelectedSeatIds([]);
      setLockExpiresAt(null);
      refetch();
      return;
    }

    const removed = selectedSeatIds.filter((id) => !nextIds.includes(id));
    if (removed.length > 0) {
      await apiFetch(`/api/shows/${numericShowId}/locks/release`, {
        method: 'POST',
        body: JSON.stringify({ seat_ids: removed, session_token: sessionToken }),
      });
    }

    const res = await apiFetch<{ expires_at: string }>(`/api/shows/${numericShowId}/locks`, {
      method: 'POST',
      body: JSON.stringify({ seat_ids: nextIds, session_token: sessionToken }),
    });
    setSelectedSeatIds(nextIds);
    setLockExpiresAt(res.expires_at);
    const latestSeat = seatMap.get(nextIds[nextIds.length - 1]);
    if (latestSeat) setPreviewSeat(latestSeat);
    refetch();
  };

  const handleSeatClick = async (seat: ShowSeat) => {
    setActionError('');
    const isAlreadySelected = selectedSeatIds.includes(seat.seat_id);
    if (!isAlreadySelected && (seat.status === 'BOOKED' || seat.status === 'ADMIN_BLOCKED' || (seat.status === 'LOCKED' && !seat.locked_by_me))) {
      setActionError(`Seat ${seat.seat_code} is unavailable (${seat.status.replace('_', ' ')}).`);
      return;
    }

    try {
      const nextIds = isAlreadySelected
        ? selectedSeatIds.filter((id) => id !== seat.seat_id)
        : [...selectedSeatIds, seat.seat_id];
      await applySeatSelection(nextIds);
    } catch (err: any) {
      setActionError(err.message || 'Could not lock seat.');
      refetch();
    }
  };

  const handleRenewLock = async () => {
    if (!selectedSeatIds.length) return;
    setActionError('');
    try {
      const res = await apiFetch<{ expires_at: string }>(`/api/shows/${numericShowId}/locks/renew`, {
        method: 'POST',
        body: JSON.stringify({ seat_ids: selectedSeatIds, session_token: sessionToken }),
      });
      setLockExpiresAt(res.expires_at);
    } catch (err: any) {
      setActionError(err.message);
    }
  };

  const handleFindRecommendations = async () => {
    setLoadingRecs(true);
    setActionError('');
    try {
      const res = await apiFetch<RecommendationResponse>(`/api/shows/${numericShowId}/recommendations`, {
        method: 'POST',
        body: JSON.stringify({
          group_size: groupSize,
          budget_max: budgetMax ? Number(budgetMax) : null,
        }),
      });
      setRecs(res);
      if (res.best_overall) {
        setHighlightedRecIds(res.best_overall.seat_ids);
      }
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setLoadingRecs(false);
    }
  };

  const handleStartCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutBusy(true);
    setActionError('');
    try {
      const idemKey = `idem_${numericShowId}_${sessionToken}_${selectedSeatIds.join('-')}_${Date.now()}`;
      const res = await apiFetch<{ booking: BookingRecord; payment_order: { mode: string } }>(
        '/api/bookings/checkout',
        {
          method: 'POST',
          body: JSON.stringify({
            show_id: numericShowId,
            seat_ids: selectedSeatIds,
            session_token: sessionToken,
            customer_name: customerName,
            customer_email: customerEmail,
            customer_phone: customerPhone,
            promo_code: promoCode || null,
            idempotency_key: idemKey,
          }),
        }
      );
      setPendingBooking(res.booking);
      setPaymentModeLabel(res.payment_order.mode);
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleCompletePayment = async () => {
    if (!pendingBooking) return;
    setCheckoutBusy(true);
    setActionError('');
    try {
      const conf = await apiFetch<BookingRecord>(`/api/bookings/${pendingBooking.id}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ session_token: sessionToken, simulate_success: true }),
      });
      setConfirmedBooking(conf);
      setPendingBooking(null);
      setCheckoutOpen(false);
      setSelectedSeatIds([]);
      setLockExpiresAt(null);
      refetch();
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setCheckoutBusy(false);
    }
  };

  if (isLoading || !data) {
    return (
      <div className="min-h-screen bg-[#F7F7F5] text-[#171A24]">
        <CustomerNavbar />
        <div className="flex h-[80vh] items-center justify-center text-sm text-[#626775]">
          Loading 3D Auditorium & Live Seat Inventory...
        </div>
      </div>
    );
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F7F5] text-[#171A24]">
      <CustomerNavbar />

      {/* Clean Light Show Context Bar */}
      <div className="border-b border-[#E6E6E6] bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-1 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 py-1 text-xs font-medium text-[#171A24] hover:border-[#171A24]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </Link>
            <h1 className="text-base font-bold text-[#171A24]">{data.show.movie_title}</h1>
            <span className="text-xs font-medium text-[#626775]">
              {new Date(data.show.start_time).toLocaleString([], {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
            <span className="rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 py-0.5 text-[11px] font-medium text-[#171A24]">
              {data.show.auditorium_name} (Layout v{data.layout.version_number})
            </span>
            <span
              title="Dimensions, row count, and seat geometry are configurable in the 3D Layout Editor."
              className="hidden md:inline-flex items-center gap-1 rounded-md border border-[#E6E6E6] bg-white px-2 py-0.5 text-[11px] text-[#626775]"
            >
              <Info className="h-3 w-3 text-[#E52D32]" />
              Configurable 3D Reconstruction ({data.seats.length} seats)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                wsConnected
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border border-[#E6E6E6] bg-[#F7F7F5] text-[#626775]'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${wsConnected ? 'bg-emerald-600' : 'bg-zinc-400'}`} />
              {wsConnected ? 'Live Sync' : 'Polling'}
            </span>

            <div className="inline-flex rounded-md border border-[#E6E6E6] bg-[#F7F7F5] p-0.5 text-xs">
              <button
                onClick={() => setViewMode('3D')}
                className={`rounded px-3 py-1 font-semibold transition ${
                  viewMode === '3D' ? 'bg-[#E52D32] text-white' : 'text-[#626775] hover:text-[#171A24]'
                }`}
              >
                3D Auditorium
              </button>
              <button
                onClick={() => setViewMode('2D')}
                className={`flex items-center gap-1 rounded px-3 py-1 font-semibold transition ${
                  viewMode === '2D' ? 'bg-[#E52D32] text-white' : 'text-[#626775] hover:text-[#171A24]'
                }`}
              >
                <Grid className="h-3 w-3" />
                2D Fallback
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="mx-auto grid w-full max-w-[1600px] flex-1 gap-4 p-4 lg:grid-cols-12">
        {/* Left/Center: 3D Auditorium Viewport inside clean Light Card */}
        <div className="flex flex-col gap-3 lg:col-span-8 xl:col-span-9">
          <div className="relative h-[540px] w-full overflow-hidden rounded-xl border border-[#E6E6E6] bg-[#070709] shadow-sm lg:h-[630px]">
            {viewMode === '3D' ? (
              <AuditoriumScene
                layout={data.layout}
                seats={data.seats}
                selectedSeatIds={selectedSeatIds}
                recommendedSeatIds={highlightedRecIds}
                cameraPreset={cameraPreset}
                cameraResetNonce={cameraResetNonce}
                previewSeat={previewSeat || selectedSeats[0] || null}
                movieMode={movieMode}
                lightsOn={lightsOn}
                discoMode={discoMode}
                laserMode={laserMode}
                audienceMode={audienceMode}
                screenBrightness={screenBrightness}
                ceilingLight={ceilingLight}
                wallLight={wallLight}
                aspectRatio={aspectRatio}
                customProjectionUrl={customProjUrl}
                onSeatClick={handleSeatClick}
                onSeatHover={setHoveredSeat}
                onRenderFallback={() => setViewMode('2D')}
              />
            ) : (
              <SeatMap2D
                seats={data.seats}
                selectedSeatIds={selectedSeatIds}
                recommendedSeatIds={highlightedRecIds}
                onSeatClick={handleSeatClick}
              />
            )}

            {/* Hovered Seat Floating Card */}
            {hoveredSeat && (
              <div className="pointer-events-none absolute left-3 top-3 rounded-lg border border-[#E6E6E6] bg-white/95 px-3 py-2 text-xs shadow-md">
                <div className="flex items-center gap-2 font-bold text-[#171A24]">
                  <span>Seat {hoveredSeat.seat_code}</span>
                  <span className="rounded bg-[#F7F7F5] border border-[#E6E6E6] px-1.5 py-0.5 text-[10px] font-semibold text-[#626775]">
                    {hoveredSeat.category.replace('_', ' ')}
                  </span>
                </div>
                <p className="mt-0.5 text-[#626775]">
                  Row {hoveredSeat.row_label} · ₹{hoveredSeat.dynamic_price.toFixed(0)} · {hoveredSeat.horiz_angle_deg}° angle ·{' '}
                  {hoveredSeat.distance_m}m
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                  Status: {hoveredSeat.status}{hoveredSeat.is_accessible ? ' · Accessible' : ''}
                </p>
              </div>
            )}

            {/* Accessible Seat Legend Strip */}
            <div className="absolute bottom-3 left-3 flex flex-wrap items-center gap-2.5 rounded-lg border border-[#E6E6E6] bg-white/95 px-3 py-1.5 text-[11px] font-medium text-[#171A24] shadow-sm">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#c81e2b]" />Available</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#10b981]" />Selected (✓)</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#0ea5e9]" />Your Lock</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#f59e0b]" />Locked (⏳)</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#27272a]" />Booked (×)</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#6b21a8]" />Blocked</span>
            </div>
          </div>

          {/* Light Camera & Auditorium Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6E6E6] bg-white p-3 shadow-sm">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="mr-1 flex items-center gap-1 font-semibold text-[#626775]">
                <Camera className="h-3.5 w-3.5 text-[#E52D32]" /> Camera:
              </span>
              {(
                [
                  ['REAR_OVERVIEW', 'Rear Overview'],
                  ['FRONT_OVERVIEW', 'Front Stage View'],
                  ['SIDE_ANGLE', 'Side Balcony'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => {
                    setCameraPreset(key);
                    setCameraResetNonce((n) => n + 1);
                  }}
                  className={`rounded-md px-2.5 py-1.5 font-medium transition ${
                    cameraPreset === key
                      ? 'bg-[#E52D32] text-white'
                      : 'border border-[#E6E6E6] bg-[#F7F7F5] text-[#171A24] hover:border-[#171A24]'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                disabled={!previewSeat && selectedSeats.length === 0}
                onClick={() => {
                  if (cameraPreset === 'FIRST_PERSON_SEAT') {
                    setCameraPreset('REAR_OVERVIEW');
                    setCameraResetNonce((n) => n + 1);
                    return;
                  }
                  const target = selectedSeats[0] || previewSeat;
                  if (target) {
                    setPreviewSeat(target);
                    setCameraPreset('FIRST_PERSON_SEAT');
                    setCameraResetNonce((n) => n + 1);
                  }
                }}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 font-medium transition disabled:opacity-40 ${
                  cameraPreset === 'FIRST_PERSON_SEAT'
                    ? 'bg-emerald-600 text-white'
                    : 'border border-emerald-600/40 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>
                  {cameraPreset === 'FIRST_PERSON_SEAT'
                    ? 'Exit Seat View'
                    : `Sit in ${selectedSeats[0]?.seat_code || previewSeat?.seat_code || 'Seat'}`}
                </span>
              </button>
              <button
                onClick={() => {
                  setCameraPreset('REAR_OVERVIEW');
                  setCameraResetNonce((n) => n + 1);
                }}
                className="flex items-center gap-1 rounded-md border border-[#E6E6E6] bg-white px-2.5 py-1.5 font-medium text-[#626775] hover:text-[#171A24]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                onClick={() => setLightsOn((v) => !v)}
                className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 font-medium transition ${
                  lightsOn
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-[#171A24] bg-[#171A24] text-white'
                }`}
              >
                <Lightbulb className="h-3.5 w-3.5" />
                {lightsOn ? 'Lights: On' : 'Lights: Off'}
              </button>
              <button
                onClick={() => setDiscoMode((v) => !v)}
                className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 font-medium transition ${
                  discoMode
                    ? 'border-[#E52D32] bg-[#E52D32] text-white'
                    : 'border-[#E6E6E6] bg-white text-[#171A24] hover:border-[#171A24]'
                }`}
              >
                <Disc className="h-3.5 w-3.5" />
                Disco
              </button>
              <button
                onClick={() => setLaserMode((v) => !v)}
                className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 font-medium transition ${
                  laserMode
                    ? 'border-[#E52D32] bg-[#E52D32] text-white'
                    : 'border-[#E6E6E6] bg-white text-[#171A24] hover:border-[#171A24]'
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                Laser
              </button>
              <button
                onClick={() =>
                  setAudienceMode((m) => (m === 'OFF' ? 'ALL' : m === 'ALL' ? 'BOOKED_ONLY' : 'OFF'))
                }
                className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 font-medium transition ${
                  audienceMode !== 'OFF'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                    : 'border-[#E6E6E6] bg-white text-[#171A24] hover:border-[#171A24]'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                {audienceMode === 'ALL'
                  ? 'Audience: Full Hall'
                  : audienceMode === 'BOOKED_ONLY'
                  ? 'Audience: Booked'
                  : 'Fill Audience'}
              </button>
              <button
                onClick={() => setMovieMode((m) => !m)}
                className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 font-medium ${
                  movieMode
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-[#E6E6E6] bg-[#F7F7F5] text-[#171A24]'
                }`}
              >
                {movieMode ? 'Movie Dim' : 'Inspection'}
              </button>
              <button
                onClick={() => setShowLightingControls((v) => !v)}
                className="rounded-md border border-[#E6E6E6] bg-white px-2.5 py-1.5 font-medium text-[#171A24] hover:border-[#171A24]"
              >
                Screen & Lights
              </button>
            </div>
          </div>

          {showLightingControls && (
            <div className="grid gap-4 rounded-xl border border-[#E6E6E6] bg-white p-4 text-xs shadow-sm sm:grid-cols-4">
              <div>
                <label className="mb-1 block font-medium text-[#626775]">
                  Screen Brightness ({Math.round(screenBrightness * 100)}%)
                </label>
                <input
                  type="range"
                  min={0.2}
                  max={1.5}
                  step={0.05}
                  value={screenBrightness}
                  onChange={(e) => setScreenBrightness(Number(e.target.value))}
                  className="w-full accent-[#E52D32]"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#626775]">
                  Ceiling Cove LEDs ({Math.round(ceilingLight * 100)}%)
                </label>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={ceilingLight}
                  onChange={(e) => setCeilingLight(Number(e.target.value))}
                  className="w-full accent-[#E52D32]"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#626775]">
                  Wall Sconces ({Math.round(wallLight * 100)}%)
                </label>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={wallLight}
                  onChange={(e) => setWallLight(Number(e.target.value))}
                  className="w-full accent-[#E52D32]"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="font-medium text-[#626775]">Aspect & Projection Image</label>
                <div className="flex gap-1.5">
                  <select
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value)}
                    className="rounded-md border border-[#E6E6E6] bg-white px-2 py-1 text-[#171A24]"
                  >
                    <option value="2.39:1">2.39:1 Scope</option>
                    <option value="1.85:1">1.85:1 Flat</option>
                    <option value="16:9">16:9</option>
                  </select>
                  <label className="cursor-pointer rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 py-1 font-medium text-[#171A24] hover:border-[#171A24]">
                    Upload Slide
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) setCustomProjUrl(URL.createObjectURL(f));
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Side Panel: Smart Recommendations + Booking Summary */}
        <div className="flex flex-col gap-4 lg:col-span-4 xl:col-span-3">
          {/* Smart Seat & Group Assistant */}
          <div className="rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#171A24]">
                <Sparkles className="h-4 w-4 text-[#E52D32]" />
                Smart Seat & Group Finder
              </h2>
              <span className="text-[11px] font-medium text-[#626775]">{data.counts.AVAILABLE || 0} open</span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div>
                <label className="mb-1 flex items-center gap-1 font-medium text-[#626775]">
                  <Users className="h-3 w-3" /> Group Size
                </label>
                <select
                  value={groupSize}
                  onChange={(e) => setGroupSize(Number(e.target.value))}
                  className="h-9 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 text-[#171A24]"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'Seat' : 'Adjacent Seats'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#626775]">Max ₹ / Seat</label>
                <input
                  type="number"
                  placeholder="Any"
                  value={budgetMax}
                  onChange={(e) => setBudgetMax(e.target.value)}
                  className="h-9 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 text-[#171A24]"
                />
              </div>
            </div>

            <button
              onClick={handleFindRecommendations}
              disabled={loadingRecs}
              className="mt-3 h-9 w-full rounded-md border border-[#E52D32] bg-white text-xs font-semibold text-[#E52D32] transition hover:bg-[#E52D32] hover:text-white"
            >
              {loadingRecs ? 'Analyzing Sightlines...' : 'Recommend Best Seats'}
            </button>

            {recs && (
              <div className="mt-3 space-y-2">
                {[recs.best_overall, recs.best_centre, recs.best_budget, recs.best_group]
                  .filter(Boolean)
                  .slice(0, 3)
                  .map((opt, idx) => (
                    <div
                      key={`${opt!.label}-${idx}`}
                      className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-emerald-700">{opt!.label}</span>
                        <span className="text-[11px] font-medium text-[#626775]">Score {opt!.avg_score}/100</span>
                      </div>
                      <p className="mt-1 font-bold text-[#171A24]">
                        {opt!.seat_codes.join(', ')} · ₹{opt!.total_price.toFixed(0)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#626775]">{opt!.explanation}</p>
                      <button
                        onClick={() => {
                          setHighlightedRecIds(opt!.seat_ids);
                          applySeatSelection(opt!.seat_ids).catch((e) => setActionError(e.message));
                        }}
                        className="mt-2 h-7 w-full rounded-md border border-emerald-600/40 bg-emerald-50 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-600 hover:text-white"
                      >
                        Select These Seats
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Selected Seats & Live Booking Summary */}
          <div className="flex flex-1 flex-col justify-between rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-sm">
            <div>
              <div className="flex items-center justify-between border-b border-[#E6E6E6] pb-3">
                <h2 className="text-sm font-bold text-[#171A24]">
                  Booking Summary ({selectedSeats.length})
                </h2>
                {selectedSeats.length > 0 && (
                  <button
                    onClick={() => applySeatSelection([])}
                    className="flex items-center gap-1 text-[11px] font-medium text-[#626775] hover:text-[#E52D32]"
                  >
                    <Trash2 className="h-3 w-3" /> Clear
                  </button>
                )}
              </div>

              {actionError && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                  <XCircle className="h-4 w-4 shrink-0 text-[#E52D32]" />
                  <span>{actionError}</span>
                </div>
              )}

              {selectedSeats.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#626775]">
                  <Compass className="mx-auto mb-2 h-6 w-6 text-zinc-400" />
                  Click any available crimson seat in the 3D auditorium to lock and preview its view.
                </div>
              ) : (
                <>
                  {secondsLeft > 0 && (
                    <div className="mt-3 flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs">
                      <span className="flex items-center gap-1.5 text-amber-800">
                        <Clock className="h-3.5 w-3.5" />
                        Lock held: <strong className="font-mono">{mm}:{ss}</strong>
                      </span>
                      <button
                        onClick={handleRenewLock}
                        className="text-[11px] font-semibold text-amber-900 underline hover:text-[#171A24]"
                      >
                        Renew
                      </button>
                    </div>
                  )}

                  <div className="mt-3 max-h-44 space-y-1.5 overflow-y-auto pr-1">
                    {selectedSeats.map((s) => (
                      <div
                        key={s.seat_id}
                        className="flex items-center justify-between rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 py-1.5 text-xs"
                      >
                        <div>
                          <span className="font-bold text-[#171A24]">{s.seat_code}</span>
                          <span className="ml-1.5 text-[11px] text-[#626775]">
                            {s.category.replace('_', ' ')} · {s.horiz_angle_deg}°
                          </span>
                        </div>
                        <span className="font-semibold text-[#171A24]">₹{s.dynamic_price.toFixed(0)}</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 space-y-1.5 border-t border-[#E6E6E6] pt-3 text-xs text-[#626775]">
                    <div className="flex justify-between">
                      <span>Ticket Subtotal</span>
                      <span className="font-medium text-[#171A24]">₹{subtotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Convenience Fee (6%)</span>
                      <span className="font-medium text-[#171A24]">₹{convenienceFee.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>GST (18%)</span>
                      <span className="font-medium text-[#171A24]">₹{taxGst.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between border-t border-[#E6E6E6] pt-2 text-sm font-bold text-[#171A24]">
                      <span>Estimated Total</span>
                      <span>₹{grandTotal.toFixed(2)}</span>
                    </div>
                  </div>
                </>
              )}
            </div>

            <button
              disabled={selectedSeats.length === 0}
              onClick={() => setCheckoutOpen(true)}
              className="mt-4 h-10 w-full rounded-md bg-[#E52D32] text-sm font-semibold text-white transition hover:bg-[#C91F27] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Proceed to Checkout
            </button>
          </div>
        </div>
      </div>

      {/* Light Checkout & Payment Modal */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E6E6E6] bg-white p-6 shadow-xl">
            {!pendingBooking ? (
              <form onSubmit={handleStartCheckout} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-[#171A24]">Confirm Guest Details</h2>
                  <span className="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 font-mono text-xs font-semibold text-amber-800">
                    Lock {mm}:{ss}
                  </span>
                </div>
                <div className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] p-3 text-xs text-[#171A24]">
                  <strong>{data.show.movie_title}</strong> · Seats:{' '}
                  {selectedSeats.map((s) => s.seat_code).join(', ')} · Total ₹{grandTotal.toFixed(2)}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#626775]">Full Name</label>
                  <input
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="h-10 w-full rounded-md border border-[#E6E6E6] bg-white px-3 text-sm text-[#171A24] focus:border-[#E52D32] focus:outline-none"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#626775]">Email</label>
                    <input
                      required
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      className="h-10 w-full rounded-md border border-[#E6E6E6] bg-white px-3 text-sm text-[#171A24] focus:border-[#E52D32] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#626775]">Phone</label>
                    <input
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      className="h-10 w-full rounded-md border border-[#E6E6E6] bg-white px-3 text-sm text-[#171A24] focus:border-[#E52D32] focus:outline-none"
                      placeholder="+91 98400 10004"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#626775]">Promo Code (optional: KINO10 or VELVET50)</label>
                  <input
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value)}
                    className="h-10 w-full rounded-md border border-[#E6E6E6] bg-white px-3 text-sm uppercase text-[#171A24] focus:border-[#E52D32] focus:outline-none"
                    placeholder="KINO10"
                  />
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCheckoutOpen(false)}
                    className="h-10 flex-1 rounded-md border border-[#E6E6E6] bg-white text-sm font-medium text-[#171A24] hover:border-[#171A24]"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={checkoutBusy}
                    className="h-10 flex-1 rounded-md bg-[#E52D32] text-sm font-semibold text-white hover:bg-[#C91F27]"
                  >
                    {checkoutBusy ? 'Creating Order...' : 'Review & Pay'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold text-[#171A24]">Payment Authorization</h2>
                  <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                    {paymentModeLabel === 'RAZORPAY_TEST' ? 'Razorpay Test Mode' : 'Demo Gateway'}
                  </span>
                </div>

                <div className="space-y-1.5 rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] p-4 text-xs">
                  <div className="flex justify-between text-[#626775]">
                    <span>Reference</span>
                    <span className="font-mono font-semibold text-[#171A24]">{pendingBooking.booking_reference}</span>
                  </div>
                  <div className="flex justify-between text-[#626775]">
                    <span>Subtotal ({pendingBooking.seat_count} seats)</span>
                    <span className="font-medium text-[#171A24]">₹{pendingBooking.subtotal.toFixed(2)}</span>
                  </div>
                  {pendingBooking.discount_amount > 0 && (
                    <div className="flex justify-between font-medium text-emerald-700">
                      <span>Promo Discount ({pendingBooking.promo_code})</span>
                      <span>-₹{pendingBooking.discount_amount.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#626775]">
                    <span>Convenience Fee + GST</span>
                    <span className="font-medium text-[#171A24]">
                      ₹{(pendingBooking.convenience_fee + pendingBooking.tax_amount).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-[#E6E6E6] pt-2 text-sm font-bold text-[#171A24]">
                    <span>Payable Amount</span>
                    <span>₹{pendingBooking.total_amount.toFixed(2)}</span>
                  </div>
                </div>

                <p className="text-[11px] text-[#626775]">
                  {paymentModeLabel === 'RAZORPAY_TEST'
                    ? 'Razorpay Test order verified on server. Card details are never stored locally.'
                    : 'Demo payment gateway active — instant test checkout with zero card storage.'}
                </p>

                <button
                  disabled={checkoutBusy}
                  onClick={handleCompletePayment}
                  className="h-10 w-full rounded-md bg-[#E52D32] text-sm font-semibold text-white transition hover:bg-[#C91F27] disabled:opacity-50"
                >
                  {checkoutBusy ? 'Confirming...' : `Authorize & Issue Ticket (₹${pendingBooking.total_amount.toFixed(2)})`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Authentic Real-World Cinema Admission Ticket Confirmation Modal */}
      {confirmedBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="relative w-full max-w-2xl overflow-hidden rounded-lg border border-[#D4D4D8] border-t-4 border-t-[#E52D32] bg-white shadow-xl">
            {/* Top Ticket Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E6E6] px-6 py-3.5">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                <span className="text-xs font-bold tracking-wider uppercase text-[#171A24]">
                  {confirmedBooking.theatre_name || 'RR Cinemas'} · Confirmed E-Ticket
                </span>
              </div>
              <span className="font-mono text-xs font-semibold text-[#626775]">
                Booking ID: <strong className="text-[#171A24]">{confirmedBooking.booking_reference}</strong>
              </span>
            </div>

            <div className="grid gap-0 sm:grid-cols-12">
              {/* Left Main Ticket Body */}
              <div className="space-y-4 p-6 sm:col-span-8">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold tracking-tight text-[#171A24]">
                      {confirmedBooking.movie_title}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#626775]">
                      {confirmedBooking.screen_format} · {confirmedBooking.auditorium_name}
                    </p>
                  </div>
                </div>

                {/* Structured Ticket Metadata Table */}
                <div className="grid grid-cols-2 gap-x-6 gap-y-3 border-y border-[#E6E6E6] py-3.5 text-xs">
                  <div>
                    <p className="text-[11px] font-medium text-[#626775]">Show Date & Time</p>
                    <p className="mt-0.5 font-semibold text-[#171A24]">
                      {confirmedBooking.show_start_time
                        ? new Date(confirmedBooking.show_start_time).toLocaleString([], {
                            weekday: 'short',
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Scheduled'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-[#626775]">Ticket Holder</p>
                    <p className="mt-0.5 font-semibold text-[#171A24]">{confirmedBooking.customer_name}</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-[11px] font-medium text-[#626775]">
                      Seats ({confirmedBooking.seat_count})
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-[#171A24]">
                      {confirmedBooking.seats
                        .map((s) => `${s.seat_code} (${s.category.replace('_', ' ')})`)
                        .join(', ')}
                    </p>
                  </div>
                </div>

                {confirmedBooking.nearest_entry_gate && (
                  <div className="rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-3.5 py-2.5 text-xs">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#E52D32]">
                      Nearest Entry Gate & Access Route
                    </p>
                    <p className="mt-0.5 font-semibold text-[#171A24]">
                      {confirmedBooking.nearest_entry_gate.gate_name}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#626775]">
                      {confirmedBooking.nearest_entry_gate.aisle_guidance} ({confirmedBooking.nearest_entry_gate.access_note})
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <div>
                    <span className="text-[#626775]">Total Paid: </span>
                    <strong className="text-sm font-bold text-[#171A24]">
                      ₹{confirmedBooking.total_amount.toFixed(2)}
                    </strong>
                  </div>
                  <div className="flex gap-2">
                    <a
                      href={`/api/bookings/${confirmedBooking.id}/ticket.pdf`}
                      className="rounded-md bg-[#E52D32] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#C91F27]"
                    >
                      Download PDF Pass
                    </a>
                    <a
                      href={`/api/bookings/${confirmedBooking.id}/ticket.png`}
                      download={`${confirmedBooking.booking_reference}.png`}
                      className="rounded-md border border-[#E6E6E6] bg-white px-3 py-1.5 text-xs font-medium text-[#171A24] hover:border-[#171A24]"
                    >
                      Save QR
                    </a>
                  </div>
                </div>
              </div>

              {/* Right Perforated Tear-Off QR Stub */}
              <div className="relative flex flex-col items-center justify-center border-t border-dashed border-[#D4D4D8] bg-[#F7F7F5] p-5 text-[#171A24] sm:col-span-4 sm:border-l sm:border-t-0">
                <div className="hidden sm:block absolute -left-2 -top-2 h-4 w-4 rounded-full border border-[#D4D4D8] bg-black/50" />
                <div className="hidden sm:block absolute -left-2 -bottom-2 h-4 w-4 rounded-full border border-[#D4D4D8] bg-black/50" />
                <p className="text-[10px] font-bold tracking-widest uppercase text-[#626775]">Admit At Gate</p>
                {confirmedBooking.ticket?.qr_data_url && (
                  <img
                    src={confirmedBooking.ticket.qr_data_url}
                    alt="QR Entry Pass"
                    className="my-2.5 h-32 w-32 rounded border border-[#E6E6E6] bg-white p-1.5"
                  />
                )}
                <p className="font-mono text-[11px] font-bold text-[#171A24]">
                  {confirmedBooking.ticket?.ticket_token}
                </p>
                <p className="mt-1 text-[10px] font-medium text-emerald-700">Single-Entry Pass Valid</p>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#E6E6E6] bg-[#F7F7F5] px-6 py-3">
              <button
                onClick={() => {
                  setConfirmedBooking(null);
                  navigate('/my-tickets');
                }}
                className="rounded-md border border-[#E6E6E6] bg-white px-4 py-1.5 text-xs font-semibold text-[#171A24] hover:border-[#171A24]"
              >
                View My Tickets
              </button>
              <button
                onClick={() => setConfirmedBooking(null)}
                className="rounded-md bg-[#E52D32] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#C91F27]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
