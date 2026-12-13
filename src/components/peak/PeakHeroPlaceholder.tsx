/** Fallback mountain scene when a peak has no hero photo: layered twilight ridges, valley mist, and rock texture. */
export function PeakHeroPlaceholder() {
  return (
    <div className="hero-placeholder" aria-hidden="true">
      <svg viewBox="0 0 1200 520" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="ph-sky" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#5f95cf" />
            <stop offset="0.55" stopColor="#a9cdee" />
            <stop offset="1" stopColor="#efe3cf" />
          </linearGradient>
          <radialGradient id="ph-sun" cx="0.8" cy="0.5" r="0.45">
            <stop offset="0" stopColor="#fff2cf" stopOpacity="0.95" />
            <stop offset="0.35" stopColor="#ffe3a8" stopOpacity="0.45" />
            <stop offset="1" stopColor="#ffe3a8" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="ph-far" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#b9cfe4" />
            <stop offset="1" stopColor="#d9e5ef" />
          </linearGradient>
          <linearGradient id="ph-mid" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#8aa6c0" />
            <stop offset="0.6" stopColor="#5f7f9c" />
            <stop offset="1" stopColor="#7f9db5" />
          </linearGradient>
          <linearGradient id="ph-near" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#3d5a6b" />
            <stop offset="1" stopColor="#1f3446" />
          </linearGradient>
          <linearGradient id="ph-mist" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#f5f9fd" stopOpacity="0" />
            <stop offset="0.6" stopColor="#f5f9fd" stopOpacity="0.55" />
            <stop offset="1" stopColor="#f5f9fd" stopOpacity="0" />
          </linearGradient>
          <filter id="ph-rock" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.02 0.05" numOctaves="4" seed="11" result="noise" />
            <feDiffuseLighting in="noise" surfaceScale="3.2" diffuseConstant="1.05" lightingColor="#ffffff" result="lit">
              <feDistantLight azimuth="240" elevation="42" />
            </feDiffuseLighting>
            <feComposite in="SourceGraphic" in2="lit" operator="arithmetic" k1="1.22" k2="0" k3="0" k4="0" result="shaded" />
            <feComposite in="shaded" in2="SourceAlpha" operator="in" />
          </filter>
          <filter id="ph-soft"><feGaussianBlur stdDeviation="2.2" /></filter>
          <filter id="ph-fog" x="-5%" y="-50%" width="110%" height="200%">
            <feTurbulence type="fractalNoise" baseFrequency="0.006 0.03" numOctaves="3" seed="5" result="warp" />
            <feDisplacementMap in="SourceGraphic" in2="warp" scale="46" xChannelSelector="R" yChannelSelector="G" result="shape" />
            <feGaussianBlur in="shape" stdDeviation="9" />
          </filter>
        </defs>
        <rect width="1200" height="520" fill="url(#ph-sky)" />
        <rect width="1200" height="520" fill="url(#ph-sun)" />
        <path
          d="M0 330 60 300 120 318 190 262 245 290 310 236 372 270 430 248 505 205 560 240 610 226 690 280 760 250 830 300 905 268 980 310 1060 280 1130 305 1200 290V520H0Z"
          fill="url(#ph-far)"
          filter="url(#ph-soft)"
          opacity="0.9"
        />
        <rect x="-40" y="300" width="1280" height="80" fill="url(#ph-mist)" filter="url(#ph-fog)" opacity="0.8" />
        <path
          d="M0 400 90 372 170 392 260 300 305 322 350 262 392 296 430 188 458 214 480 170 520 230 560 212 640 330 700 300 780 362 860 330 940 382 1040 350 1120 380 1200 368V520H0Z"
          fill="url(#ph-mid)"
          filter="url(#ph-rock)"
        />
        <path d="M480 170 458 214 430 188 441 207 452 219 468 205 480 222 492 201 520 230 503 197Z" fill="#fff" opacity="0.9" />
        <path d="M480 170 520 230 560 212 640 330 700 300 640 392 540 360Z" fill="#0c2340" opacity="0.16" />
        <rect x="-40" y="360" width="1280" height="100" fill="url(#ph-mist)" filter="url(#ph-fog)" />
        <path
          d="M0 462 120 430 230 452 340 418 470 450 590 426 720 456 850 424 980 452 1100 430 1200 446V520H0Z"
          fill="url(#ph-near)"
          filter="url(#ph-rock)"
        />
        <rect width="1200" height="520" fill="#fff" opacity="0.02" />
      </svg>
    </div>
  );
}
