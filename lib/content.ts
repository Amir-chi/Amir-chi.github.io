// All portfolio text in one place. Zone positions live in lib/map.ts.
export type Project = {
  id: string; title: string; tagline: string; color: string;
  description: string; tech: string[]; links: { label: string; href: string }[];
  highlights: string[]; images: { src: string; alt: string }[];
  status?: string; // e.g. 'Not released': shown as a badge next to the title
};

const ALL: Project[] = [
  {
    id: 'radar', title: 'RADAR', tagline: 'Trading journal that fills itself', color: '#7b8cff',
    description: 'A trading journal and analytics platform. A MetaTrader 5 expert advisor records every trade automatically; the web app turns them into dashboards, reports, a self-review score and an AI analyst. Bilingual EN/FA.',
    tech: ['Django', 'PostgreSQL', 'MQL5', 'Chart.js', 'Docker', 'Telegram bot'],
    links: [{ label: 'Live', href: 'https://radar.hinovest.com' }, { label: 'Docs', href: 'https://radar-docs.hinovest.com' }],
    highlights: ['240 users in its first month after release, 5,849 trades logged', 'Logs every MetaTrader 5 trade automatically', 'Profit & loss, win rate, drawdown, self-review score and an AI analyst'],
    images: [{ src: '/projects/radar-1.jpg', alt: 'RADAR landing page: smart trading journal' }, { src: '/projects/radar-2.jpg', alt: 'RADAR homepage with automatic trade logging' }],
  },
  {
    id: 'plate', title: 'Plate Reader', tagline: 'Persian licence-plate recognition', color: '#ffb000',
    description: 'Two-stage Iranian plate recognition: a YOLO detector crops the plate, a YOLOv8-nano character model reads it. 86.9% exact full-plate match on 995 test crops. Ships as a fully offline Android app (NCNN, Vulkan).',
    tech: ['Python', 'YOLOv8', 'OpenCV', 'PyTorch', 'Android', 'NCNN'],
    links: [{ label: 'GitHub', href: 'https://github.com/Amir-chi/Iranian-Plate-Recognition-Model' }],
    highlights: ['88.5% mAP@50 plate detection, 86.9% exact full-plate reads', 'Two-stage YOLO: plate detector + character reader, trained from converted XML labels', 'Runs fully offline on Android (NCNN, Vulkan)'],
    images: [{ src: '/projects/plate-1.jpg', alt: 'A real Iranian plate with each character detected and read' }],
  },
  {
    id: 'dungeon', title: 'Dungeon', tagline: 'Learn by doing exercises', color: '#0f9c8f',
    description: 'A Persian course platform built around exercises: teachers design sessions, locked multi-step series and exams; mentors grade with rubrics; students climb a points leaderboard.',
    tech: ['Node.js', 'Vanilla JS SPA', 'Docker', 'nginx'],
    links: [{ label: 'Live', href: 'https://dungeon.hinovest.com' }],
    highlights: ['Locked multi-step series and timed exams', 'Mentors grade with rubrics', 'Points leaderboard for students'],
    images: [{ src: '/projects/dungeon-1.jpg', alt: 'Dungeon home page' }],
  },
  {
    id: 'smarthome', title: 'Smart Home', tagline: 'ESP32 + AI home control', color: '#d9a465',
    description: 'ESP32 hardware connected to a Django/WebSocket server on Liara Cloud: AI natural-language commands, voice and hand-gesture control (MediaPipe), and a Telegram bot that takes photos from the board camera.',
    tech: ['ESP32', 'C++', 'Django Channels', 'WebSockets', 'MediaPipe', 'Telegram bot'],
    links: [{ label: 'GitHub', href: 'https://github.com/Amir-chi/Smart-Home-ESP32' }],
    highlights: ['Natural-language, voice and hand-gesture control', 'Telegram bot that snaps photos from the board camera', 'Ping-pong keep-alive and queued commands, so no instruction is lost'],
    images: [{ src: '/projects/smarthome-1.jpg', alt: 'ESP32-CAM board driving the web dashboard lamps' }, { src: '/projects/smarthome-2.jpg', alt: 'The real ESP32-CAM board next to the live dashboard' }],
  },
  {
    id: 'kiosk', title: 'Campus Kiosk', tagline: 'University of Isfahan info kiosk', color: '#3d8bb8', status: 'Not released',
    description: 'A locked-down information kiosk: staff and department search, live class schedules, academic calendar, campus map with routing and QR hand-off, and a Gemini assistant with an offline fallback.',
    tech: ['FastAPI', 'SQLite', 'Leaflet', 'Gemini', 'Debian kiosk'],
    links: [],
    highlights: ['Staff search, live class schedules, academic calendar', 'Campus map with routing and QR hand-off', 'Gemini assistant with an offline fallback'],
    images: [{ src: '/projects/kiosk-1.jpg', alt: 'Kiosk home screen: search, voice input and quick actions' }, { src: '/projects/kiosk-2.jpg', alt: 'Kiosk assistant answering about the university' }, { src: '/projects/kiosk-3.jpg', alt: 'University of Isfahan building' }],
  },
  {
    id: 'more', title: 'More on GitHub', tagline: 'Systems & networking', color: '#c9c3d6',
    description: 'A graph-based social network in C++/Qt with friend recommendations, a BitTorrent client (bencoding, multi-threaded peers), a WHOIS client over TCP 43, and PineChart (candlestick replay and paper trading).',
    tech: ['C++', 'Qt', 'Python', 'Sockets', 'JavaScript'],
    links: [{ label: 'GitHub', href: 'https://github.com/Amir-chi' }],
    highlights: ['Social Network System: C++/Qt, auth and friend recommendations from common followers', 'BitTorrent client from scratch: bencoding, multi-threaded peers', 'WHOIS client (Tkinter, TCP 43) and PineChart paper trading'],
    images: [],
  },
];

