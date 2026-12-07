export type UserRole = 'CUSTOMER' | 'ADMIN' | 'BOOKING_OPERATOR' | 'ENTRY_OPERATOR';

export interface User {
  id: number;
  email: string;
  full_name: string;
  phone: string;
  role: UserRole;
  is_active: boolean;
}

export interface Movie {
  id: number;
  title: string;
  slug: string;
  synopsis: string;
  duration_minutes: number;
  language: string;
  format: string;
  genre: string;
  certification: string;
  release_date: string | null;
  status: 'NOW_SHOWING' | 'UPCOMING' | 'ARCHIVED';
  poster_url: string;
  backdrop_url: string;
}

export interface ShowSummary {
  id: number;
  movie_id: number;
  movie_title: string;
  movie_poster: string;
  auditorium_id: number;
  auditorium_name: string;
  layout_version_id: number;
  start_time: string;
  end_time: string;
  screen_format: string;
  language: string;
  base_price_multiplier: number;
  demand_pricing_enabled: boolean;
  status: string;
  total_seats: number;
  available_seats: number;
  min_price: number;
  max_price: number;
}

export type SeatStatus = 'AVAILABLE' | 'LOCKED' | 'BOOKED' | 'ADMIN_BLOCKED';

export interface ShowSeat {
  seat_id: number;
  seat_code: string;
  row_label: string;
  seat_number: number;
  block_name: string;
  category: string;
  section_name: string;
  section_color: string;
  is_accessible: boolean;
  is_aisle_edge: boolean;
  status: SeatStatus;
  locked_by_me: boolean;
  lock_expires_at: string | null;
  base_price: number;
  dynamic_price: number;
  x: number;
  y: number;
  z: number;
  yaw_deg: number;
  score: number;
  distance_m: number;
  horiz_angle_deg: number;
  vert_angle_deg: number;
  screen_fov_deg: number;
}

export interface LayoutConfig {
  id: number;
  version_number: number;
  name: string;
  width_m: number;
  depth_m: number;
  height_m: number;
  screen_width_m: number;
  screen_height_m: number;
  screen_z_m: number;
  screen_y_m: number;
  screen_aspect_ratio: string;
  floor_rake_deg: number;
  config: Record<string, any>;
}

export interface ShowSeatsPayload {
  show: ShowSummary;
  layout: LayoutConfig;
  counts: Record<string, number>;
  seats: ShowSeat[];
}

export interface RecommendationOption {
  label: string;
  seat_ids: number[];
  seat_codes: string[];
  row_label: string;
  block_name: string;
  category: string;
  total_price: number;
  avg_score: number;
  avg_horiz_angle_deg: number;
  avg_distance_m: number;
  explanation: string;
}

export interface RecommendationResponse {
  available_count: number;
  best_overall: RecommendationOption | null;
  best_budget: RecommendationOption | null;
  best_centre: RecommendationOption | null;
  best_group: RecommendationOption | null;
  alternative_groups: RecommendationOption[];
}

export interface BookingRecord {
  id: number;
  booking_reference: string;
  show_id: number;
  movie_title: string;
  movie_poster: string;
  theatre_name?: string;
  theatre_address?: string;
  auditorium_name: string;
  show_start_time: string | null;
  screen_format: string;
  nearest_entry_gate?: {
    gate_name: string;
    aisle_guidance: string;
    access_note: string;
  };
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  status: string;
  seat_count: number;
  seats: {
    seat_id: number;
    seat_code: string;
    category: string;
    unit_price: number;
    final_price: number;
  }[];
  subtotal: number;
  discount_amount: number;
  convenience_fee: number;
  tax_amount: number;
  total_amount: number;
  promo_code: string | null;
  payment: {
    id: number;
    provider: string;
    provider_order_id: string;
    provider_payment_id: string | null;
    status: string;
  } | null;
  ticket: {
    id: number;
    ticket_token: string;
    qr_payload: string;
    status: string;
    checked_in_at: string | null;
    qr_data_url?: string;
  } | null;
  created_at: string;
  confirmed_at: string | null;
  cancelled_at: string | null;
}
