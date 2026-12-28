interface GoogleMapsWindow extends Window {
  google?: { maps?: { importLibrary?: (name: string) => Promise<unknown> } };
  __raveroDriverMapsReady?: () => void;
}

export interface DriverGoogleMapsLibrary {
  Map: new (container: HTMLElement, options: Record<string, unknown>) => {
    addListener: (event: string, callback: (event?: unknown) => void) => unknown;
    panTo: (position: unknown) => void;
    setCenter: (position: unknown) => void;
    fitBounds: (bounds: unknown) => void;
  };
  Polygon: new (options: Record<string, unknown>) => { setMap: (map: unknown) => void };
  LatLngBounds: new () => { extend: (point: unknown) => void };
  Marker: new (options: Record<string, unknown>) => { setMap: (map: unknown) => void; setPosition: (position: unknown) => void };
  AdvancedMarkerElement: new (options: Record<string, unknown>) => { map: unknown };
}

const SCRIPT_ID = 'ravero-driver-google-maps';
const CALLBACK_NAME = '__raveroDriverMapsReady';
let loadPromise: Promise<DriverGoogleMapsLibrary> | null = null;

export function loadDriverGoogleMaps(apiKey: string): Promise<DriverGoogleMapsLibrary> {
  if (loadPromise) return loadPromise;
  loadPromise = new Promise((resolve, reject) => {
    const googleWindow = window as GoogleMapsWindow;
    let settled = false;
    let timer: number | undefined;

    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      loadPromise = null;
      reject(error);
    };

    const initialize = async () => {
      if (settled) return;
      try {
        const maps = googleWindow.google?.maps;
        if (typeof maps?.importLibrary !== 'function') {
          throw new Error('Google Maps JavaScript API did not initialize correctly.');
        }
        const [mapsLibrary, markerLibrary, coreLibrary] = await Promise.all([
          maps.importLibrary('maps'),
          maps.importLibrary('marker'),
          maps.importLibrary('core'),
        ]);
        await Promise.all([
          maps.importLibrary('places'),
          maps.importLibrary('geometry'),
        ]);
        const mapData = mapsLibrary as Record<string, unknown>;
        const markerData = markerLibrary as Record<string, unknown>;
        const coreData = coreLibrary as Record<string, unknown>;
        const library = {
          Map: mapData.Map,
          Polygon: mapData.Polygon,
          LatLngBounds: coreData.LatLngBounds,
          Marker: markerData.Marker,
          AdvancedMarkerElement: markerData.AdvancedMarkerElement,
        } as unknown as DriverGoogleMapsLibrary;
        if (
          typeof library.Map !== 'function' ||
          typeof library.Polygon !== 'function' ||
          typeof library.LatLngBounds !== 'function'
        ) {
          throw new Error('Google Maps map, polygon, or bounds library is unavailable.');
        }
        settled = true;
        if (timer !== undefined) window.clearTimeout(timer);
        resolve(library);
      } catch (error) {
        fail(error instanceof Error ? error : new Error('Google Maps initialization failed.'));
      }
    };

    if (googleWindow.google?.maps?.importLibrary) {
      void initialize();
      return;
    }

    let script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    googleWindow[CALLBACK_NAME] = () => void initialize();
    timer = window.setTimeout(() => fail(new Error('Google Maps took too long to load.')), 15_000);
    if (!script) {
      script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&loading=async&libraries=places,geometry&callback=${CALLBACK_NAME}&v=weekly`;
      script.async = true;
      script.defer = true;
      script.addEventListener('error', () => fail(new Error('Google Maps JavaScript API failed to load.')), { once: true });
      document.head.appendChild(script);
    } else {
      script.addEventListener('load', () => void initialize(), { once: true });
    }
  });
  return loadPromise;
}
