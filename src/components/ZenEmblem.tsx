interface ZenEmblemProps {
  className?: string;
}

export function ZenEmblem({ className = 'w-6 h-6' }: ZenEmblemProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Ensō circle */}
      <circle
        cx="32"
        cy="32"
        r="22"
        stroke="currentColor"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeDasharray="118 24"
        transform="rotate(-30 32 32)"
      />
      {/* Bamboo stem & dual leaves */}
      <path
        d="M32 45V24"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M32 33C24.5 33 21 27.5 21 21C27.5 21 32 25.5 32 33Z"
        fill="currentColor"
        fillOpacity="0.9"
      />
      <path
        d="M32 28C39 28 43 23 43 17.5C36.5 17.5 32 21.5 32 28Z"
        fill="#E0A458"
      />
    </svg>
  );
}
