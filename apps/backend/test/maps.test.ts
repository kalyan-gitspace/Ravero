import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GooglePlacesClient } from '../src/maps/googlePlacesClient.js';
import { GoogleRoutesClient } from '../src/maps/googleRoutesClient.js';
import { AppError } from '../src/errors/AppError.js';

test('Google Places search requires a key and normalizes place details', async () => {
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith(':autocomplete')) {
      assert.match(url, /^https:\/\/places\.googleapis\.com/);
      return new Response(JSON.stringify({
        suggestions: [{ placePrediction: { placeId: 'place-1' } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    const headers = init?.headers as Record<string, string>;
    assert.equal(headers['X-Goog-Api-Key'], 'test-server-key');
    return new Response(JSON.stringify({
      id: 'place-1',
      displayName: { text: 'HITEC City' },
      formattedAddress: 'HITEC City, Hyderabad, Telangana',
      location: { latitude: 17.4435, longitude: 78.3772 },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const client = new GooglePlacesClient({ apiKey: 'test-server-key', timeoutMs: 100, fetcher });
  const results = await client.search('HITEC');
  assert.equal(results.length, 1);
  assert.deepEqual(results[0].coordinates, { latitude: 17.4435, longitude: 78.3772 });

  const missing = new GooglePlacesClient({ timeoutMs: 100, fetcher });
  await assert.rejects(() => missing.search('HITEC'), (error) =>
    error instanceof AppError && error.code === 'PLACES_NOT_CONFIGURED');
});

test('Google reverse geocoding preserves exact selected coordinates', async () => {
  const fetcher: typeof fetch = async (input) => {
    const url = String(input);
    assert.match(url, /^https:\/\/maps\.googleapis\.com\/maps\/api\/geocode\/json\?/);
    assert.match(url, /latlng=17\.385%2C78\.4867/);
    return new Response(JSON.stringify({
      status: 'OK',
      results: [{
        place_id: 'test-place-id',
        formatted_address: 'Hyderabad, Telangana, India',
        address_components: [
          { long_name: 'Hyderabad', types: ['locality'] },
          { long_name: 'Telangana', types: ['administrative_area_level_1'] },
        ],
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const client = new GooglePlacesClient({ apiKey: 'test-server-key', timeoutMs: 100, fetcher });
  const result = await client.reverse({ latitude: 17.385, longitude: 78.4867 });
  assert.equal(result.formattedAddress, 'Hyderabad, Telangana, India');
  assert.equal(result.placeId, 'test-place-id');
  assert.deepEqual(result.coordinates, { latitude: 17.385, longitude: 78.4867 });
});

test('Google Routes decodes valid route geometry and alternative routes', async () => {
  const fetcher: typeof fetch = async () => new Response(JSON.stringify({
    routes: [
      {
        distanceMeters: 1250,
        duration: '300s',
        polyline: { encodedPolyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' },
      },
      {
        distanceMeters: 1320,
        duration: '330s',
        polyline: { encodedPolyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' },
      },
    ],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const client = new GoogleRoutesClient({ apiKey: 'test-server-key', timeoutMs: 100, fetcher });
  const routes = await client.route(
    { latitude: 17.385, longitude: 78.4867 },
    { latitude: 17.4, longitude: 78.5 },
    { profile: 'driving-car', alternatives: true },
  );
  assert.equal(routes.length, 2);
  assert.equal(routes[0].distanceMeters, 1250);
  assert.equal(routes[0].durationSeconds, 300);
  assert.equal(routes[0].geometry.type, 'LineString');
  assert.ok(routes[0].geometry.coordinates.length >= 2);
});

test('Google Routes rejects missing provider configuration', async () => {
  const client = new GoogleRoutesClient({ timeoutMs: 100 });
  await assert.rejects(
    () => client.route(
      { latitude: 17.385, longitude: 78.4867 },
      { latitude: 17.4, longitude: 78.5 },
      { profile: 'driving-car' },
    ),
    (error) => error instanceof AppError && error.code === 'ROUTING_NOT_CONFIGURED',
  );
});
