/** Sun and hills behind the public pages (decoration only). */
export default function Scenery() {
  return (
    <div className="scenery" aria-hidden="true">
      <div className="sun-orb" />
      <svg className="hills" viewBox="0 0 1200 175" preserveAspectRatio="none">
        <path d="M0 80Q320 0 660 72T1200 44V175H0Z" fill="#bae49b" />
        <path d="M0 124Q390 56 780 118T1200 96V175H0Z" fill="#7dc65f" />
      </svg>
    </div>
  );
}
