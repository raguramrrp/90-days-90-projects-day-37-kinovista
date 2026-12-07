import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, MapPin, Search, Ticket, XCircle } from 'lucide-react';
import { apiFetch } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';
import type { BookingRecord } from '../../types';
import { CustomerNavbar } from '../../components/ui/CustomerNavbar';

export function MyTicketsPage() {
  const { user } = useAppStore();
  const [lookupRef, setLookupRef] = useState('');
  const [guestBooking, setGuestBooking] = useState<BookingRecord | null>(null);
  const [lookupError, setLookupError] = useState('');

  const { data: myBookings = [], refetch, isLoading } = useQuery({
    queryKey: ['my-bookings', user?.id],
    queryFn: () => apiFetch<BookingRecord[]>('/api/bookings/my'),
    enabled: !!user,
  });

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError('');
    try {
      const b = await apiFetch<BookingRecord>(`/api/bookings/lookup/${encodeURIComponent(lookupRef.trim())}`);
      setGuestBooking(b);
    } catch (err: any) {
      setGuestBooking(null);
      setLookupError(err.message || 'Booking not found');
    }
  };

  const handleCancel = async (bookingId: number) => {
    await apiFetch(`/api/bookings/${bookingId}/cancel`, { method: 'POST' });
    if (guestBooking?.id === bookingId) {
      const refreshed = await apiFetch<BookingRecord>(`/api/bookings/lookup/${guestBooking.booking_reference}`);
      setGuestBooking(refreshed);
    }
    refetch();
  };

  const renderCard = (b: BookingRecord) => (
    <div
      key={b.id}
      className="animate-ticket-reveal relative overflow-hidden rounded-xl border border-[#E6E6E6] bg-white shadow-sm"
    >
      <div className="grid sm:grid-cols-12">
        <div className="space-y-3 p-5 sm:col-span-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold text-[#E52D32]">{b.booking_reference}</span>
            <span
              className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                b.status === 'CONFIRMED'
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                  : b.status === 'CANCELLED'
                  ? 'border border-[#E6E6E6] bg-[#F7F7F5] text-[#626775]'
                  : 'border border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {b.status}
            </span>
            {b.ticket && (
              <span className="rounded border border-[#E6E6E6] bg-[#F7F7F5] px-2 py-0.5 text-[11px] font-medium text-[#171A24]">
                Gate Pass: {b.ticket.status}
              </span>
            )}
          </div>

          <div>
            <h3 className="text-xl font-bold text-[#171A24]">{b.movie_title}</h3>
            <p className="text-xs text-[#626775]">
              {b.theatre_name || 'RR Cinemas'} · {b.auditorium_name}
            </p>
            <p className="mt-0.5 text-xs font-semibold text-[#171A24]">
              Showtime: {b.show_start_time ? new Date(b.show_start_time).toLocaleString() : 'Scheduled'}
            </p>
          </div>

          {b.nearest_entry_gate && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-xs">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E52D32]" />
              <div>
                <p className="font-bold text-[#171A24]">{b.nearest_entry_gate.gate_name}</p>
                <p className="text-[11px] text-[#626775]">{b.nearest_entry_gate.aisle_guidance}</p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {b.seats.map((s) => (
              <span key={s.seat_id} className="rounded bg-[#E52D32] px-2.5 py-0.5 text-[11px] font-bold text-white">
                {s.seat_code} · {s.category.replace('_', ' ')}
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E6E6] pt-3 text-xs">
            <span className="font-bold text-emerald-700">Total Paid: ₹{b.total_amount.toFixed(2)}</span>
            <div className="flex flex-wrap gap-2">
              {b.ticket && b.status === 'CONFIRMED' && (
                <a
                  href={`/api/bookings/${b.id}/ticket.pdf`}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#E52D32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#C91F27]"
                >
                  <Download className="h-3.5 w-3.5" /> PDF Pass
                </a>
              )}
              {b.status === 'CONFIRMED' && b.ticket?.status === 'VALID' && (
                <button
                  onClick={() => handleCancel(b.id)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#E6E6E6] bg-white px-3 py-1.5 text-xs font-medium text-[#626775] hover:border-[#E52D32] hover:text-[#E52D32]"
                >
                  <XCircle className="h-3.5 w-3.5" /> Cancel Booking
                </button>
              )}
            </div>
          </div>
        </div>

        {b.ticket?.qr_data_url && (
          <div className="flex flex-col items-center justify-center border-t border-dashed border-[#E6E6E6] bg-[#F7F7F5] p-4 text-[#171A24] sm:col-span-4 sm:border-l sm:border-t-0">
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#E52D32]">
              {b.nearest_entry_gate?.gate_name.split('—')[0].trim() || 'Entry Gate'}
            </span>
            <img src={b.ticket.qr_data_url} alt={b.ticket.ticket_token} className="my-2 h-28 w-28 rounded border border-[#E6E6E6] bg-white p-1" />
            <span className="font-mono text-[10px] font-bold text-[#171A24]">{b.ticket.ticket_token}</span>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-[#171A24]">
      <CustomerNavbar />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Ticket className="h-5 w-5 text-[#E52D32]" />
            <h1 className="text-2xl font-bold text-[#171A24]">My Tickets & QR Passes</h1>
          </div>

          <form onSubmit={handleLookup} className="flex gap-2">
            <input
              value={lookupRef}
              onChange={(e) => setLookupRef(e.target.value)}
              placeholder="Lookup ref e.g. KV-A1B2C3-D4E5"
              className="h-9 rounded-md border border-[#E6E6E6] bg-white px-3 text-xs text-[#171A24] focus:border-[#E52D32] focus:outline-none"
            />
            <button
              type="submit"
              className="flex h-9 items-center gap-1 rounded-md bg-[#E52D32] px-3.5 text-xs font-semibold text-white hover:bg-[#C91F27]"
            >
              <Search className="h-3.5 w-3.5" /> Find
            </button>
          </form>
        </div>

        {lookupError && <p className="text-xs font-medium text-[#E52D32]">{lookupError}</p>}
        {guestBooking && (
          <div className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#626775]">Lookup Result</h2>
            {renderCard(guestBooking)}
          </div>
        )}

        {!user ? (
          <div className="rounded-xl border border-[#E6E6E6] bg-white p-8 text-center text-sm text-[#626775] shadow-sm">
            Sign in to view your full ticket history, or enter a booking reference above to retrieve a guest pass.
          </div>
        ) : isLoading ? (
          <p className="text-sm text-[#626775]">Loading your bookings...</p>
        ) : myBookings.length === 0 ? (
          <div className="rounded-xl border border-[#E6E6E6] bg-white p-8 text-center text-sm text-[#626775] shadow-sm">
            No bookings found for your account yet. Select a showtime from the home catalog to book seats in 3D.
          </div>
        ) : (
          <div className="space-y-4">{myBookings.map(renderCard)}</div>
        )}
      </main>
    </div>
  );
}
