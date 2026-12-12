import { useCallback, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { PeakRow, SurfaceCondition } from '../types/database';
import { useAsync } from '../hooks/useAsync';
import { evaluatePhotoAge } from '../services/photoAgeService';
import { getPhotoReportsForPeak, uploadTerrainPhoto } from '../services/photoReportsService';
import { toLocalIsoDate } from '../services/dateUtils';
import { AsyncContent } from './AsyncContent';

const SURFACES: { value: SurfaceCondition; label: string }[] = [
  { value: 'dry', label: 'Sucho' },
  { value: 'mud', label: 'Blato' },
  { value: 'snow_patches', label: 'Miestami sneh' },
  { value: 'continuous_snow', label: 'Súvislý sneh' },
  { value: 'ice', label: 'Ľad' },
  { value: 'mixed', label: 'Zmiešaný terén' },
];

const REPORT_TAGS = ['sneh', 'ľad', 'blato', 'nutné mačky', 'sucho', 'silný vietor', 'návleky', 'palice'];

export function PhotoReportsSection({ peak, onUploaded }: { peak: PeakRow; onUploaded?: () => void }) {
  const load = useCallback(() => getPhotoReportsForPeak(peak.id), [peak.id]);
  const { state, reload } = useAsync(load);
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [surface, setSurface] = useState<SurfaceCondition>('mixed');
  const [gear, setGear] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [author, setAuthor] = useState('');
  const [takenAt, setTakenAt] = useState(() => toLocalIsoDate(new Date()));
  const [honeypot, setHoneypot] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [lightboxId, setLightboxId] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (honeypot) {
      setMessage('Hlásenie bolo odoslané. Ďakujeme.');
      return;
    }
    if (!file) {
      setError('Vyber fotografiu.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await uploadTerrainPhoto({
        peak_id: peak.id,
        file,
        takenAtFallback: takenAt,
        surface_condition: surface,
        recommended_gear: gear,
        note: note.trim() || null,
        author_name: author.trim() || 'Turista',
      });
      setMessage('Fotoreport bol pridaný. Ďakujeme za aktuálne hlásenie.');
      setFile(null);
      setFileInputKey((key) => key + 1);
      setNote('');
      setAuthor('');
      setGear([]);
      reload();
      onUploaded?.();
    } catch (uploadError: unknown) {
      setError(uploadError instanceof Error ? uploadError.message : 'Fotoreport sa nepodarilo odoslať.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="photo-reports-heading" className="photo-reports">
      <h3 id="photo-reports-heading">Fotoreporty z terénu</h3>
      <AsyncContent state={state} onRetry={reload}>
        {(reports) => {
          const currentMonth = toLocalIsoDate(new Date()).slice(5, 7);
          const latest = reports[0];
          const latestAgeDays = latest ? evaluatePhotoAge(latest.taken_at_exact ?? latest.taken_at).ageDays : null;
          const showArchive = latestAgeDays !== null && latestAgeDays > 14;
          const archive = showArchive
            ? reports.filter((report) => report.taken_at.slice(5, 7) === currentMonth)
            : [];
          const displayed = showArchive && archive.length > 0 ? archive : reports;

          return (
            <>
              {displayed.length === 0 ? <p>K tomuto vrchu zatiaľ nemáme fotoreport.</p> : (
                <div className="photo-carousel">
                  {showArchive && archive.length > 0 && <p className="archive-warning">Archívna fotografia z rovnakého mesiaca. Aktuálne podmienky sa mohli zmeniť.</p>}
                  {showArchive && archive.length === 0 && <p className="archive-warning">Najnovšia fotografia je staršia ako 14 dní. Aktuálne podmienky sa mohli zmeniť.</p>}
                  {displayed.map((report) => {
                    const age = evaluatePhotoAge(report.taken_at_exact ?? report.taken_at);
                    return (
                      <button type="button" key={report.id} className={`photo-card${age.freshness === 'archived' ? ' photo-archived' : ''}`} onClick={() => setLightboxId(report.id)} aria-label={`Otvoriť fotoreport ${report.taken_at}`}>
                        <img src={report.image_url} alt={`Terén pri vrchu ${peak.name}: ${SURFACES.find((option) => option.value === report.surface_condition)?.label ?? report.surface_condition}`} loading="lazy" />
                        <span><strong>{SURFACES.find((option) => option.value === report.surface_condition)?.label ?? report.surface_condition}</strong><small>{report.taken_at} · {age.label}</small></span>
                      </button>
                    );
                  })}
                </div>
              )}
              <button type="button" className="add-photo-button" aria-expanded={formOpen} onClick={() => setFormOpen((open) => !open)}>{formOpen ? 'Zavrieť formulár' : '+ Pridať fotoreport'}</button>
              {formOpen && <form className="photo-form" onSubmit={(event) => void submit(event)}>
                <h4>Pridať fotoreport</h4>
                <small>Ak fotografia obsahuje EXIF, uložíme k fotoreportu aj dátum a GPS polohu záberu.</small>
                <label>
                  Fotografia (WebP/JPEG, do 2 MB po kompresii)
                  <input key={fileInputKey} type="file" accept="image/*" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
                </label>
                <label>
                  Dátum fotenia
                  <input type="date" value={takenAt} onChange={(event) => setTakenAt(event.target.value)} required />
                </label>
                <label>
                  Stav povrchu
                  <select value={surface} onChange={(event) => setSurface(event.target.value as SurfaceCondition)}>
                    {SURFACES.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
                  </select>
                </label>
                <fieldset>
                  <legend>Rýchle označenia podmienok a výbavy</legend>
                  {REPORT_TAGS.map((tag) => (
                    <label className="inline-choice" key={tag}>
                      <input
                        type="checkbox"
                        checked={gear.includes(tag)}
                        onChange={(event) => setGear((current) => event.target.checked ? [...current, tag] : current.filter((value) => value !== tag))}
                      />
                      {tag}
                    </label>
                  ))}
                </fieldset>
                <label>
                  Poznámka
                  <textarea maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} rows={2} />
                </label>
                <label>
                  Meno (nepovinné)
                  <input maxLength={80} value={author} onChange={(event) => setAuthor(event.target.value)} />
                </label>
                <label className="honeypot" aria-hidden="true" tabIndex={-1}>
                  Nechaj toto pole prázdne
                  <input name="website" autoComplete="off" tabIndex={-1} value={honeypot} onChange={(event) => setHoneypot(event.target.value)} />
                </label>
                {error && <p role="alert">{error}</p>}
                {message && <p role="status">{message}</p>}
                <button type="submit" disabled={busy}>{busy ? 'Nahrávam…' : 'Odoslať fotoreport'}</button>
              </form>}
              {lightboxId && (() => {
                const report = displayed.find((item) => item.id === lightboxId);
                if (!report) return null;
                const age = evaluatePhotoAge(report.taken_at_exact ?? report.taken_at);
                return <div className="photo-lightbox" role="dialog" aria-modal="true" aria-label="Detail fotoreportu" onClick={() => setLightboxId(null)}>
                  <button type="button" className="lightbox-close" aria-label="Zavrieť fotografiu" onClick={() => setLightboxId(null)}><X size={21}/></button>
                  <figure onClick={(event) => event.stopPropagation()}><img src={report.image_url} alt={`Terén pri vrchu ${peak.name}`} /><figcaption><strong>{report.taken_at} · {age.label}</strong><span>{SURFACES.find((option) => option.value === report.surface_condition)?.label ?? report.surface_condition}</span>{report.note && <p>{report.note}</p>}{report.recommended_gear.length > 0 && <small>Označenia: {report.recommended_gear.join(', ')}</small>}</figcaption></figure>
                </div>;
              })()}
            </>
          );
        }}
      </AsyncContent>
    </section>
  );
}
