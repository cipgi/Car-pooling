-- TrentinGO relational schema (PostgreSQL)
-- Derived from docs/db.md

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email varchar(255) NOT NULL UNIQUE,
  google_subject varchar(255) NOT NULL UNIQUE,
  first_name_enc text NOT NULL,
  last_name_enc text NOT NULL,
  age int,
  profile_photo_url text,
  phone_enc text,
  role varchar(20) NOT NULL DEFAULT 'passenger',
  is_driver boolean NOT NULL DEFAULT false,
  verification_status varchar(20),
  verification_provider varchar(20),
  verification_at timestamptz,
  rewards_level varchar(20) NOT NULL DEFAULT 'bronze',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_role_check CHECK (role IN ('passenger', 'driver', 'admin')),
  CONSTRAINT users_rewards_level_check CHECK (rewards_level IN ('bronze', 'silver', 'gold')),
  CONSTRAINT users_verification_provider_check CHECK (
    verification_provider IS NULL OR verification_provider IN ('google', 'unitn')
  )
);

CREATE TABLE rides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_name varchar(255) NOT NULL,
  from_lat numeric(9,6) NOT NULL,
  from_lng numeric(9,6) NOT NULL,
  to_name varchar(255) NOT NULL,
  to_lat numeric(9,6) NOT NULL,
  to_lng numeric(9,6) NOT NULL,
  departure_time timestamptz NOT NULL,
  available_seats int NOT NULL,
  price numeric(10,2) NOT NULL,
  duration_minutes int NOT NULL,
  luggage_space varchar(20),
  pets_allowed boolean NOT NULL DEFAULT false,
  travel_conditions text,
  status varchar(20) NOT NULL DEFAULT 'published',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rides_available_seats_check CHECK (available_seats >= 1),
  CONSTRAINT rides_price_check CHECK (price >= 0),
  CONSTRAINT rides_duration_check CHECK (duration_minutes > 0),
  CONSTRAINT rides_status_check CHECK (status IN ('published', 'cancelled', 'completed')),
  CONSTRAINT rides_luggage_space_check CHECK (
    luggage_space IS NULL OR luggage_space IN ('none', 'small', 'medium', 'large')
  )
);

CREATE TABLE ride_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id uuid NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  stop_name varchar(255) NOT NULL,
  stop_lat numeric(9,6) NOT NULL,
  stop_lng numeric(9,6) NOT NULL,
  position int NOT NULL,
  CONSTRAINT ride_stops_position_check CHECK (position >= 1),
  CONSTRAINT ride_stops_ride_position_unique UNIQUE (ride_id, position)
);

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id uuid NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  passenger_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status varchar(20) NOT NULL DEFAULT 'pending',
  seats int NOT NULL,
  price numeric(10,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bookings_status_check CHECK (
    status IN ('pending', 'accepted', 'rejected', 'cancelled', 'completed')
  ),
  CONSTRAINT bookings_seats_check CHECK (seats >= 1),
  CONSTRAINT bookings_price_check CHECK (price >= 0)
);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
  amount numeric(10,2) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payments_amount_check CHECK (amount >= 0),
  CONSTRAINT payments_status_check CHECK (status IN ('pending', 'mocked', 'failed'))
);

CREATE TABLE auth_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash varchar(255) NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE email_verification_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash varchar(255) NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id uuid NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  reviewer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reviewee_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating int NOT NULL,
  comment text,
  status varchar(20) NOT NULL DEFAULT 'published',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reviews_rating_check CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT reviews_status_check CHECK (status IN ('published', 'flagged', 'removed')),
  CONSTRAINT reviews_no_self_review_check CHECK (reviewer_id <> reviewee_id)
);

CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type varchar(50) NOT NULL,
  target_id uuid NOT NULL,
  reason text NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reports_status_check CHECK (status IN ('open', 'in_review', 'resolved'))
);

CREATE TABLE rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title varchar(255) NOT NULL,
  description text NOT NULL,
  level_required varchar(20) NOT NULL,
  valid_until timestamptz,
  status varchar(20) NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rewards_level_required_check CHECK (level_required IN ('bronze', 'silver', 'gold')),
  CONSTRAINT rewards_status_check CHECK (status IN ('active', 'expired', 'disabled'))
);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type varchar(100) NOT NULL,
  payload jsonb NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id uuid NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action varchar(100) NOT NULL,
  resource_type varchar(100) NOT NULL,
  resource_id uuid NOT NULL,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ride_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_name varchar(255) NOT NULL,
  from_lat numeric(9,6) NOT NULL,
  from_lng numeric(9,6) NOT NULL,
  to_name varchar(255) NOT NULL,
  to_lat numeric(9,6) NOT NULL,
  to_lng numeric(9,6) NOT NULL,
  requested_date timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE driver_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  license_number_enc text NOT NULL,
  plate_enc text NOT NULL,
  insurance_doc_id uuid,
  status varchar(20) NOT NULL DEFAULT 'pending',
  CONSTRAINT driver_profiles_status_check CHECK (status IN ('pending', 'approved', 'rejected'))
);

-- Indexes from docs/db.md
CREATE INDEX idx_rides_search ON rides (from_name, to_name, departure_time);
CREATE INDEX idx_rides_driver_departure_time ON rides (driver_id, departure_time);
CREATE INDEX idx_bookings_passenger_created_at ON bookings (passenger_id, created_at DESC);
CREATE INDEX idx_bookings_ride_status ON bookings (ride_id, status);
CREATE INDEX idx_auth_tokens_user_expires_at ON auth_tokens (user_id, expires_at);
CREATE INDEX idx_email_verification_tokens_user_expires_at ON email_verification_tokens (user_id, expires_at);
CREATE INDEX idx_ride_requests_search ON ride_requests (from_name, to_name, requested_date);

COMMIT;
