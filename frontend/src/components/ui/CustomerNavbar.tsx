import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Check,
  Clapperboard,
  Copy,
  Film,
  LogOut,
  MapPin,
  Search,
  ShieldCheck,
  Tag,
  User as UserIcon,
  X,
} from 'lucide-react';
import { apiFetch } from '../../api/client';
import { useAppStore } from '../../store/useAppStore';
import type { User } from '../../types';

interface CustomerNavbarProps {
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  location?: string;
  onLocationChange?: (loc: string) => void;
}

export function CustomerNavbar({
  searchQuery = '',
  onSearchChange,
  location = 'Tirunelveli',
  onLocationChange,
}: CustomerNavbarProps) {
  const { user, setUser, logout } = useAppStore();
  const [authOpen, setAuthOpen] = useState(false);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [localSearch, setLocalSearch] = useState(searchQuery);
  const [offersOpen, setOffersOpen] = useState(false);
  const [cinemasOpen, setCinemasOpen] = useState(false);
  const [offersList, setOffersList] = useState<any[]>([]);
  const [auditoriumList, setAuditoriumList] = useState<any[]>([]);
  const [copiedCode, setCopiedCode] = useState<string>('');
  const navigate = useNavigate();

  useEffect(() => {
    if (offersOpen && offersList.length === 0) {
      apiFetch<any[]>('/api/pricing/promotions').then(setOffersList).catch(() => {});
    }
  }, [offersOpen, offersList.length]);

  useEffect(() => {
    if (cinemasOpen && auditoriumList.length === 0) {
      apiFetch<any[]>('/api/auditoriums').then(setAuditoriumList).catch(() => {});
    }
  }, [cinemasOpen, auditoriumList.length]);

  const handleMoviesClick = () => {
    navigate('/');
    setTimeout(() => {
      document.getElementById('movies')?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  const copyPromoCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(''), 1800);
  };

  const submitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const path = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload = mode === 'login' ? { email, password } : { email, password, full_name: fullName };
      const res = await apiFetch<{ access_token: string; user: User }>(path, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setUser(res.user, res.access_token);
      setAuthOpen(false);
      if (res.user.role === 'ADMIN' || res.user.role === 'BOOKING_OPERATOR') {
        navigate('/admin');
      } else if (res.user.role === 'ENTRY_OPERATOR') {
        navigate('/admin/scanner');
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSearchInput = (val: string) => {
    setLocalSearch(val);
    if (onSearchChange) {
      onSearchChange(val);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSearchChange) {
      navigate(localSearch.trim() ? `/?q=${encodeURIComponent(localSearch.trim())}` : '/');
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#E6E6E6] bg-white">
        <div className="mx-auto flex h-[62px] max-w-[1360px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Left: Brand + Location */}
          <div className="flex items-center gap-3 shrink-0">
            <Link to="/" className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#E52D32] text-white">
                <Clapperboard className="h-4 w-4" />
              </div>
              <span className="text-[17px] font-extrabold tracking-tight text-[#171A24]">KINOVISTA</span>
            </Link>

            <div className="hidden sm:flex h-9 items-center gap-1 rounded-full border border-[#E6E6E6] bg-white px-3 text-xs font-medium text-[#171A24]">
              <MapPin className="h-3.5 w-3.5 text-[#E52D32]" />
              <select
                aria-label="Select city"
                value={location}
                onChange={(e) => onLocationChange?.(e.target.value)}
                className="bg-transparent pr-1 text-xs font-medium text-[#171A24] focus:outline-none cursor-pointer"
              >
                <option value="Tirunelveli">Tirunelveli</option>
              </select>
            </div>
          </div>

          {/* Center: Search Bar */}
          <form onSubmit={handleSearchSubmit} className="hidden md:flex flex-1 max-w-[420px] items-center">
            <div className="relative w-full">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#626775]" />
              <input
                type="text"
                value={onSearchChange ? searchQuery : localSearch}
                onChange={(e) => handleSearchInput(e.target.value)}
                placeholder="Search movies, cinemas"
                className="h-9 w-full rounded-full border border-[#E6E6E6] bg-[#F7F7F5] pl-10 pr-4 text-xs text-[#171A24] placeholder:text-[#626775] focus:border-[#E52D32] focus:bg-white focus:outline-none"
              />
            </div>
          </form>

          {/* Right: Navigation & Account */}
          <nav className="flex items-center gap-2 sm:gap-5 text-xs font-medium">
            <button
              type="button"
              onClick={handleMoviesClick}
              className="hidden lg:inline-block px-2 py-1.5 text-[#171A24] hover:text-[#E52D32]"
            >
              Movies
            </button>
            <button
              type="button"
              onClick={() => setCinemasOpen(true)}
              className="hidden lg:inline-block px-2 py-1.5 text-[#171A24] hover:text-[#E52D32]"
            >
              Cinemas
            </button>
            <button
              type="button"
              onClick={() => setOffersOpen(true)}
              className="hidden sm:inline-block px-2 py-1.5 text-[#171A24] hover:text-[#E52D32]"
            >
              Offers
            </button>
            <Link to="/my-tickets" className="px-2 py-1.5 text-[#171A24] hover:text-[#E52D32]">
              My Tickets
            </Link>

            {user && ['ADMIN', 'BOOKING_OPERATOR', 'ENTRY_OPERATOR'].includes(user.role) && (
              <Link
                to={user.role === 'ENTRY_OPERATOR' ? '/admin/scanner' : '/admin'}
                className="flex items-center gap-1 rounded-md border border-[#E6E6E6] bg-[#F7F7F5] px-2.5 py-1.5 text-xs font-medium text-[#171A24] hover:border-[#E52D32] hover:text-[#E52D32]"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#E52D32]" />
                <span className="hidden sm:inline">Operations</span>
              </Link>
            )}

            {user ? (
              <div className="flex items-center gap-2 border-l border-[#E6E6E6] pl-3">
                <div className="hidden sm:flex items-center gap-1.5 text-xs text-[#171A24]">
                  <UserIcon className="h-3.5 w-3.5 text-[#626775]" />
                  <span className="font-semibold">{user.full_name.split(' ')[0]}</span>
                </div>
                <button
                  onClick={logout}
                  className="flex items-center gap-1 rounded-md border border-[#E6E6E6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#626775] hover:border-[#171A24] hover:text-[#171A24]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                onClick={() => setAuthOpen(true)}
                className="flex h-9 items-center gap-1.5 rounded-md bg-[#E52D32] px-4 text-xs font-semibold text-white transition hover:bg-[#C91F27]"
              >
                <UserIcon className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </button>
            )}
          </nav>
        </div>
      </header>

      {authOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-xl border border-[#E6E6E6] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#171A24]">
                {mode === 'login' ? 'Sign in to KinoVista' : 'Create Customer Account'}
              </h2>
              <button onClick={() => setAuthOpen(false)} className="text-[#626775] hover:text-[#171A24]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={submitAuth} className="mt-4 space-y-3">
              {mode === 'register' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#626775]">Full Name</label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="h-10 w-full rounded-md border border-[#E6E6E6] bg-white px-3 text-sm text-[#171A24] focus:border-[#E52D32] focus:outline-none"
                    placeholder="Priya Darshini"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-[#626775]">Email</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-10 w-full rounded-md border border-[#E6E6E6] bg-white px-3 text-sm text-[#171A24] focus:border-[#E52D32] focus:outline-none"
                  placeholder="you@example.com"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#626775]">Password</label>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-10 w-full rounded-md border border-[#E6E6E6] bg-white px-3 text-sm text-[#171A24] focus:border-[#E52D32] focus:outline-none"
                  placeholder="••••••••"
                />
              </div>

              {error && (
                <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="h-10 w-full rounded-md bg-[#E52D32] text-sm font-semibold text-white transition hover:bg-[#C91F27] disabled:opacity-50"
              >
                {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
              </button>
            </form>

            <button
              type="button"
              onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
              className="mt-4 w-full text-center text-xs font-medium text-[#626775] hover:text-[#171A24]"
            >
              {mode === 'login' ? 'Need an account? Register as Customer' : 'Already registered? Sign In'}
            </button>
          </div>
        </div>
      )}

      {/* Offers & Promo Coupons Modal */}
      {offersOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E6E6E6] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E6E6E6] pb-3">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-[#E52D32]" />
                <h2 className="text-base font-bold text-[#171A24]">Active Offers & Promo Coupons</h2>
              </div>
              <button onClick={() => setOffersOpen(false)} className="text-[#626775] hover:text-[#171A24]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {offersList.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#626775]">
                  No active promo coupons right now. Check back soon for RR Cinemas offers.
                </p>
              ) : (
                offersList.map((promo: any) => (
                  <div
                    key={promo.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] p-3.5 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded border border-dashed border-[#E52D32] bg-white px-2 py-0.5 font-mono font-bold text-[#E52D32]">
                          {promo.code}
                        </span>
                        <span className="font-semibold text-[#171A24]">
                          {promo.discount_type === 'PERCENT'
                            ? `${promo.discount_value}% OFF`
                            : `₹${promo.discount_value} FLAT OFF`}
                        </span>
                      </div>
                      <p className="mt-1 text-[#626775]">{promo.description}</p>
                      <p className="mt-0.5 text-[11px] text-[#626775]">
                        Min subtotal: ₹{promo.min_subtotal} · Max discount: ₹{promo.max_discount}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyPromoCode(promo.code)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E6E6E6] bg-white px-3 py-1.5 text-xs font-semibold text-[#171A24] hover:border-[#E52D32] hover:text-[#E52D32]"
                    >
                      {copiedCode === promo.code ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Copy
                        </>
                      )}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* RR Cinemas Venue & Auditorium Facilities Modal */}
      {cinemasOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E6E6E6] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E6E6E6] pb-3">
              <div className="flex items-center gap-2">
                <Film className="h-4 w-4 text-[#E52D32]" />
                <h2 className="text-base font-bold text-[#171A24]">RR Cinemas · Tirunelveli</h2>
              </div>
              <button onClick={() => setCinemasOpen(false)} className="text-[#626775] hover:text-[#171A24]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              {(auditoriumList.length > 0
                ? auditoriumList
                : [
                    {
                      id: 1,
                      theatre_name: 'RR Cinemas',
                      city: 'Tirunelveli',
                      name: 'Screen 1 — Grand Velvet Auditorium',
                      has_lift_access: true,
                      description:
                        '4K RGB Laser · Dolby Atmos surround & overhead ceiling speakers · RR push-back seating · Lift access · Separate Men/Women restrooms & two rear exits.',
                    },
                  ]
              ).map((aud: any) => (
                <div key={aud.id} className="rounded-lg border border-[#E6E6E6] bg-[#F7F7F5] p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <strong className="text-sm text-[#171A24]">{aud.theatre_name || 'RR Cinemas'}</strong>
                    <span className="rounded bg-white border border-[#E6E6E6] px-2 py-0.5 text-[11px] font-medium text-[#626775]">
                      {aud.city || 'Tirunelveli'}
                    </span>
                  </div>
                  <p className="font-semibold text-[#171A24]">{aud.name}</p>
                  <p className="text-[#626775] leading-relaxed">{aud.description}</p>
                  <div className="flex flex-wrap gap-1.5 pt-1 text-[11px] text-[#171A24]">
                    <span className="rounded border border-[#E6E6E6] bg-white px-2 py-0.5">4K RGB Laser</span>
                    <span className="rounded border border-[#E6E6E6] bg-white px-2 py-0.5">Dolby Atmos Array</span>
                    <span className="rounded border border-[#E6E6E6] bg-white px-2 py-0.5">2 Rear Exits + Side Exits</span>
                    <span className="rounded border border-[#E6E6E6] bg-white px-2 py-0.5">Men & Women Restrooms</span>
                    {aud.has_lift_access && (
                      <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-700">
                        Lift Access
                      </span>
                    )}
                  </div>
                </div>
              ))}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCinemasOpen(false);
                    navigate('/');
                    setTimeout(() => document.getElementById('cinemas')?.scrollIntoView({ behavior: 'smooth' }), 60);
                  }}
                  className="h-9 rounded-md bg-[#E52D32] px-4 text-xs font-semibold text-white hover:bg-[#C91F27]"
                >
                  View Showtimes & 3D Preview
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
