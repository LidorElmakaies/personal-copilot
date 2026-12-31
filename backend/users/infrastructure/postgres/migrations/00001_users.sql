-- +goose Up
-- One row per Keycloak account. Every table with a user's data references it with ON DELETE CASCADE.
CREATE TABLE users.users (
    id         uuid PRIMARY KEY,
    is_test    boolean NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users.profiles (
    user_id             uuid PRIMARY KEY REFERENCES users.users (id) ON DELETE CASCADE,
    first_name          text,
    last_name           text,
    phone               text,
    lat                 double precision,
    lon                 double precision,
    location_updated_at timestamptz,
    CONSTRAINT whole_location CHECK (num_nulls(lat, lon, location_updated_at) IN (0, 3))
);
