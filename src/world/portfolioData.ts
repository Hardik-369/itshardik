/**
 * Exact portfolio resume data & clickable links for Islands 1–4 and Summit Floating Stone.
 * Base landmass remains completely bare and info-free.
 */

export interface PortfolioLink {
  label: string;
  url: string;
  kind: 'live' | 'github' | 'client' | 'oss' | 'social' | 'pdf' | 'email';
}

export interface PortfolioLandmarkData {
  id: string;
  islandId: 'research_runway' | 'signal_spire' | 'archive_terrace' | 'foundry_shelf' | 'summit_stone';
  islandLabel: string;
  category:
    | 'Education'
    | 'Freelance Client'
    | 'Research'
    | 'Web App'
    | 'Open Source'
    | 'AI / NLP'
    | 'Hackathon'
    | 'Content Creator'
    | 'Certification'
    | 'Resume';
  title: string;
  subtitle: string;
  period: string;
  highlights: string[];
  tags: string[];
  link?: string;
  linkLabel?: string;
  links?: PortfolioLink[];
  interactRadius: number;
}

export const ISLAND1_PORTFOLIO_DATA: Record<string, PortfolioLandmarkData> = {
  edu_ytc: {
    id: 'edu_ytc',
    islandId: 'research_runway',
    islandLabel: 'Island 1',
    category: 'Education',
    title: 'Yashoda Technical Campus',
    subtitle: 'B.Tech in Artificial Intelligence and Data Science (Final Semester / 8th Semester)',
    period: 'Expected 2027 · Satara, India',
    highlights: [
      'Core focus across Python (3.10+), TypeScript, JavaScript, SQL, LLMs, Model Context Protocol (MCP), Random Forest, FastAPI, Flask, Redis, Docker, AWS, and Security.',
    ],
    tags: [
      'Python 3.10+',
      'TypeScript',
      'SQL',
      'LLMs',
      'MCP',
      'Random Forest',
      'FastAPI',
      'Redis',
      'Docker',
      'AWS',
    ],
    interactRadius: 3.4,
  },
  client_sunshine: {
    id: 'client_sunshine',
    islandId: 'research_runway',
    islandLabel: 'Island 1',
    category: 'Freelance Client',
    title: 'sunshinesoftware.in',
    subtitle: 'Independent Freelance Full-Stack Developer',
    period: 'Jun 2026 – Present',
    highlights: [
      'Architected, built, and deployed end-to-end production web application independently (hosting, QA, client iteration cycles).',
    ],
    tags: ['Full-Stack', 'Hosting', 'QA', 'Production Launch'],
    link: 'https://sunshinesoftware.in',
    linkLabel: 'Visit sunshinesoftware.in',
    links: [{ label: 'Visit sunshinesoftware.in', url: 'https://sunshinesoftware.in', kind: 'client' }],
    interactRadius: 3.0,
  },
  client_chaitanya: {
    id: 'client_chaitanya',
    islandId: 'research_runway',
    islandLabel: 'Island 1',
    category: 'Freelance Client',
    title: 'chaitanyaresearchtechnology.com',
    subtitle: 'Independent Freelance Full-Stack Developer',
    period: 'Jun 2026 – Present',
    highlights: [
      'End-to-end responsive client delivery with hosting configuration and iterative QA.',
    ],
    tags: ['Responsive Web', 'Hosting Config', 'Iterative QA'],
    link: 'https://chaitanyaresearchtechnology.com',
    linkLabel: 'Visit chaitanyaresearchtechnology.com',
    links: [{ label: 'Visit chaitanyaresearchtechnology.com', url: 'https://chaitanyaresearchtechnology.com', kind: 'client' }],
    interactRadius: 3.0,
  },
  client_osm: {
    id: 'client_osm',
    islandId: 'research_runway',
    islandLabel: 'Island 1',
    category: 'Freelance Client',
    title: 'osmgroup.vercel.app',
    subtitle: 'Independent Freelance Full-Stack Developer',
    period: 'Jun 2026 – Present',
    highlights: [
      'Production web deployment managed independently from architecture to launch.',
    ],
    tags: ['Architecture', 'Vercel', 'Production Deployment'],
    link: 'https://osmgroup.vercel.app',
    linkLabel: 'Visit osmgroup.vercel.app',
    links: [{ label: 'Visit osmgroup.vercel.app', url: 'https://osmgroup.vercel.app', kind: 'client' }],
    interactRadius: 3.0,
  },
  client_polymathist: {
    id: 'client_polymathist',
    islandId: 'research_runway',
    islandLabel: 'Island 1',
    category: 'Freelance Client',
    title: 'polymathist.in',
    subtitle: 'Independent Freelance Full-Stack Developer',
    period: 'Jun 2026 – Present',
    highlights: [
      'Independent full-stack client website delivery including hosting, QA, and iteration.',
    ],
    tags: ['Full-Stack', 'Hosting', 'QA', 'Client Iteration'],
    link: 'https://polymathist.in',
    linkLabel: 'Visit polymathist.in',
    links: [{ label: 'Visit polymathist.in', url: 'https://polymathist.in', kind: 'client' }],
    interactRadius: 3.0,
  },
  research_aviation: {
    id: 'research_aviation',
    islandId: 'research_runway',
    islandLabel: 'Island 1',
    category: 'Research',
    title: 'Prolonged Taxi-Out Prediction in Aviation',
    subtitle: 'Balıkesir University International Congress on Aviation Studies',
    period: 'Research Spine · Island 1',
    highlights: [
      'Built a reproducible Random Forest pipeline predicting prolonged aircraft taxi-out delays with temporal validation splits, engineered domain features, and strict data leakage prevention; benchmarked against baseline estimators with explainability analysis of delay drivers.',
    ],
    tags: [
      'Random Forest',
      'Feature Engineering',
      'Temporal Validation',
      'Explainable AI (XAI)',
      'Data Leakage Prevention',
    ],
    interactRadius: 3.5,
  },
};

