import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Point } from '../nearby/places.ts';
import { areaOf } from '../shop/near.ts';
import { Txt } from './basics.tsx';
import { PinFace } from './MapPin.tsx';
import type { MapProps } from './MapPin.tsx';
import { color, font, SECOND } from './theme.ts';

/** The cards at the bottom cover this much. */
const COVERED = 190;

/**
 * The branches where they are relative to each other, without streets. For the web and Android: Google's map needs a key,
 * and the iPhone has BranchMap.ios.tsx.
 */
export default function BranchMap({ pins, here, route, onPick }: MapProps) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  const area = areaOf([...(route.length > 1 ? route : pins.map(({ at }) => at)), ...(here ? [here] : [])]);
  const place = ({ lat, lng }: Point) => ({
    x: ((lng - area!.center.lng) / area!.lng + 0.5) * box.width,
    y: (0.5 - (lat - area!.center.lat) / area!.lat) * Math.max(120, box.height - COVERED) + 24,
  });
  return (
    <View style={[StyleSheet.absoluteFill, styles.land]} onLayout={({ nativeEvent }) => setBox(nativeEvent.layout)}>
      {area && box.width > 0 && (
        <View style={styles.plane}>
          {route.length > 1 && (
            <Svg width={box.width} height={box.height} style={StyleSheet.absoluteFill}>
              <Path
                d={route.map(place).map(({ x, y }, index) => `${index ? 'L' : 'M'}${x} ${y}`).join('')}
                stroke={SECOND} strokeWidth={5} strokeLinecap="round" strokeDasharray="1 10" fill="none"
              />
            </Svg>
          )}
          {here && <View style={[styles.spot, { left: place(here).x, top: place(here).y }]}><Txt style={styles.here}>כאן</Txt></View>}
          {pins.map((pin) => (
            <Pressable
              key={pin.id} accessibilityRole="button" accessibilityLabel={pin.name} aria-selected={pin.chosen} onPress={() => onPick(pin.id)}
              style={[styles.spot, { left: place(pin.at).x, top: place(pin.at).y, zIndex: pin.chosen ? 2 : 1 }]}
            >
              <PinFace {...pin} />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  land: { backgroundColor: '#F3EBDA', overflow: 'hidden' },
  plane: { flex: 1, direction: 'ltr' },
  spot: { position: 'absolute', transform: [{ translateX: '-50%' }, { translateY: '-50%' }] },
  here: { fontFamily: font.label, fontSize: 14, lineHeight: 20, color: color.card, backgroundColor: color.ink, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 3 },
});
