
export interface GoogleMapInstance {
  setCenter: (position: unknown) => void;
  panTo: (position: unknown) => void;
  fitBounds: (
    bounds: unknown,
    padding?: number | { top: number; right: number; bottom: number; left: number },
  ) => void;
  getCenter: () => {
    lat: () => number;
    lng: () => number;
  } | null;
  addListener: (event: string, callback: () => void) => void;
}

export interface GoogleMapsLibrary {
  Map: new (
    container: HTMLElement,
    options: Record<string, unknown>,
  ) => GoogleMapInstance;

  Polyline: new (options: Record<string, unknown>) => {
    setMap: (map: unknown) => void;
  };

  Marker: new (options: Record<string, unknown>) => {
    setMap: (map: unknown) => void;
  };

  LatLngBounds: new () => {
    extend: (point: unknown) => void;
  };
}

interface GoogleMapsWindow extends Window {
  google?: {
    maps?: {
      importLibrary?: (name: string) => Promise<unknown>;
    };
  };
  __raveroGoogleMapsReady?: () => void;
}

const SCRIPT_ID = 'ravero-google-maps';
const CALLBACK_NAME = '__raveroGoogleMapsReady';

let googleMapsPromise: Promise<GoogleMapsLibrary> | null = null;

export function loadGoogleMaps(
  apiKey: string,
): Promise<GoogleMapsLibrary> {
  if (googleMapsPromise) {
    return googleMapsPromise;
  }

  googleMapsPromise = new Promise<GoogleMapsLibrary>((resolve, reject) => {
    const googleWindow = window as GoogleMapsWindow;

    let settled = false;
    let initializing = false;
    let timeoutId: number | undefined;
    let script: HTMLScriptElement | null = null;

    const cleanup = () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };

    const fail = (error: Error) => {
      if (settled) return;

      settled = true;
      cleanup();
      if (!googleWindow.google?.maps?.importLibrary) script?.remove();
      googleMapsPromise = null;
      reject(error);
    };

    const initialize = async () => {
      if (settled || initializing) return;
      initializing = true;
      try {
        const maps = googleWindow.google?.maps;
        const importLibrary = maps?.importLibrary;

        if (typeof importLibrary !== 'function') {
          throw new Error(
            'Google Maps JavaScript API did not initialize correctly.',
          );
        }

        // Load the three required Google Maps libraries.
        const [coreLibrary, mapsLibrary, markerLibrary] =
          await Promise.all([
            importLibrary.call(maps, 'core'),
            importLibrary.call(maps, 'maps'),
            importLibrary.call(maps, 'marker'),
          ]);

        // Combine the classes from their respective libraries.
        const library = {
          ...(mapsLibrary as Omit<
            GoogleMapsLibrary,
            'Marker' | 'LatLngBounds'
          >),

          Marker: (
            markerLibrary as {
              Marker: GoogleMapsLibrary['Marker'];
            }
          ).Marker,

          LatLngBounds: (
            coreLibrary as {
              LatLngBounds: GoogleMapsLibrary['LatLngBounds'];
            }
          ).LatLngBounds,
        } satisfies GoogleMapsLibrary;

        // Validate all required Google Maps classes.
        const missing = (
          [
            'Map',
            'Polyline',
            'Marker',
            'LatLngBounds',
          ] as const
        ).filter((key) => typeof library[key] !== 'function');

        if (missing.length > 0) {
          console.error('[RAVERO] Missing Google Maps classes:', {
            missing,
            coreLibrary: Object.keys(
              coreLibrary as Record<string, unknown>,
            ),
            mapsLibrary: Object.keys(
              mapsLibrary as Record<string, unknown>,
            ),
            markerLibrary: Object.keys(
              markerLibrary as Record<string, unknown>,
            ),
          });

          throw new Error(
            `Google Maps library is missing: ${missing.join(', ')}`,
          );
        }

        if (settled) return;

        settled = true;
        cleanup();
        resolve(library);
      } catch (error) {
        fail(
          error instanceof Error
            ? error
            : new Error('Google Maps initialization failed.'),
        );
      }
    };

    // If Google Maps is already loaded, initialize immediately.
    if (googleWindow.google?.maps?.importLibrary) {
      void initialize();
      return;
    }

    script = document.getElementById(
      SCRIPT_ID,
    ) as HTMLScriptElement | null;

    const handleError = () => {
      fail(new Error('Google Maps JavaScript API failed to load.'));
    };

    googleWindow[CALLBACK_NAME] = () => {
      if (!settled) void initialize();
    };
    timeoutId = window.setTimeout(() => {
      fail(new Error('Google Maps took too long to load. Check your connection and retry.'));
    }, 15_000);

    if (!script) {
      script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src =
        `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&loading=async&callback=${CALLBACK_NAME}&v=weekly`;
      script.async = true;
      script.defer = true;
      script.addEventListener('error', handleError, { once: true });

      document.head.appendChild(script);
    } else {
      script.addEventListener('error', handleError, { once: true });
    }
  });

  return googleMapsPromise;
}
