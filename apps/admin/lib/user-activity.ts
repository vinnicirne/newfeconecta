export const activitySectionLabels = {
  feed: "Feed",
  biblia: "Bíblia",
  fe_music: "FéMusic",
  igrejas: "Igrejas",
  tribo: "Tribo",
  chat: "Chat",
  perfil: "Perfil",
  eventos: "Eventos",
  enquetes: "Enquetes",
  jogos: "Jogos",
  salas: "Salas",
  santuario: "Santuário",
  outros: "Outras seções",
} as const;

type ActivitySection = keyof typeof activitySectionLabels;

export const activityPageLabels = {
  ...activitySectionLabels,
  "biblia:livro": "Livro da Bíblia",
  "biblia:capitulo": "Capítulo da Bíblia",
  "biblia:versiculo": "Versículo bíblico",
  "biblia:dia": "Versículo do Dia",
  "biblia:estudos": "Estudos bíblicos",
  "biblia:estudo": "Estudo bíblico",
  "biblia:leitor": "Leitor da Bíblia",
  "biblia:busca": "Busca na Bíblia",
  "fe_music:player": "Player do FéMusic",
  "fe_music:buscar": "Busca no FéMusic",
  "fe_music:biblioteca": "Biblioteca do FéMusic",
  "fe_music:descobrir": "Descobrir no FéMusic",
  "igrejas:pagina": "Página de igreja",
  "igrejas:culto": "Culto",
  "perfil:publico": "Perfil público",
} as const;

type ActivityPage = keyof typeof activityPageLabels;

const pagesByRoute: Partial<Record<string, ActivityPage>> = {
  versiculo: "biblia:dia",
  music: "fe_music", igreja: "igrejas", culto: "igrejas",
  tribo: "tribo", messages: "chat", chat: "chat", profile: "perfil",
  eventos: "eventos", enquetes: "enquetes", jogos: "jogos",
  room: "salas", santuario: "santuario",
};

const excludedRoutes = new Set([
  "admin", "dashboard", "login", "register", "complete-profile", "guardian",
  "auth", "api", "privacy", "terms", "about", "suporte",
]);

export function activityPage(pathname: string | null, musicFullscreen: boolean): ActivityPage | null {
  if (!pathname) return null;
  const [, route, second, third, fourth] = pathname.split("/");
  if (excludedRoutes.has(route)) return null;
  if (musicFullscreen) return "fe_music:player";
  if (pathname === "/") return "feed";
  if (route === "biblia") {
    if (second === "estudos") return third ? "biblia:estudo" : "biblia:estudos";
    if (fourth) return "biblia:versiculo";
    if (third) return "biblia:capitulo";
    return second ? "biblia:livro" : "biblia";
  }
  if (route === "bible") return second === "search" ? "biblia:busca" : "biblia:leitor";
  if (route === "culto" || (route === "igreja" && third === "culto")) return "igrejas:culto";
  if (route === "igreja" && second) return "igrejas:pagina";
  if (route === "profile" && second) return "perfil:publico";
  if (route === "music") {
    if (second === "search") return "fe_music:buscar";
    if (second === "library") return "fe_music:biblioteca";
    if (second === "discover") return "fe_music:descobrir";
  }
  const page = pagesByRoute[route];
  return typeof page === "string" ? page : "outros";
}

export interface UserActivitySignal {
  page: ActivityPage;
  lastSignalAt: string;
  recent: boolean;
}

export interface UserActivityReport {
  startedAt: string;
  recentCount: number;
  active7d: number;
  active30d: number;
  returned30d: number;
  sessions30d: number;
  sections: { section: ActivitySection; users: number }[];
  flows: { from: ActivityPage; to: ActivityPage; transitions: number }[];
  profiles: Record<string, UserActivitySignal>;
}

export interface UserNavigationSession {
  id: string;
  startedAt: string;
  lastSignalAt: string;
  visitCount: number;
  visits: { id: string; page: ActivityPage; enteredAt: string; lastSignalAt: string }[];
}

export const usesActivityFilter = (filter: string) =>
  filter === "online" || filter === "offline_7d" || filter === "offline_30d";
