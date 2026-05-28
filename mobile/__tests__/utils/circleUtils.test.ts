import { polarToCartesian, arcPath } from '../../src/utils/circleUtils';

describe('polarToCartesian', () => {
  it('returns top of circle at -90 degrees', () => {
    const pt = polarToCartesian(100, 100, 50, -90);
    expect(pt.x).toBeCloseTo(100, 3);
    expect(pt.y).toBeCloseTo(50, 3);
  });
  it('returns right of circle at 0 degrees', () => {
    const pt = polarToCartesian(100, 100, 50, 0);
    expect(pt.x).toBeCloseTo(150, 3);
    expect(pt.y).toBeCloseTo(100, 3);
  });
});

describe('arcPath', () => {
  it('returns a string starting with M', () => {
    const path = arcPath(100, 100, 50, -90, 0);
    expect(path).toMatch(/^M /);
  });
  it('contains A command for arc', () => {
    const path = arcPath(100, 100, 50, -90, 0);
    expect(path).toContain(' A ');
  });
  it('uses large-arc flag 0 for < 180 degrees', () => {
    const path = arcPath(100, 100, 50, 0, 90);
    expect(path).toContain(' 0 1 ');
  });
  it('uses large-arc flag 1 for > 180 degrees', () => {
    const path = arcPath(100, 100, 50, 0, 270);
    expect(path).toContain(' 1 1 ');
  });
});