export const ISLAND2_PORTFOLIO_DATA: Record<string, PortfolioLandmarkData> = {
  proj_internsignal: {
    id: 'proj_internsignal',
    islandId: 'signal_spire',
    islandLabel: 'Island 2',
    category: 'Web App',
    title: 'InternSignal',
    subtitle: 'Live ATS Aggregator, Web App',
    period: '2026',
    highlights: [
      'Built a zero-login tech internship directory syncing live postings every 15 minutes from Greenhouse, Ashby, and Lever ATS boards with a 48-hour cache to eliminate ghost and stale listings. Indexed 62+ fresh past-7-day roles across 17 tech employers and 5 tracks (SWE, AI/ML, Data, Quant, Product) with browser-local bookmarking and direct official employer application links.',
    ],
    tags: ['Greenhouse', 'Ashby', 'Lever', '48h Cache', 'Zero-Login', 'Live Sync'],
    link: 'https://internsignal.vercel.app/',
    linkLabel: 'Open Live App',
    links: [{ label: 'Open Live App', url: 'https://internsignal.vercel.app/', kind: 'live' }],
    interactRadius: 3.5,
  },
  proj_seenping: {
    id: 'proj_seenping',
    islandId: 'signal_spire',
    islandLabel: 'Island 2',
    category: 'Web App',
    title: 'SeenPing',
    subtitle: 'Privacy-First Email Tracking Web App',
    period: '2026',
    highlights: [
      'Built a free, private tracker generating invisible email tracking pixels and smart portfolio links (5/day), alerting applicants on recruiter opens with sender-only dashboard privacy.',
    ],
    tags: ['Tracking Pixels', 'Smart Links', 'Sender-Only Privacy', 'Web App'],
    link: 'https://seenping.vercel.app/',
    linkLabel: 'Open Live App',
    links: [{ label: 'Open Live App', url: 'https://seenping.vercel.app/', kind: 'live' }],
    interactRadius: 3.1,
  },
  proj_reddfind: {
    id: 'proj_reddfind',
    islandId: 'signal_spire',
    islandLabel: 'Island 2',
    category: 'Web App',
    title: 'ReddFind',
    subtitle: 'Reddit Lead Discovery & AI Reply Tool',
    period: '2026',
    highlights: [
      'Built a free lead-discovery tool surfacing active high-intent buyer questions on Reddit from product keywords and drafting value-first replies in seconds.',
    ],
    tags: ['Lead Discovery', 'Keyword Signal', 'Reply Drafting', 'Reddit'],
    link: 'https://reddfind.vercel.app/',
    linkLabel: 'Open Live App',
    links: [{ label: 'Open Live App', url: 'https://reddfind.vercel.app/', kind: 'live' }],
    interactRadius: 3.3,
  },
  proj_nullboard: {
    id: 'proj_nullboard',
    islandId: 'signal_spire',
    islandLabel: 'Island 2',
    category: 'Open Source',
    title: 'NullBoard',
    subtitle: 'Privacy-Focused Real-Time Anonymous Discussion Platform',
    period: '2025',
    highlights: [
      'Engineered a privacy-focused, real-time anonymous discussion platform using Flask-SocketIO, Redis state management, and libsodium cryptographic utilities, deployed on Render.',
    ],
    tags: ['Python', 'Flask', 'Flask-SocketIO', 'Redis', 'PyNaCl/libsodium', 'Render'],
    link: 'https://github.com/Hardik-369/NullBoard',
    linkLabel: 'View GitHub Repo',
    links: [{ label: 'View GitHub Repo', url: 'https://github.com/Hardik-369/NullBoard', kind: 'github' }],
    interactRadius: 3.4,
  },
};

