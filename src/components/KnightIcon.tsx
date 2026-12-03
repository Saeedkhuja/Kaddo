export function NightKnightEmblem({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Subtle Crescent Moon */}
      <path
        d="M41.5 11.5C32.2 12.8 25 20.8 25 30.5c0 10.6 8.6 19.2 19.2 19.2 4.4 0 8.5-1.5 11.8-4-2.8 6.8-9.5 11.6-17.3 11.6-10.3 0-18.7-8.4-18.7-18.7 0-9.9 7.8-18 17.6-18.6 1.3-.1 2.6 0 3.9.2z"
        fill="currentColor"
        opacity="0.32"
      />
      {/* Clean Geometric Knight Shield & Crest */}
      <path
        d="M32 10l18 8v15c0 12.2-7.5 21.8-18 26-10.5-4.2-18-13.8-18-26V18l18-8z"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <path
        d="M22.5 29h19M32 19.5v26.5"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
