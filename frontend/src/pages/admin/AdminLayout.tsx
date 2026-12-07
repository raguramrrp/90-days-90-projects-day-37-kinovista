import { Link, Outlet, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  BarChart3,
  Box,
  CalendarClock,
  Clapperboard,
  FlaskConical,
  LayoutDashboard,
  QrCode,
  Receipt,
  Settings,
  Sliders,
  Tags,
  Ticket,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

const NAV_ITEMS = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, roles: ['ADMIN', 'BOOKING_OPERATOR'] },
  { to: '/admin/movies', label: 'Movies', icon: Clapperboard, roles: ['ADMIN'] },
  { to: '/admin/shows', label: 'Shows', icon: CalendarClock, roles: ['ADMIN', 'BOOKING_OPERATOR'] },
  { to: '/admin/auditoriums', label: 'Auditoriums', icon: Box, roles: ['ADMIN'] },
  { to: '/admin/editor', label: '3D Layout Editor', icon: Sliders, roles: ['ADMIN'] },
  { to: '/admin/bookings', label: 'Bookings', icon: Receipt, roles: ['ADMIN', 'BOOKING_OPERATOR'] },
  { to: '/admin/pricing', label: 'Pricing', icon: Tags, roles: ['ADMIN'] },
  { to: '/admin/scanner', label: 'Entry Scanner', icon: QrCode, roles: ['ADMIN', 'ENTRY_OPERATOR', 'BOOKING_OPERATOR'] },
  { to: '/admin/analytics', label: 'Analytics', icon: BarChart3, roles: ['ADMIN', 'BOOKING_OPERATOR'] },
  { to: '/admin/simulation', label: 'Simulation Lab', icon: FlaskConical, roles: ['ADMIN', 'BOOKING_OPERATOR'] },
  { to: '/admin/settings', label: 'Settings', icon: Settings, roles: ['ADMIN'] },
];

export function AdminLayout() {
  const { user, logout } = useAppStore();
  const location = useLocation();

  if (!user || !['ADMIN', 'BOOKING_OPERATOR', 'ENTRY_OPERATOR'].includes(user.role)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F7F5] p-6 text-center text-[#171A24]">
        <Ticket className="mb-3 h-10 w-10 text-[#E52D32]" />
        <h1 className="text-xl font-bold">Staff Authentication Required</h1>
        <p className="mt-1 max-w-md text-xs text-[#626775]">
          Sign in from the customer portal using an Administrator, Booking Operator, or Entry Operator account to access
          theatre operations.
        </p>
        <Link
          to="/"
          className="mt-4 rounded-md bg-[#E52D32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#C91F27]"
        >
          Return to KinoVista Portal
        </Link>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F7F5] text-[#171A24] md:flex-row">
      {/* Clean White Operations Sidebar */}
      <aside className="flex w-full shrink-0 flex-col justify-between border-b border-[#E6E6E6] bg-white p-4 md:w-60 md:border-b-0 md:border-r">
        <div>
          <div className="mb-5 flex items-center justify-between border-b border-[#E6E6E6] pb-4">
            <div>
              <div className="text-sm font-extrabold tracking-wider text-[#171A24]">KINOVISTA OPS</div>
              <div className="text-[11px] font-medium text-[#626775]">{user.role.replace('_', ' ')}</div>
            </div>
            <Link
              to="/"
              title="Back to Customer Portal"
              className="rounded-md border border-[#E6E6E6] bg-[#F7F7F5] p-1.5 text-[#626775] hover:border-[#171A24] hover:text-[#171A24]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </Link>
          </div>

          <nav className="flex flex-wrap gap-1 md:flex-col">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium transition ${
                    active
                      ? 'bg-[#E52D32] text-white font-semibold'
                      : 'text-[#626775] hover:bg-[#F7F7F5] hover:text-[#171A24]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="mt-4 border-t border-[#E6E6E6] pt-3 text-xs md:mt-0">
          <p className="truncate font-semibold text-[#171A24]">{user.full_name}</p>
          <p className="truncate text-[11px] text-[#626775]">{user.email}</p>
          <button
            onClick={logout}
            className="mt-2.5 w-full rounded-md border border-[#E6E6E6] bg-[#F7F7F5] py-1.5 text-[11px] font-medium text-[#171A24] hover:border-[#E52D32] hover:text-[#E52D32]"
          >
            Sign Out
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-auto p-4 sm:p-6">
        <Outlet />
      </main>
    </div>
  );
}