export const ISLAND3_PORTFOLIO_DATA: Record<string, PortfolioLandmarkData> = {
  proj_braille: {
    id: 'proj_braille',
    islandId: 'archive_terrace',
    islandLabel: 'Island 3',
    category: 'AI / NLP',
    title: 'Multilingual Braille Converter',
    subtitle: 'Rule-Based NLP Engine',
    period: '2025',
    highlights: [
      'Developed a production-grade, rule-based Braille conversion engine supporting Marathi, Hindi, and English scripts without external Liblouis dependencies, improving Indic accessibility tooling.',
    ],
    tags: ['Python', 'Rule-Based NLP Engine'],
    link: 'https://github.com/Hardik-369/multilingual-braille-converter',
    linkLabel: 'View GitHub Repo',
    links: [
      {
        label: 'View GitHub Repo',
        url: 'https://github.com/Hardik-369/multilingual-braille-converter',
        kind: 'github',
      },
    ],
    interactRadius: 3.3,
  },
  proj_enterprisememory: {
    id: 'proj_enterprisememory',
    islandId: 'archive_terrace',
    islandLabel: 'Island 3',
    category: 'AI / NLP',
    title: 'EnterpriseMemory',
    subtitle: 'AI-Powered Enterprise Memory Platform',
    period: '2026',
    highlights: [
      'Built a unified AI-powered enterprise memory platform integrating documents, knowledge graphs, timelines, and semantic search for structured organizational retrieval.',
    ],
    tags: ['TypeScript', 'Knowledge Graphs', 'Semantic Search'],
    link: 'https://github.com/Hardik-369/enterprisememory',
    linkLabel: 'View GitHub Repo',
    links: [
      {
        label: 'View GitHub Repo',
        url: 'https://github.com/Hardik-369/enterprisememory',
        kind: 'github',
      },
    ],
    interactRadius: 3.5,
  },
  proj_churnx: {
    id: 'proj_churnx',
    islandId: 'archive_terrace',
    islandLabel: 'Island 3',
    category: 'AI / NLP',
    title: 'ChurnX',
    subtitle: 'Single-File SaaS Churn Prediction API',
    period: '2025',
    highlights: [
      'Engineered a single-file SaaS churn prediction API combining LLM reasoning with deterministic heuristic guardrails to return typed 0–100 risk scores, root causes, and retention actions. Implemented strict JSON schema validation via Pydantic v2, rate limiting with slowapi, and in-memory usage metering to control latency and LLM API spend.',
    ],
    tags: ['Python', 'FastAPI', 'OpenRouter LLM', 'Pydantic v2', 'slowapi'],
    link: 'https://github.com/Hardik-369/ChurnX',
    linkLabel: 'View GitHub Repo',
    links: [
      {
        label: 'View GitHub Repo',
        url: 'https://github.com/Hardik-369/ChurnX',
        kind: 'github',
      },
    ],
    interactRadius: 3.2,
  },
  oss_mcp_sql: {
    id: 'oss_mcp_sql',
    islandId: 'archive_terrace',
    islandLabel: 'Island 3',
    category: 'Open Source',
    title: 'MCP Legacy SQL Bridge',
    subtitle: 'Model Context Protocol Bridge for Legacy Databases',
    period: '2026',
    highlights: [
      'Engineered a Model Context Protocol (MCP) bridge enabling AI agents to interact with legacy SQL databases.',
    ],
    tags: ['Model Context Protocol (MCP)', 'SQL'],
    interactRadius: 3.4,
  },
};

