import { estimatedSubtitle, hasEstimatedHours, markEstimatedHours, ESTIMATED_NOTE } from './estimated-hours';

describe('estimated hours', () => {
  const series = [
    { name: 'A', type: 'column', data: [1, 2, 3], estimated: [false, true, false] },
    { name: 'B', type: 'column', data: [4, 5, 6], estimated: [false, false, false] },
    { name: 'baseline', type: 'spline', data: [7, 7, 7] },
  ];

  it('turns estimated hours into faded, dashed points and drops the flags', () => {
    const [a, b, base] = markEstimatedHours(series, ['#ff0000', '#00ff00']);
    expect(a.color).toBe('#ff0000');
    expect(a.data[0]).toBe(1);
    expect(a.data[1]).toEqual(jasmine.objectContaining({ y: 2, dashStyle: 'Dash', custom: { estimated: true } }));
    expect(a.data[1].color).toContain('rgba(255,0,0,0.35)');
    expect(a.estimated).toBeUndefined();
    expect(b).toEqual({ name: 'B', type: 'column', data: [4, 5, 6] });
    expect(base).toBe(series[2]);
  });

  it('adds the note only when an hour is estimated', () => {
    expect(hasEstimatedHours(series)).toBeTrue();
    expect(estimatedSubtitle(series).text).toBe(ESTIMATED_NOTE);
    expect(estimatedSubtitle([series[1]]).text).toBeUndefined();
    expect(markEstimatedHours(null)).toEqual([]);
  });
});
