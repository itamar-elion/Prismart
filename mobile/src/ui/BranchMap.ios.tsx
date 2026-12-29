import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { areaOf } from '../shop/near.ts';
import { PinFace } from './MapPin.tsx';
import type { MapProps } from './MapPin.tsx';
import { SECOND } from './theme.ts';

const JERUSALEM = { latitude: 31.7683, longitude: 35.2137, latitudeDelta: 0.12, longitudeDelta: 0.12 };
/** The cards at the bottom cover this much of the map. */
const EDGES = { top: 90, right: 50, bottom: 230, left: 50 };

const toMap = ({ lat, lng }: { lat: number; lng: number }) => ({ latitude: lat, longitude: lng });

/** Apple's map, which needs no key. */
export default function BranchMap({ pins, here, route, onPick }: MapProps) {
  const map = useRef<MapView>(null);
  const first = useMemo(() => {
    const area = areaOf([...pins.map(({ at }) => at), ...(here ? [here] : [])]);
    return area ? { ...toMap(area.center), latitudeDelta: area.lat, longitudeDelta: area.lng } : JERUSALEM;
    // Only where it opens. After that the person moves it.
  }, []);
  const line = route.map(toMap);
  const key = JSON.stringify(line);
  useEffect(() => {
    if (line.length > 1) map.current?.fitToCoordinates(line, { edgePadding: EDGES, animated: true });
    // `key` stands for the line, which is a new object every time.
  }, [key]);

  return (
    <MapView
      ref={map} style={StyleSheet.absoluteFill} initialRegion={first} userInterfaceStyle="light" showsUserLocation={here !== null}
      showsPointsOfInterests={false} toolbarEnabled={false} pitchEnabled={false} rotateEnabled={false}
    >
      {line.length > 1 && <Polyline coordinates={line} strokeColor={SECOND} strokeWidth={5} lineDashPattern={[1, 10]} lineCap="round" />}
      {pins.map((pin) => (
        // It is drawn once as a picture, so whatever changes its looks makes it another marker.
        <Marker
          key={`${pin.id} ${pin.price} ${pin.tint} ${pin.chosen} ${pin.faded}`} identifier={pin.id} coordinate={toMap(pin.at)}
          accessibilityLabel={pin.name} tracksViewChanges={false} zIndex={pin.chosen ? 2 : 1} onPress={() => onPick(pin.id)}
        >
          <PinFace {...pin} />
        </Marker>
      ))}
    </MapView>
  );
}
