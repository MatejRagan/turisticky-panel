import type { ModelDetail, ModelValueKey } from '../types/domain';

const ROWS: ReadonlyArray<{ key: ModelValueKey; label: string }> = [
  { key: 'temp_peak_min', label: 'Vrch min (°C)' },
  { key: 'temp_peak_max', label: 'Vrch max (°C)' },
  { key: 'temp_valley_min', label: 'Dolina min (°C)' },
  { key: 'temp_valley_max', label: 'Dolina max (°C)' },
  { key: 'wind_max', label: 'Vietor (km/h)' },
  { key: 'gust_max', label: 'Nárazy (km/h)' },
  { key: 'precip', label: 'Zrážky (mm)' },
  { key: 'snow', label: 'Nový sneh (cm)' },
  { key: 'cloud', label: 'Oblačnosť (%)' },
];

function format(value: number | null): string {
  return value === null ? '–' : value.toLocaleString('sk-SK', { maximumFractionDigits: 1 });
}

export function ModelDetailTable({ models }: { models: ModelDetail[] }) {
  if (models.length === 0) return <p>Detail modelov nie je dostupný.</p>;

  return (
    <details>
      <summary>Detail jednotlivých modelov</summary>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Veličina</th>
              {models.map((model) => (
                <th key={model.id} scope="col">
                  {model.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.label}</th>
                {models.map((model) => (
                  <td key={model.id}>{format(model.values[row.key])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
