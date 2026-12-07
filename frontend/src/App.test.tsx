import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SeatMap2D } from './components/three/SeatMap2D';
import { HomePage } from './pages/customer/HomePage';
import { BookingPage } from './pages/customer/BookingPage';
import type { ShowSeat } from './types';

const sampleSeats: ShowSeat[] = [
  {
    seat_id: 1,
    seat_code: 'A1',
    row_label: 'A',
    seat_number: 1,
    block_name: 'CENTER',
    category: 'EXECUTIVE',
    section_name: 'Front Executive',
    section_color: '#991B1B',
    is_accessible: false,
    is_aisle_edge: false,
    status: 'AVAILABLE',
    locked_by_me: false,
    lock_expires_at: null,
    base_price: 150,
    dynamic_price: 150,
    x: -0.5,
    y: 0.25,
    z: -6.6,
    yaw_deg: 0,
    score: 82,
    distance_m: 7.4,
    horiz_angle_deg: 3.8,
    vert_angle_deg: 18,
    screen_fov_deg: 75,
  },
  {
    seat_id: 2,
    seat_code: 'A2',
    row_label: 'A',
    seat_number: 2,
    block_name: 'CENTER',
    category: 'EXECUTIVE',
    section_name: 'Front Executive',
    section_color: '#991B1B',
    is_accessible: false,
    is_aisle_edge: false,
    status: 'BOOKED',
    locked_by_me: false,
    lock_expires_at: null,
    base_price: 150,
    dynamic_price: 150,
    x: 0.5,
    y: 0.25,
    z: -6.6,
    yaw_deg: 0,
    score: 82,
    distance_m: 7.4,
    horiz_angle_deg: 3.8,
    vert_angle_deg: 18,
    screen_fov_deg: 75,
  },
];

describe('KinoVista 3D Frontend', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders 2D seat map fallback with accessible status labels and triggers selection', () => {
    const onClick = vi.fn();
    render(<SeatMap2D seats={sampleSeats} selectedSeatIds={[1]} onSeatClick={onClick} />);
    const availBtn = screen.getByLabelText(/Seat A1, EXECUTIVE, AVAILABLE/i);
    const bookedBtn = screen.getByLabelText(/Seat A2, EXECUTIVE, BOOKED/i);
    expect(availBtn).toBeInTheDocument();
    expect(bookedBtn).toHaveTextContent('×');
    fireEvent.click(availBtn);
    expect(onClick).toHaveBeenCalledWith(sampleSeats[0]);
  });

  it('loads movie discovery and showtimes from API', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/api/movies')) {
        return Promise.resolve(
          new Response(
            JSON.stringify([
              {
                id: 1,
                title: 'MONSOON MERIDIAN',
                slug: 'monsoon-meridian',
                synopsis: 'Acoustic thriller',
                duration_minutes: 148,
                language: 'Tamil',
                format: '4K RGB Laser',
                genre: 'Thriller',
                certification: 'UA',
                release_date: null,
                status: 'NOW_SHOWING',
                poster_url: '/posters/monsoon-meridian.svg',
                backdrop_url: '/posters/monsoon-meridian.svg',
              },
            ]),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify([
            {
              id: 1,
              movie_id: 1,
              movie_title: 'MONSOON MERIDIAN',
              movie_poster: '/posters/monsoon-meridian.svg',
              auditorium_id: 1,
              auditorium_name: 'Screen 1',
              layout_version_id: 1,
              start_time: new Date().toISOString(),
              end_time: new Date().toISOString(),
              screen_format: '4K RGB Laser',
              language: 'Tamil',
              base_price_multiplier: 1,
              demand_pricing_enabled: true,
              status: 'ON_SALE',
              total_seats: 352,
              available_seats: 350,
              min_price: 150,
              max_price: 280,
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    });

    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Showtimes for MONSOON MERIDIAN/i)).toBeInTheDocument();
      expect(screen.getByText(/350\/352 free/i)).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalled();
  });

  it('locks and summarizes selected seats via 2D fallback in BookingPage', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes('/seats')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              show: {
                id: 1,
                movie_id: 1,
                movie_title: 'MONSOON MERIDIAN',
                movie_poster: '',
                auditorium_id: 1,
                auditorium_name: 'Screen 1',
                layout_version_id: 1,
                start_time: new Date().toISOString(),
                end_time: new Date().toISOString(),
                screen_format: '4K Laser',
                language: 'Tamil',
                demand_pricing_enabled: true,
                status: 'ON_SALE',
              },
              layout: {
                id: 1,
                version_number: 1,
                name: 'v1',
                width_m: 22,
                depth_m: 28,
                height_m: 10.5,
                screen_width_m: 15.8,
                screen_height_m: 6.6,
                screen_z_m: -12.6,
                screen_y_m: 4.6,
                screen_aspect_ratio: '2.39:1',
                floor_rake_deg: 10.2,
                config: {},
              },
              counts: { AVAILABLE: 1, BOOKED: 1 },
              seats: sampleSeats,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        );
      }
      if (url.includes('/locks') && init?.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({ locked: true, expires_at: new Date(Date.now() + 300_000).toISOString() }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        );
      }
      return Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
    });

    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/book/1']}>
          <Routes>
            <Route path="/book/:showId" element={<BookingPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByText('2D Fallback')).toBeInTheDocument());
    fireEvent.click(screen.getByText('2D Fallback'));

    const seatBtn = await screen.findByLabelText(/Seat A1, EXECUTIVE, AVAILABLE/i);
    fireEvent.click(seatBtn);

    await waitFor(() => {
      expect(screen.getByText(/Booking Summary \(1\)/i)).toBeInTheDocument();
      expect(screen.getByText(/₹150\.00/)).toBeInTheDocument();
    });
  });
});
