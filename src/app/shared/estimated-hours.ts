// Same Highcharts build as the chart components (one copy in the bundle).
import Highcharts from 'highcharts/es-modules/masters/highcharts.src.js';

/**
 * Estimated hours on the hourly charts (feature F04).
 *
 * The hourly APIs (hourlySavingData/, submeteringHourlyData/, getSiteHourlyConsumptionData/)
 * send `estimated: boolean[24]` on each series: true where a consumption spike spread filled the hour
 * (HourlySiteReading.is_estimated). Those bars are drawn lighter with a dashed outline, and the
 * tooltip adds "(estimated)" (the charts' formatters read point.options.custom.estimated).
 */
export const ESTIMATED_NOTE = 'Lighter bars with a dashed outline: estimated hours (consumption spike spread)';

const SUBTITLE_STYLE = { color: '#c8c8c8', fontSize: '11px' };

/** Series with their estimated hours as lighter, dashed points; `estimated` is removed. */
export function markEstimatedHours(series: any[] | null | undefined, palette?: string[]): any[] {
  const colors: string[] = (palette?.length ? palette : (Highcharts.getOptions().colors as string[])) ?? [];
  return (series ?? []).map((s, index) => {
    if (!s || !Array.isArray(s.estimated)) return s;
    const { estimated, ...rest } = s;
    if (!estimated.some(Boolean) || !Array.isArray(rest.data)) return rest;
    // Fix the series colour (Highcharts would give series i colours[i]) so the faded bars match it.
    const color = rest.color ?? colors[index % Math.max(colors.length, 1)];
    const faded = color ? Highcharts.color(color).setOpacity(0.35).get('rgba') : undefined;
    return {
      ...rest,
      ...(color ? { color } : {}),
      data: rest.data.map((y: any, hour: number) => estimated[hour]
        ? { y: Number(y), color: faded, borderColor: '#ffffff', borderWidth: 1, dashStyle: 'Dash',
            custom: { estimated: true } }
        : y),
    };
  });
}

/** True when any series of an API response has an estimated hour. */
export function hasEstimatedHours(series: any[] | null | undefined): boolean {
  return (series ?? []).some(s => Array.isArray(s?.estimated) && s.estimated.some(Boolean));
}

/** Chart subtitle: the note when there are estimated hours, else none. */
export function estimatedSubtitle(series: any[] | null | undefined): { text?: string; style: object } {
  return { text: hasEstimatedHours(series) ? ESTIMATED_NOTE : undefined, style: SUBTITLE_STYLE };
}
