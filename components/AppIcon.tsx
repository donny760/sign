export default function AppIcon({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      xmlns="http://www.w3.org/2000/svg"
      style={{ flexShrink: 0, display: 'inline-block', verticalAlign: 'middle' }}
      aria-hidden="true"
    >
      <path d="M15 5 H62 L85 28 V92 Q85 95 82 95 H18 Q15 95 15 92 Z" fill="#1b3a6b" />
      <path d="M18 8 H61 L82 29 V89 Q82 91 80 91 H20 Q18 91 18 89 Z" fill="#f0ede8" />
      <path d="M61 8 L82 29 H61 Z" fill="#c8d5e8" />
      <rect x="25" y="40" width="42" height="4" rx="2" fill="#1b3a6b" opacity="0.35" />
      <rect x="25" y="50" width="42" height="4" rx="2" fill="#1b3a6b" opacity="0.35" />
      <rect x="25" y="60" width="28" height="4" rx="2" fill="#1b3a6b" opacity="0.35" />
      <path d="M24 76 Q32 70 40 75 Q48 80 56 75 Q60 73 64 76" stroke="#b5892a" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
