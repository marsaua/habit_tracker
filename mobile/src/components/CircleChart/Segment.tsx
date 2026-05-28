import React from 'react';
import { Path } from 'react-native-svg';
import { arcPath } from '../../utils/circleUtils';

interface SegmentProps {
  cx: number;
  cy: number;
  r: number;
  startAngle: number;
  endAngle: number;
  color: string;
  opacity: number;
  strokeWidth: number;
  onPress?: () => void;
}

export function Segment({ cx, cy, r, startAngle, endAngle, color, opacity, strokeWidth, onPress }: SegmentProps) {
  const d = arcPath(cx, cy, r, startAngle, endAngle);
  return (
    <Path
      d={d}
      stroke={color}
      strokeWidth={strokeWidth}
      strokeOpacity={opacity}
      fill="none"
      strokeLinecap="round"
      onPress={onPress}
    />
  );
}
