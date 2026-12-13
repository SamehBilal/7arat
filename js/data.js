// ─────────────────────────────────────────────────────────────
//  7arat · حارات — the map of the city.
//
//  Each category is a street (حارة). The keyboard has 6 rows of keys,
//  so there is room for up to 5 streets (the gaps between the rows).
//  Each app becomes a lit building with a neon sign on its street.
//
//  The apps below are PLACEHOLDERS: swap in your real apps
//  (name, Arabic name, description, link, platforms).
// ─────────────────────────────────────────────────────────────

export const CATEGORIES = [
  {
    id: 'science',
    en: 'Science',
    ar: 'حارة العلوم',
    color: '#4cc9f0',
    blurb: 'Curiosity, experiments and the night sky.',
    blurbAr: 'فضول وتجارب وسماء الليل',
    apps: [
      { name: 'Star Map', ar: 'خريطة النجوم', desc: 'Point your phone at the sky and learn what you are looking at.', url: '#', platforms: ['Android', 'iOS'] },
      { name: 'Periodic', ar: 'الجدول الدوري', desc: 'An illustrated periodic table with a story for every element.', url: '#', platforms: ['Web'] },
      { name: 'Lab Notes', ar: 'مذكرات المعمل', desc: 'Small experiments you can run at home, step by step.', url: '#', platforms: ['Android'] },
    ],
  },
  {
    id: 'islam',
    en: 'Islam',
    ar: 'حارة الإسلاميات',
    color: '#3fd0a4',
    blurb: 'Prayer, Quran and remembrance, every day.',
    blurbAr: 'صلاة وقرآن وذكر كل يوم',
    apps: [
      { name: 'Prayer Times', ar: 'مواقيت الصلاة', desc: 'Accurate prayer times and a gentle adhan, wherever you are.', url: '#', platforms: ['Android', 'iOS'] },
      { name: 'Qibla', ar: 'القبلة', desc: 'A calm, simple compass that points to the Kaaba.', url: '#', platforms: ['Android'] },
      { name: 'Adhkar', ar: 'أذكار', desc: 'Morning and evening adhkar with a counter and reminders.', url: '#', platforms: ['Android', 'iOS'] },
      { name: 'Mushaf', ar: 'مصحف', desc: 'Read and listen to the Quran with tafsir.', url: '#', platforms: ['Web'] },
    ],
  },
  {
    id: 'learning',
    en: 'Learning',
    ar: 'حارة التعليم',
    color: '#ffd400',
    blurb: 'Tools for kids, students and the forever curious.',
    blurbAr: 'للأطفال والطلاب وكل فضولي',
    apps: [
      { name: 'Huroof', ar: 'حروف', desc: 'Arabic letters for kids, traced with a finger.', url: '#', platforms: ['Android', 'iOS'] },
      { name: 'Flashcards', ar: 'بطاقات', desc: 'Spaced-repetition flashcards for anything you study.', url: '#', platforms: ['Web'] },
      { name: 'Quiz Night', ar: 'مسابقة', desc: 'Make a quiz and play it with friends in the same room.', url: '#', platforms: ['Web'] },
    ],
  },
  {
    id: 'tools',
    en: 'Tools',
    ar: 'حارة الأدوات',
    color: '#ff6b5e',
    blurb: 'Small utilities that do one thing well.',
    blurbAr: 'أدوات صغيرة تتقن شيئاً واحداً',
    apps: [
      { name: 'Converter', ar: 'محوّل', desc: 'Units, currencies and Hijri ↔ Gregorian dates.', url: '#', platforms: ['Android'] },
      { name: 'Notes', ar: 'ملاحظات', desc: 'Fast, offline notes that sync when you want them to.', url: '#', platforms: ['Android', 'iOS', 'Web'] },
      { name: 'Focus', ar: 'تركيز', desc: 'A focus timer with soft rain sounds.', url: '#', platforms: ['Web'] },
    ],
  },
  {
    id: 'fun',
    en: 'Fun',
    ar: 'حارة الترفيه',
    color: '#c77dff',
    blurb: 'Games and toys for the end of a long day.',
    blurbAr: 'ألعاب وتسلية لنهاية يوم طويل',
    apps: [
      { name: 'Fawazeer', ar: 'فوازير', desc: 'Ramadan riddles, one every night.', url: '#', platforms: ['Android', 'iOS'] },
      { name: 'Doodle', ar: 'شخبطة', desc: 'Draw together, guess together.', url: '#', platforms: ['Web'] },
      { name: 'Puzzles', ar: 'ألغاز', desc: 'Hand-made logic puzzles, in Arabic.', url: '#', platforms: ['Android'] },
    ],
  },
];