// six project zones on the island; 'More on GitHub' is shown once as a bonus card after the tour
export const PROJECTS = ALL.filter((p) => p.id !== 'more');
export const MORE = ALL.find((p) => p.id === 'more')!;

export type Job = { role: string; org: string; when: string; points: string[]; link?: { label: string; href: string } };
export type Trophy = { pos?: number; event: string; where: string; when?: string };

export const ABOUT = {
  name: 'Amirreza Chami',
  role: 'AI Product Builder @ Hinovest · Computer Engineering student',
  bio: 'Software developer and Computer Engineering student at the University of Isfahan. I build Django apps, wire ESP32 devices to the web and train computer-vision models, and I love C++ and automating daily life with code.',
  experience: [
    { role: 'AI Product Builder', org: 'Hinovest', when: 'Jun 2026 – Present', link: { label: 'radar.hinovest.com', href: 'https://radar.hinovest.com' }, points: [
      'Built RADAR, a Persian/English trading journal that logs every MetaTrader trade automatically.',
      'Django + PostgreSQL in Docker: profit and loss, win rate and drawdown reports.',
      '240 users in its first month after release; 5,849 trades logged so far.',
    ] },
  ] as Job[],
  // teaching assistant terms at the University of Isfahan, newest first
  teaching: [
    { role: 'Teaching Assistant', org: 'IoT Equipment Programming · Dr. Bohlooli', when: 'Sep 2026 – Present', points: ['Guide students through ESP32 programming and sensor integration.'] },
    { role: 'Teaching Assistant', org: 'Algorithm Design · Dr. Kaedi', when: 'Feb 2026 – Jun 2026', points: ['Mentored students in dynamic programming and graph algorithms, helped design assignments and graded work.'] },
    { role: 'Teaching Assistant', org: 'Basics of Programming · Dr. Mahvash', when: 'Sep 2025 – Jan 2026', points: ['Reviewed code and helped students debug their assignments.'] },
    { role: 'Teaching Assistant', org: 'Basics of Programming · Dr. Mahdavi', when: 'Sep 2024 – Jan 2025', points: ['Reviewed code and helped students debug their assignments.'] },
  ] as Job[],
  trophies: [
    { pos: 2, event: 'AI Agents Competition', where: 'Isfahan University of Technology', when: 'Jan 2026' },
    { pos: 2, event: 'Pouya Cup Programming Contest', where: 'Najafabad', when: 'Summer 2025' },
    { pos: 9, event: 'Spaghetti Code Contest', where: 'Sharif University of Technology', when: 'Mar 2025' },
    { event: 'Medis & Starcoach hackathons', where: 'Participant' },
  ] as Trophy[],
  education: {
    degree: 'B.Sc. Computer Engineering', school: 'University of Isfahan', when: 'Sep 2022 – Present', gpa: '17.73 / 20', credits: 94,
    grades: 'Computer Networks, Signals and Systems, IoT Equipment Programming, Advanced Programming, Microprocessors & Assembly (20/20 each); Systems Analysis & Design 19.38, Data Structures 19.30, Operating Systems 19.14.',
  },
  training: [
    { label: 'Data Structures and Algorithms — Quera College', href: 'https://quera.org/certificate/QUvTqwFb/' },
    { label: 'In progress: Machine Learning (RoboTech Academy), Ethical Hacking (Quera College)' },
  ] as { label: string; href?: string }[],
  contact: [
    { label: 'Email', href: 'mailto:amirchami1383@gmail.com' },
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/amirrezachami' },
    { label: 'GitHub', href: 'https://github.com/Amir-chi' },
  ],
};

// /site spec sheet: skill groups with a rough level (1–5, shown as tacho segments, never as a percentage)
export const SKILL_GROUPS: { name: string; level: number; items: string[] }[] = [
  { name: 'Languages', level: 5, items: ['C / C++', 'Python', 'JavaScript / TypeScript', 'Java (basic)'] },
  { name: 'AI & Vision', level: 4, items: ['YOLOv8', 'OpenCV', 'MediaPipe', 'LLM agents'] },
  { name: 'Web & deploy', level: 4, items: ['Django', 'FastAPI', 'PostgreSQL', 'WebSockets', 'Docker', 'Git', 'Liara Cloud'] },
  { name: 'Hardware & IoT', level: 4, items: ['ESP32', 'Arduino', 'Sensors'] },
  { name: 'Other tools', level: 3, items: ['Qt', 'Tkinter', 'React / Three.js', 'LaTeX', 'Photoshop'] },
];
export const DRIVER_NO = '83'; // racing number on the /site driver card and the intro card
