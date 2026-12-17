export const designSystem = {
  name: 'REST||ART Design Library',
  url: 'https://restart-designsystem.dk-i.cz/',
  sections: [
    { path: 'zaklady', title: 'Základy', description: 'Barvy, Poppins a ikony Lucide.' },
    { path: 'komponenty', title: 'Komponenty', description: 'Tlačítka, formuláře, štítky a ovládací prvky.' },
    { path: 'povrchy', title: 'Karty a panely', description: 'Povrchy, přehledy a obsahové karty.' },
    { path: 'sekce', title: 'Sekce webu', description: 'Hero, navigace, galerie a patička.' }
  ],
  colors: [
    { token: 'primary', label: 'Hlavní zelená' },
    { token: 'forest', label: 'Lesní zelená' },
    { token: 'gold', label: 'Zlatá' },
    { token: 'secondary', label: 'Mátová' },
    { token: 'accent', label: 'Krémová' },
    { token: 'background', label: 'Pozadí' }
  ]
} as const;
