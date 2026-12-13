import { CircleHelp } from 'lucide-react';
import type { WeatherSnapshotRow } from '../../types/database';
import { CLOUD_SUMMARIES } from '../../services/presentationUtils';

const CLOUD_Y: Record<NonNullable<WeatherSnapshotRow['cloud_position']>, number> = {
  clear: 128,
  above_clouds: 91,
  in_clouds: 55,
  below_clouds: 22,
  uncertain: 68,
};

export function InversionProfileTile({ weather }: { weather: WeatherSnapshotRow | null }) {
  const position = weather?.cloud_position ?? 'uncertain';
  const uncertain = position === 'uncertain';
  const y = CLOUD_Y[position];
  const band = `M-10 ${y} C45 ${y - 11} 73 ${y + 10} 112 ${y} S184 ${y - 10} 222 ${y} S281 ${y + 9} 330 ${y - 2} V160 H-10Z`;

  return (
    <section className="glass-tile inversion-widget">
      <div className="tile-heading">
        <div>
          <small>ATMOSFÉRA</small>
          <h3>Inverzia a oblačnosť</h3>
        </div>
        <details className="help-popover">
          <summary aria-label="Čo je teplotná inverzia?"><CircleHelp size={18} /></summary>
          <p>
            Pri inverzii je vo vyššej vrstve vzduch teplejší než pod ním, preto sa hmla môže držať v dolinách.
            Porovnávame teploty vo výškových hladinách 925, 850 a 700 hPa s oblačnosťou a vlhkosťou modelov.
          </p>
        </details>
      </div>
      <svg
        className={`inversion-profile${uncertain ? ' is-uncertain' : ''}`}
        viewBox="0 0 320 150"
        role="img"
        aria-label={`${CLOUD_SUMMARIES[position]}; ${
          weather?.temp_inversion == null
            ? 'teplotná inverzia neurčená'
            : weather.temp_inversion
              ? 'teplotná inverzia pravdepodobná'
              : 'bez potvrdenej teplotnej inverzie'
        }`}
      >
        <defs>
          <clipPath id="inv-frame"><rect width="320" height="150" rx="13" /></clipPath>
          <linearGradient id="inv-sky" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--sky-top)" />
            <stop offset="1" stopColor="var(--sky-bottom)" />
          </linearGradient>
          <linearGradient id="mountain-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--mountain-highlight)" />
            <stop offset="1" stopColor="var(--mountain-fill)" />
          </linearGradient>
          <linearGradient id="inv-haze" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--haze)" stopOpacity="0" />
            <stop offset="1" stopColor="var(--haze)" stopOpacity="0.55" />
          </linearGradient>
          <radialGradient id="inv-sun" cx="0.84" cy="0.12" r="0.6">
            <stop offset="0" stopColor="#fff6dc" stopOpacity="0.85" />
            <stop offset="1" stopColor="#fff6dc" stopOpacity="0" />
          </radialGradient>
          {/* Rock surface texture: directional diffuse lighting on fractal noise multiplied into slope color. */}
          <filter id="inv-rock" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.045 0.11" numOctaves="3" seed="7" result="noise" />
            <feDiffuseLighting in="noise" surfaceScale="2.4" diffuseConstant="1.05" lightingColor="#ffffff" result="lit">
              <feDistantLight azimuth="235" elevation="48" />
            </feDiffuseLighting>
            <feComposite in="SourceGraphic" in2="lit" operator="arithmetic" k1="1.18" k2="0" k3="0" k4="0" result="shaded" />
            <feComposite in="shaded" in2="SourceAlpha" operator="in" />
          </filter>
          {/* Organic wispy cloud edges via fractal displacement + soft blur. */}
          <filter id="inv-cloud" x="-5%" y="-40%" width="110%" height="180%">
            <feTurbulence type="fractalNoise" baseFrequency="0.013 0.05" numOctaves="3" seed="3" result="warp" />
            <feDisplacementMap in="SourceGraphic" in2="warp" scale="15" xChannelSelector="R" yChannelSelector="G" result="shape" />
            <feGaussianBlur in="shape" stdDeviation="2.4" />
          </filter>
          <filter id="inv-far-blur"><feGaussianBlur stdDeviation="1.3" /></filter>
        </defs>

        <g clipPath="url(#inv-frame)">
          <rect width="320" height="150" fill="url(#inv-sky)" />
          <rect width="320" height="150" fill="url(#inv-sun)" />
          {/* Distant ridge with atmospheric perspective. */}
          <path d="M0 112 40 84 78 100 118 66 150 88 196 58 240 90 282 70 320 96V150H0Z" fill="var(--mountain-far)" opacity="0.7" filter="url(#inv-far-blur)" />
          <path d="M0 130 62 91 103 108 164 30 220 96 258 72 320 119V150H0Z" fill="url(#mountain-fill)" filter="url(#inv-rock)" />
          {/* Shaded east face (sun from left) and summit snow cap. */}
          <path d="M164 30 220 96 258 72 320 119V150H206L178 78Z" fill="#0c2340" opacity="0.24" />
          <path d="M153.5 44 164 30 176 44 170 41.5 165 47 160 42Z" fill="#fff" opacity="0.92" />
          {!uncertain && (
            <>
              <path d={band} transform="translate(0 -6)" fill="var(--cloud-band)" opacity="0.52" filter="url(#inv-cloud)" />
              <path d={band} fill="var(--cloud-band)" opacity="0.88" filter="url(#inv-cloud)" />
            </>
          )}
          {uncertain && (
            <path
              d="M12 67 C69 48 93 86 143 66 S225 48 308 71"
              fill="none"
              stroke="#fff"
              strokeWidth="11"
              strokeDasharray="3 12"
              strokeLinecap="round"
              opacity="0.7"
            />
          )}
          <rect y="96" width="320" height="54" fill="url(#inv-haze)" />
        </g>
        <circle cx="164" cy="30" r="5" fill="var(--accent)" stroke="#fff" strokeWidth="2.5" />
        <text x="172" y="22" className="profile-label">VRCHOL</text>
        <text x="9" y="143" className="profile-label">DOLINA</text>
      </svg>
      <div className="profile-caption">
        <strong>{CLOUD_SUMMARIES[position]}</strong>
        <span>
          {uncertain
            ? 'Poloha oblačnosti nie je istá'
            : weather?.temp_inversion
              ? 'Pravdepodobná teplotná inverzia'
              : 'Bez potvrdenej teplotnej inverzie'}
        </span>
      </div>
    </section>
  );
}
