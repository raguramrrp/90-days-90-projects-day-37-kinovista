import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../api/client';
import type { BookingRecord, Movie, ShowSummary } from '../../types';

export function AdminMoviesPage() {
  const { data: movies = [], refetch } = useQuery({
    queryKey: ['movies'],
    queryFn: () => apiFetch<Movie[]>('/api/movies'),
  });
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('Tamil');
  const [genre, setGenre] = useState('Drama');
  const [duration, setDuration] = useState(140);
  const [status, setStatus] = useState('NOW_SHOWING');
  const [synopsis, setSynopsis] = useState('');

  const createMovie = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/movies', {
      method: 'POST',
      body: JSON.stringify({ title, language, genre, duration_minutes: duration, status, synopsis }),
    });
    setTitle('');
    setSynopsis('');
    refetch();
  };

  return (
    <div className="space-y-6">
      <h1 className="border-b border-[#E6E6E6] pb-4 text-xl font-bold text-[#171A24]">Movies Catalog Management</h1>
      <form onSubmit={createMovie} className="grid gap-3 rounded-xl border border-[#E6E6E6] bg-white p-4 text-xs shadow-sm sm:grid-cols-6">
        <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Movie Title" className="sm:col-span-2 h-9 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-3 text-[#171A24] focus:border-[#E52D32] focus:bg-white focus:outline-none" />
        <input value={language} onChange={(e) => setLanguage(e.target.value)} placeholder="Language" className="h-9 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-3 text-[#171A24]" />
        <input value={genre} onChange={(e) => setGenre(e.target.value)} placeholder="Genre" className="h-9 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-3 text-[#171A24]" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-3 text-[#171A24]">
          <option value="NOW_SHOWING">NOW_SHOWING</option>
          <option value="UPCOMING">UPCOMING</option>
        </select>
        <button type="submit" className="h-9 rounded-md bg-[#E52D32] font-semibold text-white hover:bg-[#C91F27]">Add Movie</button>
        <input value={synopsis} onChange={(e) => setSynopsis(e.target.value)} placeholder="Synopsis" className="sm:col-span-5 h-9 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-3 text-[#171A24]" />
        <input type="number" value={duration} onChange={(e) => setDuration(Number(e.target.value))} placeholder="Mins" className="h-9 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-3 text-[#171A24]" />
      </form>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {movies.map((m) => (
          <div key={m.id} className="overflow-hidden rounded-xl border border-[#E6E6E6] bg-white shadow-sm">
            <img src={m.poster_url} alt={m.title} className="h-44 w-full object-cover" />
            <div className="p-3 text-xs">
              <span className="text-[10px] font-bold uppercase text-[#E52D32]">{m.status.replace('_', ' ')}</span>
              <h3 className="mt-0.5 font-bold text-[#171A24]">{m.title}</h3>
              <p className="text-[#626775]">{m.language} · {m.duration_minutes}m</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminShowsPage() {
  const { data: shows = [], refetch } = useQuery({ queryKey: ['shows'], queryFn: () => apiFetch<ShowSummary[]>('/api/shows') });
  const { data: movies = [] } = useQuery({ queryKey: ['movies'], queryFn: () => apiFetch<Movie[]>('/api/movies') });
  const { data: auds = [] } = useQuery({ queryKey: ['auditoriums'], queryFn: () => apiFetch<any[]>('/api/auditoriums') });

  const [movieId, setMovieId] = useState<number>(1);
  const [audId, setAudId] = useState<number>(1);
  const [startTime, setStartTime] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const [multiplier, setMultiplier] = useState(1.0);

  const createShow = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/shows', {
      method: 'POST',
      body: JSON.stringify({
        movie_id: movieId || movies[0]?.id,
        auditorium_id: audId || auds[0]?.id,
        start_time: new Date(startTime).toISOString(),
        base_price_multiplier: multiplier,
      }),
    });
    refetch();
  };

  return (
    <div className="space-y-6">
      <h1 className="border-b border-[#E6E6E6] pb-4 text-xl font-bold text-[#171A24]">Shows & Layout Binding</h1>
      <form onSubmit={createShow} className="grid gap-3 rounded-xl border border-[#E6E6E6] bg-white p-4 text-xs shadow-sm sm:grid-cols-5">
        <select value={movieId} onChange={(e) => setMovieId(Number(e.target.value))} className="h-9 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 text-[#171A24]">
          {movies.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
        </select>
        <select value={audId} onChange={(e) => setAudId(Number(e.target.value))} className="h-9 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 text-[#171A24]">
          {auds.map((a) => <option key={a.id} value={a.id}>{a.name} (Pub v{a.published_layout_version_id})</option>)}
        </select>
        <input type="datetime-local" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="h-9 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 text-[#171A24]" />
        <input type="number" step="0.05" value={multiplier} onChange={(e) => setMultiplier(Number(e.target.value))} className="h-9 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 text-[#171A24]" />
        <button type="submit" className="h-9 rounded-md bg-[#E52D32] font-semibold text-white hover:bg-[#C91F27]">Schedule Show</button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E6E6E6] text-[#626775]">
            <tr>
              <th className="py-2.5">ID</th>
              <th className="py-2.5">Movie</th>
              <th className="py-2.5">Auditorium</th>
              <th className="py-2.5">Layout Ver</th>
              <th className="py-2.5">Start Time</th>
              <th className="py-2.5">Free / Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {shows.map((s) => (
              <tr key={s.id}>
                <td className="py-2.5 font-mono text-[#626775]">#{s.id}</td>
                <td className="py-2.5 font-bold text-[#171A24]">{s.movie_title}</td>
                <td className="py-2.5 text-[#171A24]">{s.auditorium_name}</td>
                <td className="py-2.5 text-[#626775]">Layout #{s.layout_version_id}</td>
                <td className="py-2.5 text-[#626775]">{new Date(s.start_time).toLocaleString()}</td>
                <td className="py-2.5 font-semibold text-emerald-700">{s.available_seats} / {s.total_seats}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminAuditoriumsPage() {
  const { data: auds = [] } = useQuery({ queryKey: ['auditoriums'], queryFn: () => apiFetch<any[]>('/api/auditoriums') });
  return (
    <div className="space-y-6">
      <h1 className="border-b border-[#E6E6E6] pb-4 text-xl font-bold text-[#171A24]">Auditoriums & Layout Versions</h1>
      {auds.map((a) => (
        <div key={a.id} className="space-y-3 rounded-xl border border-[#E6E6E6] bg-white p-5 text-xs shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#171A24]">{a.name}</h2>
              <p className="text-[#626775]">{a.theatre_name} · {a.city} · Code: {a.code}</p>
            </div>
            <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
              Lift Access: {a.has_lift_access ? 'Provided' : 'No'}
            </span>
          </div>
          <p className="text-[#626775]">{a.reconstruction_note}</p>
          <div className="space-y-1.5 pt-2">
            <p className="font-semibold text-[#171A24]">Saved Layout Versions:</p>
            {a.layout_versions.map((v: any) => (
              <div key={v.id} className="flex items-center justify-between rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-3 py-2">
                <span className="font-medium text-[#171A24]">v{v.version_number} · {v.name}</span>
                <div className="flex items-center gap-2">
                  {v.is_locked_by_shows && <span className="text-[11px] font-medium text-amber-700">Referenced by shows</span>}
                  <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${v.status === 'PUBLISHED' ? 'bg-emerald-100 text-emerald-800' : 'bg-zinc-200 text-[#626775]'}`}>
                    {v.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function AdminBookingsPage() {
  const { data: bookings = [], refetch } = useQuery({
    queryKey: ['admin-bookings'],
    queryFn: () => apiFetch<BookingRecord[]>('/api/bookings/all'),
  });

  const cancelBooking = async (id: number) => {
    await apiFetch(`/api/bookings/${id}/cancel?reason=Admin+cancellation`, { method: 'POST' });
    refetch();
  };

  return (
    <div className="space-y-6">
      <h1 className="border-b border-[#E6E6E6] pb-4 text-xl font-bold text-[#171A24]">All Bookings Ledger</h1>
      {bookings.length === 0 ? (
        <div className="rounded-xl border border-[#E6E6E6] bg-white p-8 text-center text-xs text-[#626775] shadow-sm">
          No customer bookings yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E6E6E6] text-[#626775]">
              <tr>
                <th className="py-2.5">Ref</th>
                <th className="py-2.5">Guest</th>
                <th className="py-2.5">Movie</th>
                <th className="py-2.5">Seats</th>
                <th className="py-2.5">Status</th>
                <th className="py-2.5">Total</th>
                <th className="py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6]">
              {bookings.map((b) => (
                <tr key={b.id}>
                  <td className="py-2.5 font-mono font-semibold text-[#171A24]">{b.booking_reference}</td>
                  <td className="py-2.5 text-[#171A24]">{b.customer_name}</td>
                  <td className="py-2.5 text-[#626775]">{b.movie_title}</td>
                  <td className="py-2.5 text-[#171A24]">{b.seats.map((s) => s.seat_code).join(', ')}</td>
                  <td className="py-2.5 font-medium">{b.status}</td>
                  <td className="py-2.5 font-bold text-[#171A24]">₹{b.total_amount.toFixed(2)}</td>
                  <td className="py-2.5 text-right">
                    {b.status === 'CONFIRMED' && (
                      <button onClick={() => cancelBooking(b.id)} className="font-semibold text-[#E52D32] hover:underline">
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AdminPricingPage() {
  const { data: rules = [], refetch: refetchRules } = useQuery({
    queryKey: ['pricing-rules'],
    queryFn: () => apiFetch<any[]>('/api/pricing/rules'),
  });
  const { data: shows = [], refetch: refetchShows } = useQuery({
    queryKey: ['shows'],
    queryFn: () => apiFetch<ShowSummary[]>('/api/shows'),
  });
  const { data: history = [] } = useQuery({
    queryKey: ['pricing-history'],
    queryFn: () => apiFetch<any[]>('/api/pricing/history'),
  });

  const toggleRule = async (id: number) => {
    await apiFetch(`/api/pricing/rules/${id}/toggle`, { method: 'PATCH' });
    refetchRules();
  };

  const toggleShowDemand = async (showId: number, current: boolean) => {
    await apiFetch(`/api/pricing/shows/${showId}/demand-toggle?enabled=${!current}`, { method: 'POST' });
    refetchShows();
  };

  return (
    <div className="space-y-6">
      <h1 className="border-b border-[#E6E6E6] pb-4 text-xl font-bold text-[#171A24]">Dynamic Pricing & Audit History</h1>
      <div className="grid gap-6 text-xs lg:grid-cols-2">
        <div className="space-y-2 rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-sm">
          <h2 className="mb-2 text-sm font-bold text-[#171A24]">Active Pricing Rules</h2>
          {rules.map((r) => (
            <div key={r.id} className="flex items-center justify-between rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] p-3">
              <div>
                <p className="font-semibold text-[#171A24]">{r.name}</p>
                <p className="text-[#626775]">{r.rule_type} · ×{r.multiplier} {r.flat_adjustment ? `+ ₹${r.flat_adjustment}` : ''}</p>
              </div>
              <button
                onClick={() => toggleRule(r.id)}
                className={`rounded-md px-2.5 py-1 font-semibold ${r.is_active ? 'border border-emerald-200 bg-emerald-50 text-emerald-700' : 'border border-[#E6E6E6] bg-white text-[#626775]'}`}
              >
                {r.is_active ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>

        <div className="space-y-2 rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-sm">
          <h2 className="mb-2 text-sm font-bold text-[#171A24]">Per-Show Demand Surge Control</h2>
          {shows.map((s) => (
            <div key={s.id} className="flex items-center justify-between rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] p-3">
              <div>
                <p className="font-semibold text-[#171A24]">#{s.id} {s.movie_title}</p>
                <p className="text-[#626775]">₹{s.min_price.toFixed(0)}–₹{s.max_price.toFixed(0)}</p>
              </div>
              <button
                onClick={() => toggleShowDemand(s.id, s.demand_pricing_enabled)}
                className={`rounded-md px-2.5 py-1 font-semibold ${s.demand_pricing_enabled ? 'border border-emerald-200 bg-emerald-50 text-emerald-700' : 'border border-[#E6E6E6] bg-white text-[#626775]'}`}
              >
                {s.demand_pricing_enabled ? 'Demand ON' : 'Demand OFF'}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-[#E6E6E6] bg-white p-4 text-xs shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-[#171A24]">Price Change Audit Log</h2>
        {history.length === 0 ? (
          <p className="text-[#626775]">No dynamic price transitions recorded yet.</p>
        ) : (
          <div className="max-h-60 space-y-1.5 overflow-y-auto">
            {history.map((h) => (
              <div key={h.id} className="flex justify-between rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-3 py-2">
                <span className="text-[#171A24]">Show #{h.show_id} · {h.seat_category}: ₹{h.old_price} → ₹{h.new_price} ({h.reason})</span>
                <span className="text-[#626775]">{new Date(h.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminSettingsPage() {
  const { data: users = [], refetch } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => apiFetch<any[]>('/api/auth/users'),
  });
  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: () => apiFetch<any>('/api/health'),
  });

  const changeRole = async (userId: number, roleName: string) => {
    await apiFetch(`/api/auth/users/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role_name: roleName, is_active: true }),
    });
    refetch();
  };

  return (
    <div className="space-y-6 text-xs">
      <h1 className="border-b border-[#E6E6E6] pb-4 text-xl font-bold text-[#171A24]">Platform Settings & RBAC Users</h1>
      {health && (
        <div className="grid gap-4 rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-sm sm:grid-cols-3">
          <div><span className="text-[#626775]">Payment Mode:</span> <strong className="text-[#171A24]">{health.payment_mode}</strong></div>
          <div><span className="text-[#626775]">Seat Lock TTL:</span> <strong className="text-[#171A24]">{health.seat_lock_ttl_seconds}s</strong></div>
          <div><span className="text-[#626775]">API Status:</span> <strong className="text-emerald-700">{health.status}</strong></div>
        </div>
      )}
      <div className="rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-[#171A24]">User Accounts & Roles</h2>
        <div className="space-y-2">
          {users.map((u) => (
            <div key={u.id} className="flex items-center justify-between rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-3 py-2">
              <div>
                <p className="font-semibold text-[#171A24]">{u.full_name} ({u.email})</p>
              </div>
              <select
                value={u.role}
                onChange={(e) => changeRole(u.id, e.target.value)}
                className="rounded-md border border-[#E6E6E6] bg-white px-2.5 py-1 text-[#171A24]"
              >
                <option value="CUSTOMER">CUSTOMER</option>
                <option value="BOOKING_OPERATOR">BOOKING_OPERATOR</option>
                <option value="ENTRY_OPERATOR">ENTRY_OPERATOR</option>
                <option value="ADMIN">ADMIN</option>
              </select>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
