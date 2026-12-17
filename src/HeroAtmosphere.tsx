import { useEffect, useRef, useState } from 'react';
import { Background } from '@once-ui-system/core/components/Background';
import { LayoutProvider } from '@once-ui-system/core/contexts';
import './hero-atmosphere.css';

const smokeUrl = '/videos/once-ui-smoke.mp4';

export function HeroAtmosphere() {
  const smokeRef = useRef<HTMLVideoElement>(null);
  const [smokePlaying, setSmokePlaying] = useState(false);

  useEffect(() => {
    const video = smokeRef.current;
    if (!video) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let inView = !('IntersectionObserver' in window);

    const syncPlayback = () => {
      if (reducedMotion.matches || document.hidden || !inView) {
        video.pause();
        return;
      }

      if (!video.paused || video.ended || video.error) return;
      if (!video.hasAttribute('src')) video.src = smokeUrl;
      // The static layers remain visible if playback is blocked.
      void video.play().catch(() => {});
    };

    const observer = 'IntersectionObserver' in window
      ? new IntersectionObserver(([entry]) => {
          inView = entry.intersectionRatio >= 0.2;
          syncPlayback();
        }, { threshold: 0.2 })
      : null;

    observer?.observe(video);
    reducedMotion.addEventListener('change', syncPlayback);
    document.addEventListener('visibilitychange', syncPlayback);
    syncPlayback();

    return () => {
      observer?.disconnect();
      reducedMotion.removeEventListener('change', syncPlayback);
      document.removeEventListener('visibilitychange', syncPlayback);
      video.pause();
    };
  }, []);

  return (
    <div className="hero-atmosphere" aria-hidden="true">
      <div className="hero-atmosphere-glow">
        <LayoutProvider>
          <Background
            className="hero-atmosphere-layer"
            grid={{
              display: true,
              width: '1rem',
              height: '1rem',
              color: 'rgba(185, 251, 208, 0.2)'
            }}
            mask={{ x: 42, y: 53, radius: 58 }}
          />
          <Background
            className="hero-atmosphere-layer"
            gradient={{
              display: true,
              x: 33,
              y: 80,
              width: 58,
              height: 64,
              colorStart: 'rgba(26, 147, 91, 0.42)',
              colorEnd: 'transparent'
            }}
          />
          <Background
            className="hero-atmosphere-layer"
            gradient={{
              display: true,
              x: 54,
              y: 100,
              width: 75,
              height: 60,
              colorStart: 'rgba(106, 218, 158, 0.28)',
              colorEnd: 'transparent'
            }}
          />
        </LayoutProvider>
      </div>
      <video
        ref={smokeRef}
        className="hero-atmosphere-smoke"
        data-playing={smokePlaying || undefined}
        muted
        playsInline
        preload="none"
        onPlaying={() => setSmokePlaying(true)}
        onPause={() => setSmokePlaying(false)}
        onEnded={() => setSmokePlaying(false)}
        onError={() => setSmokePlaying(false)}
      />
    </div>
  );
}
