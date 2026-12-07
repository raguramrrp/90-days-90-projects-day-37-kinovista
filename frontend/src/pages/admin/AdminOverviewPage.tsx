import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import type { ShowSeatsPayload, ShowSummary } from '../../types';
import { SeatMap2D } from '../../components/three/SeatMap2D';

export function AdminOverviewPage() {
  const [selectedShowId, setSelectedShowId] = useState<number | null>(null);

  const { data: analytics } = useQuery({
    queryKey: ['admin-overview-analytics'],
    queryFn: () => apiFetch<any>('/api/analytics/summary'),
  });

  const { data: shows = [] } = useQuery({
    queryKey: ['shows'],
    queryFn: () => apiFetch<ShowSummary[]>('/api/shows'),
  });

  const activeShowId = selectedShowId || shows[0]?.id || null;

  const { data: showSeats, refetch } = useQuery({
    queryKey: ['admin-show-seats', activeShowId],
    queryFn: () => apiFetch<ShowSeatsPayload>(`/api/shows/${activeShowId}/seats`),
    enabled: !!activeShowId,
  });

  const toggleBlock = async (seatId: number, currentlyBlocked: boolean) => {
    if (!activeShowId) return;
    await apiFetch(`/api/shows/${activeShowId}/seats/${seatId}/block?block=${!currentlyBlocked}`, {
      method: 'POST',
    });
    refetch();
  };

  const sum = analytics?.summary || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E6E6E6] pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#171A24]">Theatre Operations Overview</h1>
          <p className="text-xs text-[#626775]">
            Live database occupancy, seat-level operational blocking, and real box-office telemetry.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            to="/admin/editor"
            className="rounded-md border border-[#E6E6E6] bg-white px-3.5 py-2 text-xs font-semibold text-[#171A24] hover:border-[#171A24]"
          >
            Open 3D Layout Editor
          </Link>
          <Link
            to="/admin/simulation"
            className="rounded-md bg-[#E52D32] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#C91F27]"
          >
            Launch Simulation Lab
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-[#626775]">Tickets Sold (Confirmed)</p>
          <p className="mt-1 text-2xl font-bold text-[#171A24]">{sum.total_tickets_sold ?? 0}</p>
        </div>
        <div className="rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-[#626775]">Box Office Revenue</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">₹{(sum.total_revenue ?? 0).toFixed(2)}</p>
        </div>
        <div className="rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-[#626775]">Overall Occupancy</p>
          <p className="mt-1 text-2xl font-bold text-[#171A24]">{sum.overall_occupancy_pct ?? 0}%</p>
        </div>
        <div className="rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-[#626775]">Active Scheduled Shows</p>
          <p className="mt-1 text-2xl font-bold text-[#171A24]">{shows.length}</p>
        </div>
      </div>

      <div className="space-y-4 rounded-xl border border-[#E6E6E6] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#171A24]">Live Show Occupancy & Operational Seat Blocking</h2>
            <p className="text-xs text-[#626775]">Click any available seat below to toggle ADMIN_BLOCKED status in real time.</p>
          </div>
          <select
            value={activeShowId || ''}
            onChange={(e) => setSelectedShowId(Number(e.target.value))}
            className="h-9 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-3 text-xs font-medium text-[#171A24]"
          >
            {shows.map((s) => (
              <option key={s.id} value={s.id}>
                #{s.id} {s.movie_title} · {new Date(s.start_time).toLocaleString()} ({s.available_seats}/{s.total_seats} free)
              </option>
            ))}
          </select>
        </div>

        {showSeats && (
          <>
            <div className="grid grid-cols-2 gap-3 text-center text-xs sm:grid-cols-4">
              <div className="rounded-md border border-[#E6E6E6] bg-[#F7F7F5] p-2">
                <span className="text-[#626775]">Available:</span>{' '}
                <strong className="text-[#171A24]">{showSeats.counts.AVAILABLE || 0}</strong>
              </div>
              <div className="rounded-md border border-amber-200 bg-amber-50 p-2">
                <span className="text-amber-800">Locked:</span>{' '}
                <strong className="text-amber-900">{showSeats.counts.LOCKED || 0}</strong>
              </div>
              <div className="rounded-md border border-emerald-200 bg-emerald-50 p-2">
                <span className="text-emerald-800">Booked:</span>{' '}
                <strong className="text-emerald-900">{showSeats.counts.BOOKED || 0}</strong>
              </div>
              <div className="rounded-md border border-purple-200 bg-purple-50 p-2">
                <span className="text-purple-800">Blocked:</span>{' '}
                <strong className="text-purple-900">{showSeats.counts.ADMIN_BLOCKED || 0}</strong>
              </div>
            </div>

            <div className="h-[420px]">
              <SeatMap2D
                seats={showSeats.seats}
                selectedSeatIds={[]}
                onSeatClick={(seat) => {
                  if (seat.status === 'BOOKED' || seat.status === 'LOCKED') return;
                  toggleBlock(seat.seat_id, seat.status === 'ADMIN_BLOCKED');
                }}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
