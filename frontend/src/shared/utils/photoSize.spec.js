import { PHOTO_MAX_SIDE, shrinkResize } from './photoSize';

describe('shrinkResize', () => {
  it('brings the longest side down to 1600, landscape or portrait', () => {
    expect(PHOTO_MAX_SIDE).toBe(1600);
    expect(shrinkResize(4000, 3000)).toEqual({ width: 1600 });
    expect(shrinkResize(3000, 4000)).toEqual({ height: 1600 });
    expect(shrinkResize(12240, 16320)).toEqual({ height: 1600 });
  });

  it('a square one by its width', () => {
    expect(shrinkResize(2000, 2000)).toEqual({ width: 1600 });
  });

  it('never enlarges: 1600 or less stays as it is', () => {
    expect(shrinkResize(1600, 1200)).toBeNull();
    expect(shrinkResize(800, 1600)).toBeNull();
    expect(shrinkResize(640, 480)).toBeNull();
  });

  it('takes another limit', () => {
    expect(shrinkResize(1000, 500, 400)).toEqual({ width: 400 });
  });
});
