import React from 'react';
import { render } from '@testing-library/react-native';
import Svg, { Path } from 'react-native-svg';
import { Ring } from '../../src/components/CircleChart/Ring';

const baseProps = {
  cx: 150, cy: 150, r: 80,
  color: '#FF6584',
  habitType: 'binary' as const,
  completions: {},
  year: 2020, // past year, so today is never in this month
  month: 4, // May — 31 days
  onTodayPress: jest.fn(),
};

describe('Ring', () => {
  it('renders 31 segments for May', () => {
    const { UNSAFE_getAllByType } = render(
      <Svg><Ring {...baseProps} /></Svg>
    );
    const paths = UNSAFE_getAllByType(Path);
    expect(paths.length).toBe(31);
  });

  it('renders 28 segments for February non-leap', () => {
    const { UNSAFE_getAllByType } = render(
      <Svg><Ring {...baseProps} year={2025} month={1} /></Svg>
    );
    expect(UNSAFE_getAllByType(Path).length).toBe(28);
  });
});
