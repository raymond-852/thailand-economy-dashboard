import type * as echarts from 'echarts';

function slugifyFilename(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'chart'
  );
}

/** Export a crisp 2x retina PNG image from any mounted ECharts instance. */
export function downloadChartPng(
  chart: echarts.ECharts | null,
  title: string,
  filenamePrefix = 'thailand-economy'
): void {
  if (!chart) return;
  const url = chart.getDataURL({
    type: 'png',
    pixelRatio: 2,
    backgroundColor: '#ffffff',
  });
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}-${slugifyFilename(title)}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function escapeCsvCell(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Export visible chart observations to a UTF-8 CSV file. */
export function downloadCsv(
  headers: string[],
  rows: (string | number | null | undefined)[][],
  title: string,
  filenamePrefix = 'thailand-economy'
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}-${slugifyFilename(title)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
