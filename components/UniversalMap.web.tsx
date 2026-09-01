import React, { useEffect, useMemo, useRef } from 'react';
import { View, StyleSheet, StyleProp, ViewStyle, Text } from 'react-native';

export interface MarkerProps {
  key?: string | number;
  coordinate: { latitude: number; longitude: number };
  title?: string;
  description?: string;
  pinColor?: string;
  children?: React.ReactNode;
}

export function Marker(_props: MarkerProps) {
  return null;
}

export function Callout({ children }: { children?: React.ReactNode }) {
  return <>{children}</>;
}

interface Region {
  latitude: number;
  longitude: number;
  latitudeDelta?: number;
  longitudeDelta?: number;
}

interface MapViewProps {
  style?: StyleProp<ViewStyle>;
  region?: Region;
  initialRegion?: Region;
  children?: React.ReactNode;
}

function extractText(node: any): string {
  if (!node) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).filter(Boolean).join(' • ');
  if (node.props && node.props.children) return extractText(node.props.children);
  return '';
}

export default function MapView({ style, region, initialRegion, children }: MapViewProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const activeCenter = region || initialRegion || { latitude: 13.0827, longitude: 80.2707 };

  // Parse markers from children
  const markers = useMemo(() => {
    const list: Array<{
      id: string;
      latitude: number;
      longitude: number;
      title: string;
      details: string;
      pinColor: string;
    }> = [];

    React.Children.forEach(children, (child: any, idx) => {
      if (!child || !child.props) return;
      const { coordinate, title, description, pinColor, children: markerChildren } = child.props;
      if (!coordinate || typeof coordinate.latitude !== 'number' || typeof coordinate.longitude !== 'number') return;

      let details = description || '';
      if (markerChildren) {
        const text = extractText(markerChildren);
        if (text) details = text;
      }

      list.push({
        id: child.key ? String(child.key) : `marker-${idx}`,
        latitude: coordinate.latitude,
        longitude: coordinate.longitude,
        title: title || 'Fleet Vehicle',
        details: details,
        pinColor: pinColor || '#041627'
      });
    });

    return list;
  }, [children]);

  // Send update messages to the iframe when markers or center change
  useEffect(() => {
    if (iframeRef.current && iframeRef.current.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        {
          type: 'UPDATE_MAP',
          center: [activeCenter.latitude, activeCenter.longitude],
          zoom: region?.latitudeDelta && region.latitudeDelta < 0.05 ? 15 : 12,
          markers,
        },
        '*'
      );
    }
  }, [markers, activeCenter.latitude, activeCenter.longitude]);

  // Generate self-contained HTML with Leaflet & CartoDB tiles
  const htmlContent = useMemo(() => {
    const initialLat = activeCenter.latitude;
    const initialLng = activeCenter.longitude;
    const initialZoom = region?.latitudeDelta && region.latitudeDelta < 0.05 ? 15 : 12;
    const markersJson = JSON.stringify(markers);

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map {
      height: 100%;
      width: 100%;
      margin: 0;
      padding: 0;
      background: #0d1b2a;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }
    .leaflet-popup-content-wrapper {
      background: #041627;
      color: #ffffff;
      border-radius: 12px;
      padding: 6px;
      box-shadow: 0 8px 24px rgba(0,0,0,0.3);
      border: 1px solid rgba(255,255,255,0.15);
    }
    .leaflet-popup-tip {
      background: #041627;
    }
    .popup-title {
      font-weight: 700;
      font-size: 15px;
      margin-bottom: 4px;
      color: #fd8b00;
    }
    .popup-desc {
      font-size: 12px;
      line-height: 1.4;
      color: #cbd5e1;
    }
    .vehicle-marker-pulse {
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .pulse-ring {
      position: absolute;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      animation: pulsate 2s infinite ease-out;
      opacity: 0.7;
    }
    .marker-dot {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: 3px solid #ffffff;
      box-shadow: 0 2px 6px rgba(0,0,0,0.4);
      z-index: 2;
    }
    @keyframes pulsate {
      0% { transform: scale(0.6); opacity: 1; }
      100% { transform: scale(1.6); opacity: 0; }
    }
    .hud-overlay {
      position: absolute;
      top: 12px;
      right: 12px;
      z-index: 1000;
      background: rgba(4, 22, 39, 0.85);
      backdrop-filter: blur(8px);
      border: 1px solid rgba(255,255,255,0.1);
      color: #fff;
      padding: 6px 14px;
      border-radius: 20px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.5px;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .hud-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #10b981;
      animation: blink 1.5s infinite;
    }
    @keyframes blink {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.3; }
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <div class="hud-overlay">
    <span class="hud-dot"></span> LIVE TELEMATICS RADAR
  </div>

  <script>
    var map = L.map('map', {
      zoomControl: true,
      attributionControl: false
    }).setView([${initialLat}, ${initialLng}], ${initialZoom});

    // Dark Matter tile layer for sleek logistics UI
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      maxZoom: 19,
      subdomains: 'abcd'
    }).addTo(map);

    var markerLayerGroup = L.layerGroup().addTo(map);

    function createCustomIcon(color) {
      return L.divIcon({
        className: 'vehicle-marker-pulse',
        html: '<div class="pulse-ring" style="background:' + color + '"></div>' +
              '<div class="marker-dot" style="background:' + color + '"></div>',
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        popupAnchor: [0, -16]
      });
    }

    function renderMarkers(data) {
      markerLayerGroup.clearLayers();
      if (!data || !data.length) return;

      var bounds = [];
      data.forEach(function(m) {
        var icon = createCustomIcon(m.pinColor || '#fd8b00');
        var popupHtml = '<div class="popup-title">' + (m.title || 'Vehicle') + '</div>' +
                        '<div class="popup-desc">' + (m.details || '').replace(/\\n/g, '<br/>') + '</div>';
        
        var marker = L.marker([m.latitude, m.longitude], { icon: icon })
          .bindPopup(popupHtml);
        markerLayerGroup.addLayer(marker);
        bounds.push([m.latitude, m.longitude]);
      });

      if (bounds.length > 1) {
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
      }
    }

    // Initial render
    renderMarkers(${markersJson});

    // Listen for updates from parent React Native Web component
    window.addEventListener('message', function(event) {
      if (!event.data) return;
      if (event.data.type === 'UPDATE_MAP') {
        if (event.data.center && event.data.markers && event.data.markers.length <= 1) {
          map.panTo(event.data.center, { animate: true, duration: 1 });
        }
        if (event.data.markers) {
          renderMarkers(event.data.markers);
        }
      }
    });
  </script>
</body>
</html>`;
  }, []);

  return (
    <View style={[styles.container, style]}>
      {/* @ts-ignore iframe for web platform */}
      <iframe
        ref={iframeRef}
        srcDoc={htmlContent}
        style={{
          width: '100%',
          height: '100%',
          border: 'none',
          backgroundColor: '#041627',
        }}
        title="Live Fleet Map"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#041627',
    overflow: 'hidden',
  },
});