export const ISLAND4_PORTFOLIO_DATA: Record<string, PortfolioLandmarkData> = {
  oss_nuclei_cerebral: {
    id: 'oss_nuclei_cerebral',
    islandId: 'foundry_shelf',
    islandLabel: 'Island 4',
    category: 'Open Source',
    title: 'Open Source Contributions',
    subtitle: 'Security Templates & Debugger Fixes',
    period: '2026',
    highlights: [
      'Merged CVE detection templates into projectdiscovery/nuclei-templates (PR #16488, CVE-2026-10823; PR #16491, CVE-2026-50740).',
      'Contributed a debugger crash fix to cerebral/cerebral-debugger (136+ GitHub repositories).',
    ],
    tags: ['nuclei-templates', 'CVE-2026-10823', 'CVE-2026-50740', 'cerebral-debugger'],
    links: [
      {
        label: 'nuclei-templates',
        url: 'https://github.com/projectdiscovery/nuclei-templates',
        kind: 'oss',
      },
      {
        label: 'cerebral-debugger',
        url: 'https://github.com/cerebral/cerebral-debugger',
        kind: 'oss',
      },
    ],
    interactRadius: 3.5,
  },
  hack_milestones: {
    id: 'hack_milestones',
    islandId: 'foundry_shelf',
    islandLabel: 'Island 4',
    category: 'Hackathon',
    title: 'Hackathon Milestones',
    subtitle: '1st Prize Winner & International Builds',
    period: '2025 – 2026',
    highlights: [
      '1st Prize Winner, Qhills Hackathon (2025) — INR 10,000: Built ChatWithGitHubRepo, an AI assistant for natural-language querying across GitHub repositories.',
      'ETHGlobal Mumbai (2026): Built LandChain during the international Web3/blockchain hackathon in Mumbai.',
      'MIT-WPU Hackathon (2025): Developed an AI Web Security Scanner to inspect target website networks and surface vulnerabilities.',
    ],
    tags: ['ChatWithGitHubRepo', 'LandChain', 'AI Web Security Scanner', '1st Prize Qhills'],
    interactRadius: 3.3,
  },
  creator_technohardik: {
    id: 'creator_technohardik',
    islandId: 'foundry_shelf',
    islandLabel: 'Island 4',
    category: 'Content Creator',
    title: 'Technical Content Creator — @technohardik',
    subtitle: 'AI, Developer Tools & Open-Source Educator',
    period: '2026 – Present · Instagram & Medium',
    highlights: [
      'Sarvam AI Creator Partner (Dec 2026): Selected for Hindi AI reels; early access to Indic speech models and paid briefs (up to INR 50K/video).',
      'Grew audience to 2,400+ Instagram followers over a 50-day consecutive publishing streak of Hindi short-form reels spotlighting practical, open-source developer and AI tools.',
      'Published technical guides on Medium and built an automated AI video-direction workflow (Director-Cut) producing 3 technical reels totaling 85.3K views across Medium case studies.',
    ],
    tags: ['Sarvam AI Partner', 'Director-Cut', 'Hindi AI Reels', 'Medium'],
    links: [
      {
        label: 'Instagram @technohardik',
        url: 'https://www.instagram.com/technohardik/',
        kind: 'social',
      },
      {
        label: 'Medium Case Studies',
        url: 'https://medium.com/@HardikKawale',
        kind: 'social',
      },
    ],
    interactRadius: 3.4,
  },
};

export interface SkillGroup {
  group: string;
  items: string[];
}

export const SKILLS_MATRIX: SkillGroup[] = [
  {
    group: 'Languages',
    items: ['Python (3.10+)', 'TypeScript', 'JavaScript', 'SQL'],
  },
  {
    group: 'AI, ML & NLP',
    items: ['LLMs', 'OpenRouter API', 'Model Context Protocol (MCP)', 'Prompt Engineering', 'Random Forest', 'Rule-Based NLP', 'Semantic Search', 'Knowledge Graphs', 'Explainable AI (XAI)'],
  },
  {
    group: 'Backend & Systems',
    items: ['FastAPI', 'Flask', 'Flask-SocketIO', 'Pydantic v2', 'Redis', 'slowapi', 'PyNaCl / libsodium'],
  },
  {
    group: 'Cloud, DevOps & Security',
    items: ['Google Cloud', 'AWS', 'Docker', 'Vercel', 'Render', 'GitHub Actions', 'Nuclei Templates', 'Web Security Scanning'],
  },
];

