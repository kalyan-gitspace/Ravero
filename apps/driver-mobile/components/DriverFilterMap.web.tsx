import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View, StyleSheet } from 'react-native';
import { Navigation } from 'lucide-react-native';
import { loadDriverGoogleMaps } from '../src/maps/googleMapsLoader.web';

export interface DriverFilterMapProps {
  coordinate: { latitude: number; longitude: number } | null;
  regions: { boundary: { type?: 'Polygon' | 'MultiPolygon'; coordinates: unknown } }[];
  onSelectCoordinate?: (coordinate: { latitude: number; longitude: number }) => void;
  onGpsError?: (message: string) => void;
  drawingMode?: boolean;
  drawingPoints?: { latitude: number; longitude: number }[];
  onDrawingPoint?: (coordinate: { latitude: number; longitude: number }) => void;
}

export function DriverFilterMap({
  coordinate,
  regions,
  onSelectCoordinate,
  onGpsError,
  drawingMode = false,
  drawingPoints = [],
  onDrawingPoint,
}: DriverFilterMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const liveMarkerRef = useRef<any>(null);
  const polygonsRef = useRef<any[]>([]);
  const watchRef = useRef<number | null>(null);
  const drawingModeRef = useRef(drawingMode);
  const drawingPointRef = useRef(onDrawingPoint);
  const drawingPolygonRef = useRef<any>(null);
  const drawingMarkersRef = useRef<any[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [mapType, setMapType] = useState<'roadmap' | 'satellite'>('roadmap');

  useEffect(() => {
    drawingModeRef.current = drawingMode;
  }, [drawingMode]);
  useEffect(() => {
    drawingPointRef.current = onDrawingPoint;
  }, [onDrawingPoint]);

  useEffect(() => {
    const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY;
    if (!apiKey) {
      const timeout = setTimeout(() => setMessage('Google Maps web API key is missing.'), 0);
      return () => clearTimeout(timeout);
    }
    let active = true;
    let map: any = null;
    void loadDriverGoogleMaps(apiKey)
      .then((loaded) => {
        if (!active || !containerRef.current) return;
        map = new loaded.Map(containerRef.current, {
          center: coordinate ? { lat: coordinate.latitude, lng: coordinate.longitude } : { lat: 17.385, lng: 78.4867 },
          zoom: 12,
          mapId: process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_MAP_ID?.trim() || undefined,
          fullscreenControl: false,
          streetViewControl: false,
          panControl: false,
          rotateControl: false,
          mapTypeControl: false,
          zoomControl: false,
        });
        mapRef.current = map;
        map.addListener('click', (event: any) => {
          if (!event.latLng) return;
          const point = { latitude: event.latLng.lat(), longitude: event.latLng.lng() };
          if (drawingModeRef.current) drawingPointRef.current?.(point);
          else onSelectCoordinate?.(point);
        });
        setMessage(null);
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : 'Google Maps could not initialize.');
      });
    return () => {
      active = false;
      polygonsRef.current.forEach((polygon) => polygon.setMap(null));
      polygonsRef.current = [];
      if (markerRef.current?.setMap) markerRef.current.setMap(null);
      markerRef.current = null;
      if (liveMarkerRef.current?.setMap) liveMarkerRef.current.setMap(null);
      liveMarkerRef.current = null;
      mapRef.current = null;
      if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    polygonsRef.current.forEach((polygon) => polygon.setMap(null));
    polygonsRef.current = [];
    const googleMaps = (window as any).google?.maps;
    if (!googleMaps) return;
    const bounds = new googleMaps.LatLngBounds();
    polygonsRef.current = regions.map((region) => {
      const toPaths = (polygonCoordinates: number[][][]) =>
        polygonCoordinates.map((ring) =>
          ring.map(([longitude, latitude]) => ({ lat: Number(latitude), lng: Number(longitude) })),
        );
      const raw = region.boundary.coordinates as unknown;
      const paths = region.boundary.type === 'MultiPolygon'
        ? (raw as number[][][][]).flatMap((polygon) => toPaths(polygon))
        : toPaths(raw as number[][][]);
      const polygon = new googleMaps.Polygon({
        paths,
        map,
        strokeColor: '#16A34A',
        strokeOpacity: 1,
        strokeWeight: 3,
        fillColor: '#16A34A',
        fillOpacity: 0.14,
      });
      return polygon;
    });
    if (regions.length) {
      regions.forEach((region) => {
        const raw = region.boundary.coordinates as unknown;
        const points: number[][] =
          region.boundary.type === 'MultiPolygon'
            ? (raw as number[][][][]).flatMap((polygon) => polygon.flatMap((ring) => ring))
            : (raw as number[][][]).flatMap((ring) => ring);
        points.forEach(([longitude, latitude]) => bounds.extend({ lat: Number(latitude), lng: Number(longitude) }));
      });
      map.fitBounds(bounds);
    }
  }, [regions]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (drawingPolygonRef.current?.setMap) drawingPolygonRef.current.setMap(null);
    drawingMarkersRef.current.forEach((marker) => marker.setMap?.(null));
    drawingMarkersRef.current = [];
    const googleMaps = (window as any).google?.maps;
    if (!googleMaps) return;
    if (drawingPoints.length > 0) {
      const positions = drawingPoints.map((point) => ({ lat: point.latitude, lng: point.longitude }));
      drawingMarkersRef.current = positions.map((position) =>
        new googleMaps.Marker({ map, position, icon: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"><circle cx="6" cy="6" r="5" fill="#16A34A" stroke="#fff" stroke-width="2"/></svg>') }),
      );
      if (drawingPoints.length >= 3) {
        drawingPolygonRef.current = new googleMaps.Polygon({
          paths: [...positions, positions[0]],
          map,
          strokeColor: '#16A34A',
          strokeWeight: 3,
          fillColor: '#16A34A',
          fillOpacity: 0.14,
        });
        const bounds = new googleMaps.LatLngBounds();
        positions.forEach((position) => bounds.extend(position));
        map.fitBounds(bounds);
      }
    }
  }, [drawingPoints]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setMapTypeId?.(mapType);
  }, [mapType]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (coordinate) {
      const position = { lat: coordinate.latitude, lng: coordinate.longitude };
      map.panTo(position);
      const googleMaps = (window as any).google?.maps;
      if (googleMaps) {
        if (markerRef.current?.setPosition) {
          markerRef.current.setPosition(position);
        } else if (markerRef.current?.setMap) {
          markerRef.current.setMap(null);
          markerRef.current = null;
        }
        if (!markerRef.current) {
          const AdvancedMarker = (window as any).google?.maps?.marker?.AdvancedMarkerElement;
          markerRef.current = AdvancedMarker
            ? new AdvancedMarker({ map, position })
            : new googleMaps.Marker({ map, position });
        }
      }
    } else if (markerRef.current?.setMap) {
      markerRef.current.setMap(null);
      markerRef.current = null;
    }
  }, [coordinate]);

  const centerOnGps = () => {
    if (!navigator.geolocation) {
      onGpsError?.('Device GPS is unavailable.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const coordinate = { lat: position.coords.latitude, lng: position.coords.longitude };
        mapRef.current?.panTo(coordinate);
        const googleMaps = (window as any).google?.maps;
        if (googleMaps && liveMarkerRef.current?.setPosition) {
          liveMarkerRef.current.setPosition(coordinate);
        } else if (googleMaps && mapRef.current) {
          const AdvancedMarker = (window as any).google?.maps?.marker?.AdvancedMarkerElement;
          liveMarkerRef.current = AdvancedMarker
            ? new AdvancedMarker({
                map: mapRef.current,
                position: coordinate,
                title: 'Your live location',
              })
            : new googleMaps.Marker({
                map: mapRef.current,
                position: coordinate,
                title: 'Your live location',
                icon: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(
                  '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><circle cx="14" cy="14" r="14" fill="#4285F4" fill-opacity=".22"/><circle cx="14" cy="14" r="6" fill="#4285F4" stroke="#fff" stroke-width="2"/></svg>',
                ),
              });
        }
        if (watchRef.current === null) {
          watchRef.current = navigator.geolocation.watchPosition(
            (next) => {
              const position = { lat: next.coords.latitude, lng: next.coords.longitude };
              mapRef.current?.panTo(position);
              if (liveMarkerRef.current?.setPosition) liveMarkerRef.current.setPosition(position);
            },
            (error) => onGpsError?.(
              error.code === error.PERMISSION_DENIED
                ? 'Location permission was denied.'
                : 'Device GPS is unavailable.',
            ),
            { enableHighAccuracy: true, maximumAge: 1000 },
          );
        }
      },
      (error) => onGpsError?.(
        error.code === error.PERMISSION_DENIED
          ? 'Location permission was denied.'
          : 'Device GPS is unavailable.',
      ),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10_000 },
    );
  };

  return (
    <View style={styles.container}>
      <div ref={containerRef} style={{ width: '100%', height: '180px' }} />
      {drawingMode ? (
        <div
          role="presentation"
          onPointerDown={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            const map = mapRef.current;
            if (!map || typeof map.getBounds !== 'function') return;
            const bounds = map.getBounds();
            if (!bounds) return;
            const ne = bounds.getNorthEast();
            const sw = bounds.getSouthWest();
            const xRatio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
            const yRatio = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
            const latitude = ne.lat() - yRatio * (ne.lat() - sw.lat());
            const longitude = sw.lng() + xRatio * (ne.lng() - sw.lng());
            onDrawingPoint?.({ latitude, longitude });
          }}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 20, cursor: 'crosshair' }}
        />
      ) : null}
      {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
      <View style={styles.mapTypeControl}>
        <Pressable accessibilityRole="button" onPress={() => setMapType('roadmap')} style={[styles.mapTypeButton, mapType === 'roadmap' && styles.mapTypeButtonActive]}>
          <Text style={[styles.mapTypeText, mapType === 'roadmap' && styles.mapTypeTextActive]}>Map</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setMapType('satellite')} style={[styles.mapTypeButton, mapType === 'satellite' && styles.mapTypeButtonActive]}>
          <Text style={[styles.mapTypeText, mapType === 'satellite' && styles.mapTypeTextActive]}>Satellite</Text>
        </Pressable>
      </View>
      <Pressable accessibilityLabel="Use current location" accessibilityRole="button" onPress={centerOnGps} style={styles.gpsButton}>
        <Navigation size={16} color="#4285F4" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { height: 180, overflow: 'hidden', borderRadius: 12, backgroundColor: '#E5E7E2' },
  message: { position: 'absolute', left: 12, right: 12, top: 12, padding: 10, backgroundColor: '#FFFFFF', color: '#B00020', fontSize: 12 },
  gpsButton: { position: 'absolute', right: 10, bottom: 10, width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D7D7D7', zIndex: 30 },
  mapTypeControl: { position: 'absolute', top: 8, right: 8, flexDirection: 'row', borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: '#D7D7D7', backgroundColor: '#FFFFFF', zIndex: 30 },
  mapTypeButton: { height: 28, minWidth: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  mapTypeButtonActive: { backgroundColor: '#111111' },
  mapTypeText: { color: '#111111', fontSize: 11, fontWeight: '700' },
  mapTypeTextActive: { color: '#FFFFFF' },
});
