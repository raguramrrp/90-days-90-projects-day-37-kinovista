import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, Clock, Film, MapPin } from 'lucide-react';
import { apiFetch } from '../../api/client';
import type { Movie, ShowSummary } from '../../types';
import { CustomerNavbar } from '../../components/ui/CustomerNavbar';

export function MovieDetailsPage() {
  const { movieId } = useParams<{ movieId: string }>();
  const numericId = Number(movieId);
  const [selectedDateKey, setSelectedDateKey] = useState<string>('ALL');

  const { data: movie, isLoading } = useQuery({
    queryKey: ['movie', numericId],
    queryFn: () => apiFetch<Movie>(`/api/movies/${numericId}`),
    enabled: !!numericId,
  });

  const { data: shows = [] } = useQuery({
    queryKey: ['movie-shows', numericId],
    queryFn: () => apiFetch<ShowSummary[]>(`/api/shows?movie_id=${numericId}`),
    enabled: !!numericId,
  });

  const dateKeys = useMemo(() => {
    const seen = new Set<string>();
    const out: { key: string; label: string }[] = [];
    for (const s of shows) {
      const dt = new Date(s.start_time);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ key, label: dt.toLocaleDateString([], { weekday: 'short', day: '2-digit', month: 'short' }) });
      }
    }
    return out;
  }, [shows]);

  const visibleShows = useMemo(() => {
    if (selectedDateKey === 'ALL') return shows;
    return shows.filter((s) => {
      const dt = new Date(s.start_time);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      return key === selectedDateKey;
    });
  }, [shows, selectedDateKey]);

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-[#171A24]">
      <CustomerNavbar />
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-6">
        <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#626775] hover:text-[#171A24]">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Movies
        </Link>

        {isLoading || !movie ? (
          <div className="rounded-xl border border-[#E6E6E6] bg-white p-8 text-center text-sm text-[#626775]">
            Loading movie details...
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-6 rounded-xl border border-[#E6E6E6] bg-white p-6 shadow-sm sm:flex-row">
              <img
                src={movie.poster_url}
                alt={movie.title}
                className="h-64 w-44 shrink-0 rounded-lg border border-[#E6E6E6] object-cover"
              />
              <div className="flex flex-col justify-between space-y-3">
                <div>
                  <span className="rounded bg-[#F7F7F5] border border-[#E6E6E6] px-2 py-0.5 text-[11px] font-semibold text-[#E52D32]">
                    {movie.status.replace('_', ' ')}
                  </span>
                  <h1 className="mt-2 text-2xl font-bold text-[#171A24]">{movie.title}</h1>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[#626775]">
                    <span className="flex items-center gap-1"><Film className="h-3.5 w-3.5" /> {movie.language} · {movie.certification}</span>
                    <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> {movie.duration_minutes} mins</span>
                    <span>{movie.genre}</span>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-[#626775]">{movie.synopsis}</p>
                </div>
                <p className="text-xs font-medium text-[#171A24]">{movie.format}</p>
              </div>
            </div>

            <div className="rounded-xl border border-[#E6E6E6] bg-white p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6E6E6] pb-3">
                <div>
                  <h2 className="text-base font-bold text-[#171A24]">Select Date & Showtime</h2>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-[#626775]">
                    <MapPin className="h-3.5 w-3.5 text-[#E52D32]" />
                    RR Cinemas · Tirunelveli
                  </p>
                </div>

                {dateKeys.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    <button
                      onClick={() => setSelectedDateKey('ALL')}
                      className={`rounded-md px-3 py-1.5 font-medium border ${
                        selectedDateKey === 'ALL' ? 'border-[#E52D32] bg-[#E52D32] text-white' : 'border-[#E6E6E6] bg-white text-[#626775]'
                      }`}
                    >
                      All Dates
                    </button>
                    {dateKeys.map((d) => (
                      <button
                        key={d.key}
                        onClick={() => setSelectedDateKey(d.key)}
                        className={`rounded-md px-3 py-1.5 font-medium border ${
                          selectedDateKey === d.key ? 'border-[#E52D32] bg-[#E52D32] text-white' : 'border-[#E6E6E6] bg-white text-[#626775]'
                        }`}
                      >
                        <Calendar className="mr-1 inline h-3 w-3" />
                        {d.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {visibleShows.length === 0 ? (
                <p className="py-6 text-xs text-[#626775]">No showtimes currently open for this selection.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                  {visibleShows.map((s) => {
                    const dt = new Date(s.start_time);
                    return (
                      <Link
                        key={s.id}
                        to={`/book/${s.id}`}
                        className="group flex flex-col justify-between rounded-lg border border-[#E6E6E6] bg-white p-4 transition hover:border-[#E52D32]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-base font-bold text-[#171A24] group-hover:text-[#E52D32]">
                            {dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            {s.available_seats}/{s.total_seats} free
                          </span>
                        </div>
                        <div className="mt-2 flex items-center justify-between text-xs text-[#626775]">
                          <span>{s.auditorium_name}</span>
                          <span className="font-semibold text-[#171A24]">₹{s.min_price.toFixed(0)}–₹{s.max_price.toFixed(0)}</span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
