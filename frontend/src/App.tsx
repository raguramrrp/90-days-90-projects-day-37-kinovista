import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HomePage } from './pages/customer/HomePage';
import { MovieDetailsPage } from './pages/customer/MovieDetailsPage';
import { BookingPage } from './pages/customer/BookingPage';
import { MyTicketsPage } from './pages/customer/MyTicketsPage';
import { AdminLayout } from './pages/admin/AdminLayout';
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { AuditoriumEditorPage } from './pages/admin/AuditoriumEditorPage';
import { EntryScannerPage } from './pages/admin/EntryScannerPage';
import { AnalyticsPage } from './pages/admin/AnalyticsPage';
import {
  AdminAuditoriumsPage,
  AdminBookingsPage,
  AdminMoviesPage,
  AdminPricingPage,
  AdminSettingsPage,
  AdminShowsPage,
} from './pages/admin/AdminManagementPages';
import { SimulationLabPage } from './pages/sim/SimulationLabPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: 1,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/movies/:movieId" element={<MovieDetailsPage />} />
          <Route path="/book/:showId" element={<BookingPage />} />
          <Route path="/my-tickets" element={<MyTicketsPage />} />

          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminOverviewPage />} />
            <Route path="movies" element={<AdminMoviesPage />} />
            <Route path="shows" element={<AdminShowsPage />} />
            <Route path="auditoriums" element={<AdminAuditoriumsPage />} />
            <Route path="editor" element={<AuditoriumEditorPage />} />
            <Route path="bookings" element={<AdminBookingsPage />} />
            <Route path="pricing" element={<AdminPricingPage />} />
            <Route path="scanner" element={<EntryScannerPage />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            <Route path="simulation" element={<SimulationLabPage />} />
            <Route path="settings" element={<AdminSettingsPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
