/** Marque GesFi : un G dont la barre « solde les comptes », suivi du nom. */
export default function Logo({ className = '' }) {
  return (
    <p className={`logo ${className}`}>
      <svg viewBox="0 0 512 512" width="30" height="30" aria-hidden="true">
        <rect width="512" height="512" rx="120" fill="#0b3b33" />
        <g fill="none" strokeWidth="56" strokeLinecap="round" strokeLinejoin="round">
          <path d="M345 171A122 122 0 1 0 378 256" stroke="#f2f6f4" />
          <path d="M378 256H266" stroke="#7fe0c3" />
        </g>
      </svg>
      <span>Ges<b>Fi</b></span>
    </p>
  );
}
