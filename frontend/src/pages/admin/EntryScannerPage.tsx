import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import jsQR from 'jsqr';
import { Camera, CheckCircle2, QrCode, ShieldAlert, XCircle } from 'lucide-react';
import { apiFetch } from '../../api/client';
import type { ShowSummary } from '../../types';

export function EntryScannerPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [selectedShowId, setSelectedShowId] = useState<string>('');
  const [gateName, setGateName] = useState('Screen 1 Lift Lobby Gate');
  const [scanResult, setScanResult] = useState<any>(null);

  const { data: shows = [] } = useQuery({
    queryKey: ['shows'],
    queryFn: () => apiFetch<ShowSummary[]>('/api/shows'),
  });

  const { data: logs, refetch: refetchLogs } = useQuery({
    queryKey: ['entry-logs'],
    queryFn: () => apiFetch<{ validations: any[]; checkins: any[] }>('/api/bookings/entry/logs'),
  });

  useEffect(() => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((devs) => {
        const videoDevs = devs.filter((d) => d.kind === 'videoinput');
        setCameras(videoDevs);
        if (videoDevs[0] && !selectedDeviceId) {
          setSelectedDeviceId(videoDevs[0].deviceId);
        }
      })
      .catch(() => {});
  }, [selectedDeviceId]);

  const verifyCode = async (code: string) => {
    if (!code.trim()) return;
    try {
      const res = await apiFetch<any>('/api/bookings/entry/verify', {
        method: 'POST',
        body: JSON.stringify({
          code: code.trim(),
          show_id: selectedShowId ? Number(selectedShowId) : null,
          gate_name: gateName,
          commit_checkin: true,
        }),
      });
      setScanResult(res);
      refetchLogs();
    } catch (err: any) {
      setScanResult({ result: 'ERROR', valid: false, message: err.message });
    }
  };

  useEffect(() => {
    if (!scanning) return;
    let stream: MediaStream | null = null;
    let animId = 0;
    let active = true;

    const start = async () => {
      setCameraError('');
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: selectedDeviceId ? { deviceId: { exact: selectedDeviceId } } : { facingMode: 'environment' },
        });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const tick = () => {
          if (!active) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height);
              if (decoded?.data) {
                setScanning(false);
                verifyCode(decoded.data);
                return;
              }
            }
          }
          animId = requestAnimationFrame(tick);
        };
        animId = requestAnimationFrame(tick);
      } catch (err: any) {
        setCameraError(err.message || 'Camera access unavailable. Use manual verification below.');
        setScanning(false);
      }
    };
    start();

    return () => {
      active = false;
      cancelAnimationFrame(animId);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [scanning, selectedDeviceId]);

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E6E6E6] pb-4">
        <h1 className="flex items-center gap-2 text-xl font-bold text-[#171A24]">
          <QrCode className="h-5 w-5 text-[#E52D32]" />
          Gate Entry QR Verification Scanner
        </h1>
        <p className="mt-0.5 text-xs text-[#626775]">
          Cryptographically validates signed ticket payloads, prevents duplicate check-in, and records operator audit trails.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6 rounded-xl border border-[#E6E6E6] bg-white p-5 space-y-4 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <div>
              <label className="block font-medium text-[#626775] mb-1">Camera Source</label>
              <select
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                className="w-full rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 py-2 text-[#171A24] focus:border-[#E52D32] focus:outline-none"
              >
                {cameras.length === 0 && <option value="">Default Camera</option>}
                {cameras.map((c, idx) => (
                  <option key={c.deviceId || idx} value={c.deviceId}>
                    {c.label || `Camera ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#626775] mb-1">Verify For Show (optional)</label>
              <select
                value={selectedShowId}
                onChange={(e) => setSelectedShowId(e.target.value)}
                className="w-full rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 py-2 text-[#171A24] focus:border-[#E52D32] focus:outline-none"
              >
                <option value="">Any Active Show</option>
                {shows.map((s) => (
                  <option key={s.id} value={s.id}>
                    #{s.id} {s.movie_title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] flex items-center justify-center">
            <video ref={videoRef} className={`h-full w-full object-cover ${scanning ? 'block' : 'hidden'}`} muted playsInline />
            <canvas ref={canvasRef} className="hidden" />
            {!scanning && (
              <div className="text-center p-4">
                <Camera className="mx-auto mb-2 h-8 w-8 text-[#626775]" />
                <p className="text-xs text-[#626775]">Start camera to scan guest QR passes or use manual entry below.</p>
              </div>
            )}
          </div>

          {cameraError && <p className="text-xs font-medium text-amber-700">{cameraError}</p>}

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              onClick={() => setScanning((s) => !s)}
              className={`flex-1 rounded-lg py-2 px-3 text-xs font-semibold transition ${
                scanning
                  ? 'border border-[#E6E6E6] bg-[#F7F7F5] text-[#171A24] hover:bg-gray-200'
                  : 'bg-[#E52D32] text-white hover:bg-[#C91F27]'
              }`}
            >
              {scanning ? 'Stop Camera' : 'Start Camera Scanner'}
            </button>
            <input
              value={gateName}
              onChange={(e) => setGateName(e.target.value)}
              className="flex-1 rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] px-3 py-2 text-xs text-[#171A24] focus:border-[#E52D32] focus:outline-none"
              placeholder="Gate identifier"
            />
          </div>

          {/* Manual Fallback */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              verifyCode(manualCode);
            }}
            className="border-t border-[#E6E6E6] pt-4 space-y-2"
          >
            <label className="block text-xs font-medium text-[#626775]">Manual QR Payload / Ticket Token / Booking Reference</label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="KV1|KV-...|sig  or  KV-XXXXXX-XXXX"
                className="flex-1 rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] px-3 py-2 text-xs font-mono text-[#171A24] focus:border-[#E52D32] focus:outline-none"
              />
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition">
                Verify & Check-In
              </button>
            </div>
          </form>
        </div>

        {/* Validation Result & Recent Gate Logs */}
        <div className="lg:col-span-6 space-y-4">
          {scanResult && (
            <div
              className={`rounded-xl border p-5 shadow-sm ${
                scanResult.valid
                  ? 'border-emerald-200 bg-emerald-50'
                  : scanResult.result === 'ALREADY_USED'
                  ? 'border-amber-200 bg-amber-50'
                  : 'border-red-200 bg-red-50'
              }`}
            >
              <div className="flex items-center gap-2">
                {scanResult.valid ? (
                  <CheckCircle2 className="h-6 w-6 text-emerald-700" />
                ) : scanResult.result === 'ALREADY_USED' ? (
                  <ShieldAlert className="h-6 w-6 text-amber-700" />
                ) : (
                  <XCircle className="h-6 w-6 text-[#C91F27]" />
                )}
                <h2 className="text-lg font-bold text-[#171A24]">{scanResult.result}</h2>
              </div>
              <p className="mt-1 text-xs text-[#171A24]">{scanResult.message}</p>
              {scanResult.booking_reference && (
                <div className="mt-3 space-y-1 text-xs text-[#626775]">
                  <p>Ref: <strong className="font-mono text-[#171A24]">{scanResult.booking_reference}</strong> · Token: <span className="font-mono text-[#171A24]">{scanResult.ticket_token}</span></p>
                  {scanResult.movie_title && <p>Feature: {scanResult.movie_title} ({scanResult.auditorium_name})</p>}
                  {scanResult.seats && <p>Seats: <strong className="text-[#171A24]">{scanResult.seats.join(', ')}</strong> · Guest: {scanResult.customer_name}</p>}
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-[#E6E6E6] bg-white p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-[#171A24] mb-3">Recent Gate Verification Audit Log</h3>
            {!logs?.validations?.length ? (
              <p className="text-xs text-[#626775]">No scans recorded yet.</p>
            ) : (
              <div className="max-h-72 overflow-y-auto space-y-1.5 text-xs">
                {logs.validations.map((v) => (
                  <div key={v.id} className="flex items-center justify-between rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] px-3 py-2">
                    <div>
                      <span
                        className={`mr-2 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          v.result === 'VALID'
                            ? 'bg-emerald-100 text-emerald-800'
                            : v.result === 'ALREADY_USED'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-[#C91F27]'
                        }`}
                      >
                        {v.result}
                      </span>
                      <span className="font-mono text-[#171A24]">{v.submitted_token.slice(0, 26)}</span>
                    </div>
                    <span className="text-[11px] text-[#626775]">{new Date(v.validated_at).toLocaleTimeString()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
