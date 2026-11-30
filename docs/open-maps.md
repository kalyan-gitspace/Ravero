# Google Maps Platform setup

RAVERO uses Google Places API (New), Google Routes API, and Google Maps rendering. The
backend owns server credentials and exposes normalized place, route, and ETA data to
authenticated clients. The driver app opens Google Maps externally for turn-by-turn
navigation; RAVERO does not integrate the Google Navigation SDK.

## Backend environment

Copy `apps/backend/.env.example` to `apps/backend/.env` and set:

- `GOOGLE_PLACES_API_KEY`: Places API (New) server key.
- `GOOGLE_ROUTES_API_KEY`: Routes API server key.
- `MAPS_CACHE_TTL_SECONDS`: in-memory provider cache lifetime.
- `MAPS_REQUEST_TIMEOUT_MS`: provider timeout in milliseconds.

Restrict Places and Routes keys to server/API environments. Do not add a frontend
`EXPO_PUBLIC_` prefix to these values.

## Mobile environment

Set separate restricted keys for the customer and driver applications:

- Customer: `apps/customer-mobile/.env` uses
  `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY` and `EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY`.
- Driver: `apps/driver-mobile/.env` uses
  `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY`.

The `.env.example` files contain only blank key fields. Never copy backend keys into
these mobile files. The app config reads the Android key from the environment and
configures package IDs `com.ravero.customer` and `com.ravero.driver` respectively.

Android keys should be restricted to the app package and SHA-1/SHA-256 certificates.
Web keys should be restricted to required web origins and required Maps JavaScript APIs.

## API restrictions

Enable only the required Google Cloud APIs:

- Places API (New)
- Routes API
- Maps SDK for Android
- Maps JavaScript API for web previews

Google billing must be enabled for production usage. Review Google Maps Platform terms,
quotas, attribution, and usage limits for the deployed region and traffic.

## Running locally

The backend and mobile apps require separate restarts after environment changes. Use
mocked provider tests by default; do not claim live Google API validation until real
credentials return successful responses.

For physical Android devices, set `EXPO_PUBLIC_API_URL` to a reachable LAN address and
ensure the backend listens on that interface.

## Navigation

Drivers launch Google Maps with a validated latitude/longitude and
`travelmode=driving&dir_action=navigate`. RAVERO remains the owner of ride status,
booking lifecycle, and driver location updates. External navigation opening is not
used to infer pickup arrival or trip start.

## Live driver location

The driver app should send:

- foreground updates while online;
- active-ride updates after acceptance;
- validated accuracy, heading, speed, and device timestamp;
- reduced update frequency while stationary.

Background collection requires Android foreground/background permission configuration,
a foreground location service notification where applicable, and physical-device
verification. TaskManager-based background updates are only supported after native
configuration and a development build.

Backend endpoints:

- `POST /api/v1/driver/location`
- `GET /api/v1/customer/bookings/:bookingId/driver-location`

The backend verifies ride ownership and active ride status. Customer polling must only
return the latest authorized ride location. Location updates must not include mock
coordinates in production code.
