import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Box, Calendar, MapPin, Tag } from 'lucide-react';
import { apiFetch } from '../../api/client';
import type { Movie, ShowSummary } from '../../types';
import { CustomerNavbar } from '../../components/ui/CustomerNavbar';

export function HomePage() {
  const [searchParams] = useSearchParams();
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [location, setLocation] = useState('Tirunelveli');
  const [languageFilter, setLanguageFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'NOW_SHOWING' | 'UPCOMING'>('NOW_SHOWING');
  const [selectedMovieId, setSelectedMovieId] = useState<number | null>(null);
  const [selectedDateKey, setSelectedDateKey] = useState<string>('ALL');

  const { data: movies = [], isLoading: loadingMovies } = useQuery({
    queryKey: ['movies'],
    queryFn: () => apiFetch<Movie[]>('/api/movies'),
  });

  const { data: shows = [] } = useQuery({
    queryKey: ['shows'],
    queryFn: () => apiFetch<ShowSummary[]>('/api/shows'),
  });

  const { data: auditoriums = [] } = useQuery({
    queryKey: ['auditoriums'],
    queryFn: () => apiFetch<any[]>('/api/auditoriums'),
  });

  const { data: promotions = [] } = useQuery({
    queryKey: ['promotions'],
    queryFn: () => apiFetch<any[]>('/api/pricing/promotions'),
  });

  const languages = useMemo(() => {
    const set = new Set(movies.map((m) => m.language).filter(Boolean));
    return ['ALL', ...Array.from(set)];
  }, [movies]);

  const filteredMovies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return movies.filter((m) => {
      if (m.status !== statusFilter) return false;
      if (languageFilter !== 'ALL' && m.language !== languageFilter) return false;
      if (q) {
        const matchMovie =
          m.title.toLowerCase().includes(q) ||
          m.genre.toLowerCase().includes(q) ||
          m.language.toLowerCase().includes(q);
        const matchAud = auditoriums.some(
          (a: any) => a.name.toLowerCase().includes(q) || (a.theatre_name || '').toLowerCase().includes(q)
        );
        if (!matchMovie && !matchAud) return false;
      }
      return true;
    });
  }, [movies, statusFilter, languageFilter, searchQuery, auditoriums]);

  const featuredIndex = useMemo(() => {
    const idx = filteredMovies.findIndex((m) => m.id === selectedMovieId);
    return idx >= 0 ? idx : 0;
  }, [filteredMovies, selectedMovieId]);

  const featured = filteredMovies[featuredIndex] || filteredMovies[0] || null;
  const movieShows = useMemo(
    () => (featured ? shows.filter((s) => s.movie_id === featured.id) : []),
    [featured, shows]
  );

  const dateKeys = useMemo(() => {
    const keys: { key: string; label: string }[] = [];
    const seen = new Set<string>();
    for (const s of movieShows) {
      const dt = new Date(s.start_time);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      if (!seen.has(key)) {
        seen.add(key);
        keys.push({
          key,
          label: dt.toLocaleDateString([], { weekday: 'short', day: '2-digit', month: 'short' }),
        });
      }
    }
    return keys;
  }, [movieShows]);

  useEffect(() => {
    if (dateKeys.length > 0 && (selectedDateKey === 'ALL' || !dateKeys.some((d) => d.key === selectedDateKey))) {
      setSelectedDateKey(dateKeys[0].key);
    } else if (dateKeys.length === 0) {
      setSelectedDateKey('ALL');
    }
  }, [dateKeys, selectedDateKey]);

  const visibleShows = useMemo(() => {
    if (selectedDateKey === 'ALL') return movieShows;
    return movieShows.filter((s) => {
      const dt = new Date(s.start_time);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      return key === selectedDateKey;
    });
  }, [movieShows, selectedDateKey]);

  const primaryShow = visibleShows[0] || movieShows[0] || shows[0] || null;
  const primaryAud = auditoriums[0];

  const avgAvailabilityPct = useMemo(() => {
    if (!visibleShows.length) return 100;
    const total = visibleShows.reduce((acc, s) => acc + s.total_seats, 0);
    const free = visibleShows.reduce((acc, s) => acc + s.available_seats, 0);
    return total > 0 ? Math.round((free / total) * 100) : 100;
  }, [visibleShows]);

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-[#171A24]">
      <CustomerNavbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        location={location}
        onLocationChange={setLocation}
      />

      <main className="mx-auto max-w-[1360px] px-4 pt-6 pb-8 sm:px-6 lg:px-8 space-y-5">
        {/* Page Heading + Compact Filters */}
        <div id="movies" className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[26px] font-bold leading-tight tracking-tight text-[#171A24]">
              Movies in {location}
            </h1>

            <select
              aria-label="Filter by language"
              value={languageFilter}
              onChange={(e) => setLanguageFilter(e.target.value)}
              className="h-9 rounded-md border border-[#E6E6E6] bg-white px-3 text-xs font-medium text-[#171A24] focus:border-[#E52D32] focus:outline-none"
            >
              {languages.map((lang) => (
                <option key={lang} value={lang}>
                  {lang === 'ALL' ? 'All Languages' : lang}
                </option>
              ))}
            </select>

            {dateKeys.length > 0 && (
              <div className="flex h-9 items-center gap-1.5 rounded-md border border-[#E6E6E6] bg-white px-3 text-xs font-medium text-[#171A24]">
                <Calendar className="h-3.5 w-3.5 text-[#626775]" />
                <select
                  aria-label="Filter by show date"
                  value={selectedDateKey}
                  onChange={(e) => setSelectedDateKey(e.target.value)}
                  className="bg-transparent text-xs font-medium text-[#171A24] focus:outline-none"
                >
                  {dateKeys.map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="inline-flex rounded-md border border-[#E6E6E6] bg-white p-0.5 text-xs font-medium">
            <button
              onClick={() => {
                setStatusFilter('NOW_SHOWING');
                setSelectedMovieId(null);
              }}
              className={`rounded px-3 py-1.5 transition ${
                statusFilter === 'NOW_SHOWING' ? 'bg-[#E52D32] text-white' : 'text-[#626775] hover:text-[#171A24]'
              }`}
            >
              Now Showing
            </button>
            <button
              onClick={() => {
                setStatusFilter('UPCOMING');
                setSelectedMovieId(null);
              }}
              className={`rounded px-3 py-1.5 transition ${
                statusFilter === 'UPCOMING' ? 'bg-[#E52D32] text-white' : 'text-[#626775] hover:text-[#171A24]'
              }`}
            >
              Upcoming
            </button>
          </div>
        </div>

        {/* Wide Featured Movie Banner */}
        {featured && (
          <section className="relative overflow-hidden rounded-xl border border-[#E6E6E6] bg-white shadow-xs">
            <div className="grid md:grid-cols-12">
              <div className="relative h-56 overflow-hidden border-b border-[#E6E6E6] bg-[#0B0C10] md:col-span-5 md:h-[244px] md:border-b-0 md:border-r">
                <img
                  src={featured.poster_url}
                  alt={featured.title}
                  className="h-full w-full object-cover object-[50%_38%]"
                />
              </div>

              <div className="flex flex-col justify-center px-6 py-5 md:col-span-7 md:px-8">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#E52D32]">
                  {featured.status === 'NOW_SHOWING' ? 'Featured Release' : 'Upcoming Release'}
                </span>
                <h2 className="mt-1 text-2xl font-bold leading-tight tracking-tight text-[#171A24] sm:text-[26px]">
                  {featured.title}
                </h2>
                <p className="mt-1 text-[13px] font-medium text-[#626775]">
                  {featured.language} · {featured.certification} · {featured.duration_minutes} min
                </p>
                <p className="mt-0.5 text-xs text-[#626775]">{featured.genre}</p>
                {featured.synopsis && (
                  <p className="mt-1.5 line-clamp-2 max-w-lg text-xs leading-relaxed text-[#626775]">
                    {featured.synopsis}
                  </p>
                )}

                <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                  <Link
                    to={primaryShow ? `/book/${primaryShow.id}` : `/movies/${featured.id}`}
                    className="inline-flex h-9 items-center gap-2 rounded-md bg-[#E52D32] px-4 text-xs font-semibold text-white transition hover:bg-[#C91F27]"
                  >
                    <span>{primaryShow ? 'Enter 3D Auditorium' : 'View Movie Details'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    to={`/movies/${featured.id}`}
                    className="inline-flex h-9 items-center rounded-md border border-[#E6E6E6] bg-white px-4 text-xs font-semibold text-[#171A24] hover:border-[#171A24]"
                  >
                    Showtimes & Info
                  </Link>
                </div>
              </div>
            </div>

            {filteredMovies.length > 1 && (
              <div className="absolute bottom-3.5 right-4 flex items-center gap-1.5">
                {filteredMovies.map((m) => (
                  <button
                    key={m.id}
                    aria-label={`Feature ${m.title}`}
                    onClick={() => setSelectedMovieId(m.id)}
                    className={`h-1.5 rounded-full transition-all ${
                      m.id === featured.id ? 'w-4 bg-[#E52D32]' : 'w-1.5 bg-[#D4D4D8] hover:bg-[#A1A1AA]'
                    }`}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* 3-Column Horizontal Movie Discovery Cards */}
        {loadingMovies ? (
          <div className="rounded-xl border border-[#E6E6E6] bg-white p-8 text-center text-sm text-[#626775]">
            Loading movies...
          </div>
        ) : filteredMovies.length === 0 ? (
          <div className="rounded-xl border border-[#E6E6E6] bg-white p-8 text-center text-sm text-[#626775]">
            No movies match your current filters.
          </div>
        ) : (
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredMovies.map((movie) => {
              const isSelected = featured?.id === movie.id;
              const mShows = shows.filter((s) => s.movie_id === movie.id);
              return (
                <div
                  key={movie.id}
                  onClick={() => setSelectedMovieId(movie.id)}
                  className={`flex cursor-pointer items-center gap-3.5 rounded-xl border bg-white p-3 shadow-xs transition ${
                    isSelected ? 'border-[#E52D32] ring-1 ring-[#E52D32]/20' : 'border-[#E6E6E6] hover:border-[#CFCFCF]'
                  }`}
                >
                  <img
                    src={movie.poster_url}
                    alt={movie.title}
                    className="h-[106px] w-[82px] shrink-0 rounded-lg border border-[#E6E6E6] object-cover"
                  />
                  <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
                    <div>
                      <h3 className="truncate text-[15px] font-bold text-[#171A24]">{movie.title}</h3>
                      <p className="mt-0.5 text-xs text-[#626775]">
                        {movie.language} · {movie.certification}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-[#626775]">{movie.genre}</p>
                    </div>

                    <div className="pt-2.5">
                      <Link
                        to={`/movies/${movie.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex h-8 items-center rounded-md border border-[#E52D32]/40 bg-white px-3 text-xs font-semibold text-[#E52D32] transition hover:bg-[#E52D32] hover:text-white"
                      >
                        {mShows.length > 0 ? 'Book tickets' : 'Details'}
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {/* Theatre Showtimes + 3D Auditorium Preview Row */}
        {featured && (
          <section id="cinemas" className="grid gap-4 lg:grid-cols-12">
            {/* Left: Theatre & Rectangular Showtime Buttons */}
            <div className="flex flex-col justify-between rounded-xl border border-[#E6E6E6] bg-white p-5 shadow-xs lg:col-span-6 lg:min-h-[296px]">
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-[#171A24]">
                      Showtimes for {featured.title}
                    </h3>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#626775]">
                      <MapPin className="h-3.5 w-3.5 text-[#E52D32]" />
                      <span>{primaryAud?.theatre_name || 'RR Cinemas'}, {primaryAud?.city || location}</span>
                      <span>|</span>
                      <span>{primaryAud?.name || 'Screen 1'}</span>
                    </p>
                  </div>

                  {visibleShows.length > 0 && (
                    <span
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                        avgAvailabilityPct < 45
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      {avgAvailabilityPct < 45 ? 'Filling fast' : 'Seats available'}
                    </span>
                  )}
                </div>

                {/* Date Tabs */}
                {dateKeys.length > 0 && (
                  <div className="mt-3.5 flex gap-5 border-b border-[#E6E6E6] text-xs">
                    {dateKeys.map((d) => (
                      <button
                        key={d.key}
                        onClick={() => setSelectedDateKey(d.key)}
                        className={`border-b-2 pb-2 font-semibold transition ${
                          selectedDateKey === d.key
                            ? 'border-[#E52D32] text-[#E52D32]'
                            : 'border-transparent text-[#626775] hover:text-[#171A24]'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                )}

                {visibleShows.length === 0 ? (
                  <p className="py-6 text-xs text-[#626775]">
                    No scheduled showtimes yet for this release.
                  </p>
                ) : (
                  <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {visibleShows.map((show) => {
                      const dt = new Date(show.start_time);
                      return (
                        <Link
                          key={show.id}
                          to={`/book/${show.id}`}
                          className="group flex flex-col items-center justify-center rounded-md border border-[#E6E6E6] bg-white px-3 py-2 text-center transition hover:border-[#E52D32]"
                        >
                          <span className="text-[13px] font-semibold text-[#171A24] group-hover:text-[#E52D32]">
                            {dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                          <span className="mt-0.5 text-[11px] font-medium text-emerald-700">
                            {show.available_seats}/{show.total_seats} free · ₹{show.min_price.toFixed(0)}+
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right: 3D Auditorium Preview Card */}
            <Link
              to={primaryShow ? `/book/${primaryShow.id}` : '/'}
              className="group relative flex h-[264px] overflow-hidden rounded-xl border border-[#E6E6E6] bg-[#101014] shadow-xs lg:col-span-6 lg:h-[296px]"
            >
              <img
                src="/posters/auditorium-preview.png"
                alt="Interactive 3D Auditorium Preview"
                className="h-full w-full object-cover object-center transition duration-300 group-hover:scale-[1.02]"
              />
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/75 px-5 py-3 text-white">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Box className="h-4 w-4 text-white" />
                  <span>3D Auditorium preview</span>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white transition group-hover:text-red-300">
                  Explore auditorium <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </Link>
          </section>
        )}

        {/* Active Promotions / Offers */}
        {promotions.length > 0 && (
          <section id="offers" className="rounded-xl border border-[#E6E6E6] bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-sm font-bold text-[#171A24]">
              <Tag className="h-4 w-4 text-[#E52D32]" />
              <span>Available Booking Offers</span>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {promotions.map((p: any) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] px-4 py-3 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-[#E52D32]">{p.code}</span>
                    <p className="mt-0.5 text-[#626775]">{p.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
