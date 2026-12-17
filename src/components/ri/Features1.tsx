import { useId, type HTMLAttributes, type ReactNode } from 'react';
import { Accessibility, BookOpen, Component, Moon, Palette, Smartphone, type LucideIcon } from 'lucide-react';
import './features1.css';

export interface FeatureItem {
  title: string;
  description: string;
  icon: LucideIcon;
  value?: ReactNode;
}

export interface Features1Props extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode;
  highlight?: ReactNode;
  description?: ReactNode;
  items?: FeatureItem[];
  columns?: 2 | 3;
}

// Výchozí položky jsou ukázkový obsah designové knihovny.
const defaultItems: FeatureItem[] = [
  {
    title: 'Knihovna komponent',
    description: 'Přizpůsobitelné prvky rozhraní postavené na společném vizuálním jazyce a přístupnosti.',
    icon: Component
  },
  {
    title: 'Designové tokeny',
    description: 'Jednotné barvy, typografie a rozestupy pro konzistentní podobu celého rozhraní.',
    icon: Palette
  },
  {
    title: 'Na každé obrazovce',
    description: 'Přehledné rozložení na telefonu, tabletu i počítači.',
    icon: Smartphone
  },
  {
    title: 'Tmavý režim',
    description: 'Světlá i tmavá podoba se společnými barvami a čitelným kontrastem.',
    icon: Moon
  },
  {
    title: 'Přístupnost',
    description: 'Srozumitelná struktura a ohleduplnost k ovládání klávesnicí i omezenému pohybu.',
    icon: Accessibility
  },
  {
    title: 'Dokumentace',
    description: 'Ukázky, zdrojový kód a přehled vlastností pro snadné použití komponent.',
    icon: BookOpen
  }
];

export function Features1({
  title = 'Základ pro vaše rozhraní.',
  highlight = 'Od prvního prvku po celý systém.',
  description,
  items = defaultItems,
  columns = 3,
  className = '',
  ...props
}: Features1Props) {
  const headingId = useId();

  return (
    <section aria-labelledby={title === null ? undefined : headingId} className={`ri-features1 ${className}`} data-columns={columns} {...props}>
      {title !== null && (
        <h2 id={headingId} className={`ri-features1-title${description != null ? ' ri-features1-title--with-description' : ''}`}>
          {title}
          {highlight != null && <><br /><span className="ri-features1-highlight">{highlight}</span></>}
        </h2>
      )}
      {description != null && <p className="ri-features1-summary">{description}</p>}
      <div className="ri-features1-grid">
        {items.map((item, index) => {
          const Icon = item.icon;
          return (
            <article className="ri-features1-card" key={`${item.title}-${index}`}>
              <span className="ri-features1-icon" aria-hidden="true"><Icon size={16} /></span>
              {item.value != null && <strong className="ri-features1-value">{item.value}</strong>}
              <h3 className="ri-features1-card-title">{item.title}</h3>
              <p className="ri-features1-description">{item.description}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
