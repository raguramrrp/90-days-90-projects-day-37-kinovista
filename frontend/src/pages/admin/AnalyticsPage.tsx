import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { BarChart3, Download, FileSpreadsheet } from 'lucide-react';
import { apiFetch, getToken } from '../../api/client';
import type { Movie, ShowSummary } from '../../types';

export function AnalyticsPage() {
  const [movieId, setMovieId] = useState('');
  const [showId, setShowId] = useState('');
  const [category, setCategory] = useState('');

  const params = new URLSearchParams();
  if (movieId) params.set('movie_id', movieId);
  if (showId) params.set('show_id', showId);
  if (category) params.set('category', category);

  const { data: movies = [] } = useQuery({
    queryKey: ['movies'],
    queryFn: () => apiFetch<Movie[]>('/api/movies'),
  });
  const { data: shows = [] } = useQuery({
    queryKey: ['shows'],
    queryFn: () => apiFetch<ShowSummary[]>('/api/shows'),
  });

  const { data, isLoading } = useQuery({
    queryKey: ['analytics-summary', movieId, showId, category],
    queryFn: () => apiFetch<any>(`/api/analytics/summary?${params.toString()}`),
  });

  const downloadExport = async (type: 'csv' | 'pdf') => {
    const token = getToken();
    const res = await fetch(`/api/analytics/export/${type}?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kinovista-analytics.${type}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const sum = data?.summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E6E6E6] pb-4">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-[#171A24]">
            <BarChart3 className="h-5 w-5 text-[#E52D32]" />
            Event & Revenue Analytics
          </h1>
          <p className="mt-0.5 text-xs text-[#626775]">
            100% database-driven reporting. Simulation sessions are strictly excluded.
          </p>
        </div>

        <div className="flex gap-2 text-xs">
          <button
            onClick={() => downloadExport('csv')}
            className="flex items-center gap-1.5 rounded-lg border border-[#E6E6E6] bg-white px-3 py-2 font-medium text-[#171A24] hover:bg-[#F7F7F5] shadow-xs transition"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#626775]" /> Export CSV
          </button>
          <button
            onClick={() => downloadExport('pdf')}
            className="flex items-center gap-1.5 rounded-lg bg-[#E52D32] px-3 py-2 font-semibold text-white hover:bg-[#C91F27] shadow-xs transition"
          >
            <Download className="h-3.5 w-3.5" /> Export PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-xl border border-[#E6E6E6] bg-white p-4 sm:grid-cols-3 text-xs shadow-sm">
        <div>
          <label className="block font-medium text-[#626775] mb-1">Filter by Movie</label>
          <select
            value={movieId}
            onChange={(e) => setMovieId(e.target.value)}
            className="w-full rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 py-2 text-[#171A24] focus:border-[#E52D32] focus:outline-none"
          >
            <option value="">All Movies</option>
            {movies.map((m) => (
              <option key={m.id} value={m.id}>{m.title}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-medium text-[#626775] mb-1">Filter by Show</label>
          <select
            value={showId}
            onChange={(e) => setShowId(e.target.value)}
            className="w-full rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 py-2 text-[#171A24] focus:border-[#E52D32] focus:outline-none"
          >
            <option value="">All Shows</option>
            {shows.map((s) => (
              <option key={s.id} value={s.id}>#{s.id} {s.movie_title} ({new Date(s.start_time).toLocaleDateString()})</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-medium text-[#626775] mb-1">Seat Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 py-2 text-[#171A24] focus:border-[#E52D32] focus:outline-none"
          >
            <option value="">All Categories</option>
            <option value="EXECUTIVE">Executive</option>
            <option value="PREMIUM">Prime Velvet</option>
            <option value="ROYAL_RECLINER">Royal Balcony</option>
            <option value="ACCESSIBLE">Accessible</option>
          </select>
        </div>
      </div>

      {isLoading || !data ? (
        <p className="text-sm text-[#626775]">Querying database analytics...</p>
      ) : !data.has_data ? (
        <div className="rounded-xl border border-[#E6E6E6] bg-white p-10 text-center shadow-sm">
          <p className="text-base font-semibold text-[#171A24]">No Real Bookings Recorded Yet</p>
          <p className="mt-1 text-xs text-[#626775]">
            Analytics reflects only verified production transactions. Complete a customer booking to populate revenue,
            cancellation, and section performance charts.
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 text-xs">
            <div className="rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-xs">
              <p className="text-[#626775]">Tickets Sold</p>
              <p className="mt-1 text-2xl font-bold text-[#171A24]">{sum.total_tickets_sold}</p>
            </div>
            <div className="rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-xs">
              <p className="text-[#626775]">Revenue</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">₹{sum.total_revenue.toFixed(2)}</p>
            </div>
            <div className="rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-xs">
              <p className="text-[#626775]">Avg Ticket Price</p>
              <p className="mt-1 text-2xl font-bold text-[#171A24]">₹{sum.average_ticket_price.toFixed(0)}</p>
            </div>
            <div className="rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-xs">
              <p className="text-[#626775]">Cancellation Rate</p>
              <p className="mt-1 text-2xl font-bold text-amber-700">{sum.cancellation_rate_pct}%</p>
            </div>
            <div className="rounded-xl border border-[#E6E6E6] bg-white p-4 shadow-xs">
              <p className="text-[#626775]">Payments OK / Fail</p>
              <p className="mt-1 text-2xl font-bold text-[#171A24]">
                {sum.payment_success_count} / {sum.payment_failure_count}
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-[#E6E6E6] bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-[#171A24] mb-4">Revenue by Seat Category</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.section_performance}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E6E6E6" />
                    <XAxis dataKey="category" stroke="#626775" fontSize={11} />
                    <YAxis stroke="#626775" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E6E6E6',
                        borderRadius: '8px',
                        color: '#171A24',
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="revenue" fill="#E52D32" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-[#E6E6E6] bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-[#171A24] mb-4">Group Size Distribution</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.group_booking_distribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E6E6E6" />
                    <XAxis dataKey="group_size" stroke="#626775" fontSize={11} />
                    <YAxis stroke="#626775" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        borderColor: '#E6E6E6',
                        borderRadius: '8px',
                        color: '#171A24',
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="bookings" fill="#15803d" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Show Performance Table */}
      {data?.shows?.length > 0 && (
        <div className="rounded-xl border border-[#E6E6E6] bg-white p-5 overflow-x-auto shadow-sm">
          <h2 className="text-sm font-semibold text-[#171A24] mb-3">Show-Level Occupancy & Revenue</h2>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E6E6E6] text-[#626775]">
              <tr>
                <th className="py-2">Show</th>
                <th className="py-2">Movie</th>
                <th className="py-2">Start Time</th>
                <th className="py-2">Booked / Total</th>
                <th className="py-2">Occupancy</th>
                <th className="py-2 text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6]">
              {data.shows.map((s: any) => (
                <tr key={s.show_id} className="hover:bg-[#F7F7F5]/60">
                  <td className="py-2.5 font-mono text-[#626775]">#{s.show_id}</td>
                  <td className="py-2.5 font-medium text-[#171A24]">{s.movie_title}</td>
                  <td className="py-2.5 text-[#626775]">{new Date(s.start_time).toLocaleString()}</td>
                  <td className="py-2.5 text-[#171A24]">{s.booked_seats} / {s.total_seats}</td>
                  <td className="py-2.5 text-[#171A24]">{s.occupancy_pct}%</td>
                  <td className="py-2.5 text-right font-semibold text-emerald-700">₹{s.revenue.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
