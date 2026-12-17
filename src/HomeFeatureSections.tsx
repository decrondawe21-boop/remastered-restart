import type { CSSProperties, ReactNode } from 'react';
import { Features1, ParticleMorph, type FeatureItem } from './components/ri';
import type { ApiHomepageContentItem } from './api';
import { economyIconOptions, getHomepageFeatures } from './homepageFeatures';
import './home-feature-sections.css';

type HomeFeatureSectionProps = {
  section: 'text' | 'economy' | 'partners';
  children?: ReactNode;
  records?: ApiHomepageContentItem[];
};

export default function HomeFeatureSection({ section, children, records = [] }: HomeFeatureSectionProps) {
  const features = getHomepageFeatures(records);
  if (section === 'economy') {
    if (!features.economy.enabled) return null;
    const economyCards: FeatureItem[] = features.economy.cards.map((item) => ({
      value: item.value,
      title: item.title,
      description: item.description,
      icon: economyIconOptions.find((option) => option.value === item.icon)?.icon ?? economyIconOptions[0].icon
    }));
    return (
      <section id="ekonomika-druhe-sance" className="home-proposal-section home-proposal-economy">
        {children}
        <Features1
          className="home-proposal-features"
          aria-label="Ekonomika druhé šance – přehled"
          title={null}
          highlight={null}
          items={economyCards}
        />
      </section>
    );
  }

  if (section === 'partners') {
    if (!features.heart.enabled) return null;
    const config = features.heart;
    return (
      <section id="partnerstvi" className="home-proposal-section home-proposal-partners">
        <div className="home-proposal-layout">
          <div className="home-proposal-copy">{children}</div>
          <div
            className="home-proposal-visual home-proposal-heart"
            data-custom-height={config.height !== null || undefined}
            style={config.height === null ? undefined : { '--home-particle-height': `${config.height}px` } as CSSProperties}
          >
            <ParticleMorph
              key={`${config.word}:${config.appearance}`}
              presentation
              pulse={config.pulse}
              initialSettings={{ word: config.word, mode: 'shape', shape: 'heart', playing: false, appearance: config.appearance }}
            />
          </div>
        </div>
      </section>
    );
  }

  if (!features.text.enabled) return null;
  const config = features.text;
  return (
    <section id="druha-sance" className="home-proposal-section home-proposal-text">
      <div className="home-proposal-layout">
        <div className="home-proposal-copy">{children}</div>
        <div
          className="home-proposal-visual home-proposal-word"
          data-custom-height={config.height !== null || undefined}
          style={config.height === null ? undefined : { '--home-particle-height': `${config.height}px` } as CSSProperties}
        >
          <ParticleMorph
            key={`${config.word}:${config.appearance}`}
            presentation
            pulse={config.pulse}
            initialSettings={{ word: config.word, mode: 'word', shape: 'circle', playing: false, appearance: config.appearance }}
          />
        </div>
      </div>
    </section>
  );
}
