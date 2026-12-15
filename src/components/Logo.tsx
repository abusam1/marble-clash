import { marbleImg } from './Avatar';
import logoUrl from '../assets/logo.webp';

/** Original game identity: the "MARBLE CLASH" logo image (rendered by tools/logo.ts). */
export function Logo({ small = false }: { small?: boolean }) {
  if (small) {
    return (
      <>
        <img src={marbleImg(1)} alt="" />
        <span>MARBLE CLASH</span>
      </>
    );
  }
  return (
    <div className="logo">
      <img className="logo-img" src={logoUrl} alt="Marble Clash" width={1400} height={760} />
      <div className="tag">Match marbles. Clear your board. Bury your rival.</div>
    </div>
  );
}
