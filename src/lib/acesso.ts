// Quem abre cada tela do painel: plano da empresa (módulos) + permissão do usuário (grupos de telas).
// Puro (sem banco): usado no menu, nas páginas (exigirTela) e nos testes.

export type Plano = "servicos" | "reservas" | "completo";
export type Modulo = "servicos" | "reservas";

export const PLANOS: { id: Plano; nome: string; descricao: string; modulos: Modulo[] }[] = [
  {
    id: "servicos",
    nome: "Serviços",
    descricao: "Agenda de profissionais: salão, barbearia, clínica, estúdio. A IA marca horários.",
    modulos: ["servicos"],
  },
  {
    id: "reservas",
    nome: "Reservas",
    descricao: "Pousada, hotel ou restaurante. A IA reserva quartos e mesas.",
    modulos: ["reservas"],
  },
  {
    id: "completo",
    nome: "Completo",
    descricao: "Os dois: por exemplo, hotel com massagem ou restaurante que também agenda serviços.",
    modulos: ["servicos", "reservas"],
  },
];

export function ehPlano(v: unknown): v is Plano {
  return v === "servicos" || v === "reservas" || v === "completo";
}

export function temModulo(plano: Plano | null | undefined, modulo: Modulo) {
  return (PLANOS.find((p) => p.id === (plano ?? "completo"))?.modulos ?? []).includes(modulo);
}

/** Grupos de telas que o dono marca para cada usuário convidado. */
export const GRUPOS = [
  { id: "agenda", nome: "Agenda", descricao: "Ver e marcar horários e abrir a tela da equipe." },
  { id: "conversas", nome: "Conversas e alertas", descricao: "Ler e responder os clientes e resolver os alertas." },
  { id: "reservas", nome: "Reservas", descricao: "Reservas de quarto e de mesa." },
  { id: "relatorio", nome: "Relatório do mês", descricao: "Números do mês." },
  { id: "cadastros", nome: "Cadastros", descricao: "Serviços, profissionais e horários, quartos e mesas." },
  { id: "ia", nome: "IA", descricao: "Comportamento da IA, ligar e desligar e testar a IA." },
  { id: "empresa", nome: "Empresa e conexões", descricao: "Dados da empresa, Pix, WhatsApp e Google." },
  { id: "assinatura", nome: "Assinatura", descricao: "Ver e pagar a assinatura." },
] as const;

export type Grupo = (typeof GRUPOS)[number]["id"];
const IDS_GRUPOS = new Set<string>(GRUPOS.map((g) => g.id));

export function ehGrupo(v: unknown): v is Grupo {
  return typeof v === "string" && IDS_GRUPOS.has(v);
}

/** Atalhos da tela de convite. */
export const PERFIS: { nome: string; grupos: Grupo[] }[] = [
  { nome: "Só a agenda", grupos: ["agenda"] },
  { nome: "Recepção", grupos: ["agenda", "conversas", "reservas"] },
  { nome: "Tudo", grupos: GRUPOS.map((g) => g.id) },
];

// Prefixo da rota → grupo e módulo. O mais específico vem antes (reservas-mesa antes de reservas).
const ROTAS: { prefixo: string; grupo: Grupo | "dono"; modulo?: Modulo }[] = [
  { prefixo: "/painel/agenda", grupo: "agenda", modulo: "servicos" },
  { prefixo: "/equipe", grupo: "agenda", modulo: "servicos" },
  { prefixo: "/painel/conversas", grupo: "conversas" },
  { prefixo: "/painel/alertas", grupo: "conversas" },
  { prefixo: "/painel/reservas-mesa", grupo: "reservas", modulo: "reservas" },
  { prefixo: "/painel/reservas", grupo: "reservas", modulo: "reservas" },
  { prefixo: "/painel/relatorio", grupo: "relatorio" },
  { prefixo: "/painel/servicos", grupo: "cadastros", modulo: "servicos" },
  { prefixo: "/painel/profissionais", grupo: "cadastros", modulo: "servicos" },
  { prefixo: "/painel/quartos", grupo: "cadastros", modulo: "reservas" },
  { prefixo: "/painel/mesas", grupo: "cadastros", modulo: "reservas" },
  { prefixo: "/painel/ia", grupo: "ia" },
  { prefixo: "/painel/simulador", grupo: "ia" },
  { prefixo: "/painel/empresa", grupo: "empresa" },
  { prefixo: "/painel/conexoes", grupo: "empresa" },
  { prefixo: "/painel/assinatura", grupo: "assinatura" },
  { prefixo: "/painel/usuarios", grupo: "dono" },
];

export interface Acesso {
  papel: "dono" | "atendente" | null;
  /** null = todas as telas. */
  telas: string[] | null;
  plano: Plano | null;
}

function regra(href: string) {
  return ROTAS.find((r) => href === r.prefixo || href.startsWith(`${r.prefixo}/`) || href.startsWith(`${r.prefixo}?`));
}

/** O usuário pode ver o grupo? Dono sempre; convidado sem lista (null) vê tudo. */
export function temGrupo(a: Acesso, grupo: Grupo) {
  return a.papel === "dono" || a.telas === null || a.telas.includes(grupo);
}

/** A tela existe no plano e o usuário tem permissão. Início e Ajuda são de todos. */
export function podeAbrir(a: Acesso, href: string) {
  const r = regra(href);
  if (!r) return true;
  if (r.modulo && !temModulo(a.plano, r.modulo)) return false;
  if (r.grupo === "dono") return a.papel === "dono";
  return temGrupo(a, r.grupo);
}

/** Lê os grupos marcados num formulário (caixinhas name="tela"). Ignora o que não for grupo conhecido. */
export function lerGrupos(form: FormData): Grupo[] {
  return [...new Set(form.getAll("tela").filter(ehGrupo))];
}
