import { useState } from 'react';
import { useAmbientArt } from '../lib/ambient-art';

/**
 * Light behind every page: the last cover, blurred until only its colours are left, and a
 * faint screentone. It is what the glass of the panels has to bend.
 */
export function Ambient() {
  const image = useAmbientArt((state) => state.image);
  return (
    <div aria-hidden="true" className="ambient">
      {image && <AmbientImage key={image} src={image} />}
    </div>
  );
}

function AmbientImage({ src }: { src: string }) {
  const [loaded, setLoaded] = useState(false);
  return <img src={src} alt="" onLoad={() => setLoaded(true)} className={loaded ? 'opacity-100' : 'opacity-0'} />;
}