export const SUMMIT_PORTFOLIO_DATA: Record<string, PortfolioLandmarkData> = {
  summit_resume: {
    id: 'summit_resume',
    islandId: 'summit_stone',
    islandLabel: 'Summit',
    category: 'Resume',
    title: 'Hardik Jagannath Kawale',
    subtitle: 'AI & Data Science Engineer',
    period: 'Satara, Maharashtra, India · +91-8329717705',
    highlights: [
      'B.Tech candidate in Artificial Intelligence and Data Science (Final / 8th Semester, expected 2027) at Yashoda Technical Campus, Satara.',
      'Builds production web apps, LLM/MCP systems, privacy-first real-time platforms, Indic accessibility tooling, and open-source security templates.',
    ],
    tags: ['Python 3.10+', 'TypeScript', 'SQL', 'LLMs', 'MCP', 'FastAPI', 'Redis', 'Docker', 'AWS', 'Security'],
    links: [
      { label: 'Download Resume PDF', url: '/Hardik_Kawale_Resume.pdf', kind: 'pdf' },
      { label: 'Email', url: 'mailto:hardikjk3132006@gmail.com', kind: 'email' },
      { label: 'GitHub', url: 'https://github.com/Hardik-369', kind: 'github' },
      { label: 'LinkedIn', url: 'https://www.linkedin.com/in/hardikkawale', kind: 'social' },
      { label: 'Medium', url: 'https://medium.com/@HardikKawale', kind: 'social' },
      { label: 'Instagram', url: 'https://www.instagram.com/technohardik/', kind: 'social' },
    ],
    interactRadius: 4.2,
  },
  cert_gcp: {
    id: 'cert_gcp',
    islandId: 'summit_stone',
    islandLabel: 'Summit',
    category: 'Certification',
    title: 'Google Cloud Gen AI Academy APAC 2026 – Cohort 1',
    subtitle: 'Google',
    period: 'Apr 2026 · ID: 2026H2S04GCGENAIAPACC1-P01221',
    highlights: [
      'Issued by Google as part of the APAC 2026 Cohort 1 Generative AI Academy.',
      'Credential ID: 2026H2S04GCGENAIAPACC1-P01221',
    ],
    tags: ['Google Cloud', 'Generative AI', 'APAC Cohort 1'],
    interactRadius: 3.0,
  },
  cert_anthropic_fluency: {
    id: 'cert_anthropic_fluency',
    islandId: 'summit_stone',
    islandLabel: 'Summit',
    category: 'Certification',
    title: 'AI Fluency: Framework and Foundations',
    subtitle: 'Anthropic',
    period: 'Aug 2025 · ID: 37wh4cf8th9v',
    highlights: [
      'Issued by Anthropic covering practical frameworks and foundations for working effectively with AI systems.',
      'Credential ID: 37wh4cf8th9v',
    ],
    tags: ['Anthropic', 'AI Fluency', 'Foundations'],
    interactRadius: 3.0,
  },
  cert_columbia_openai: {
    id: 'cert_columbia_openai',
    islandId: 'summit_stone',
    islandLabel: 'Summit',
    category: 'Certification',
    title: 'Prompt Engineering & Programming with OpenAI',
    subtitle: 'Columbia+',
    period: 'Aug 2025 · ID: 157750055',
    highlights: [
      'Issued by Columbia+ covering structured prompt engineering and programmatic workflows with OpenAI models.',
      'Credential ID: 157750055',
    ],
    tags: ['Columbia+', 'Prompt Engineering', 'OpenAI'],
    interactRadius: 3.0,
  },
  cert_linux_ethics: {
    id: 'cert_linux_ethics',
    islandId: 'summit_stone',
    islandLabel: 'Summit',
    category: 'Certification',
    title: 'Ethics in AI and Data Science (LFS112)',
    subtitle: 'The Linux Foundation',
    period: 'Aug 2025 · ID: LF-o251cyqp3u',
    highlights: [
      'Issued by The Linux Foundation (LFS112) on responsible AI governance, fairness, and data science ethics.',
      'Credential ID: LF-o251cyqp3u',
    ],
    tags: ['Linux Foundation', 'LFS112', 'AI Ethics'],
    interactRadius: 3.0,
  },
  cert_anthropic_claude_code: {
    id: 'cert_anthropic_claude_code',
    islandId: 'summit_stone',
    islandLabel: 'Summit',
    category: 'Certification',
    title: 'Claude Code in Action',
    subtitle: 'Anthropic (MCP Server, GitHub)',
    period: '2025 · ID: nua2amebykjq',
    highlights: [
      'Issued by Anthropic focused on agentic engineering workflows using Claude Code with MCP servers and GitHub.',
      'Credential ID: nua2amebykjq',
    ],
    tags: ['Anthropic', 'Claude Code', 'MCP Server', 'GitHub'],
    interactRadius: 3.0,
  },
};

export const PORTFOLIO_DATA: Record<string, PortfolioLandmarkData> = {
  ...ISLAND1_PORTFOLIO_DATA,
  ...ISLAND2_PORTFOLIO_DATA,
  ...ISLAND3_PORTFOLIO_DATA,
  ...ISLAND4_PORTFOLIO_DATA,
  ...SUMMIT_PORTFOLIO_DATA,
};

export function getPortfolioLandmark(id: string): PortfolioLandmarkData | undefined {
  return PORTFOLIO_DATA[id];
}
