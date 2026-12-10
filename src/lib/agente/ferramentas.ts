import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Operacoes, ResultadoFerramenta } from "./tipos";

const uuid = z.uuid();
const dataLocal = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use AAAA-MM-DD");
const horaLocal = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use HH:MM");
const dataHoraLocal = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "use AAAA-MM-DDTHH:MM");

type Ferramenta = {
  definicao: Anthropic.Beta.BetaTool;
  validar: z.ZodType;
  executar: (ops: Operacoes, entrada: never) => Promise<ResultadoFerramenta>;
};

const texto = (descricao: string) => ({ type: "string", description: descricao });
const opcional = (descricao: string) => ({ type: ["string", "null"], description: descricao });

function ferramenta<S extends z.ZodType>(
  nome: string,
  descricao: string,
  propriedades: Record<string, object>,
  validar: S,
  executar: (ops: Operacoes, entrada: z.infer<S>) => Promise<ResultadoFerramenta>,
): Ferramenta {
  return {
    definicao: {
      name: nome,
      description: descricao,
      strict: true,
      input_schema: {
        type: "object",
        properties: propriedades,
        required: Object.keys(propriedades),
        additionalProperties: false,
      },
    },
    validar,
    executar: executar as Ferramenta["executar"],
  };
}

export const FERRAMENTAS: Ferramenta[] = [
  ferramenta(
    "listar_servicos",
    "Lista os serviços ativos da empresa com preço, duração e quais profissionais fazem cada um. Use antes de falar de preços ou serviços.",
    {},
    z.object({}),
    (ops) => ops.listarServicos(),
  ),
  ferramenta(
    "consultar_disponibilidade",
    "Horários livres para um serviço a partir de uma data (horário local da empresa). Sem profissional_id, traz todos os profissionais que fazem o serviço. Se o cliente pediu um horário ou período (ex.: às 15h, à tarde), passe a_partir_das para ver os horários dali em diante. Se o dia não tiver vaga, consulte os dias seguintes.",
    {
      servico_id: texto("ID do serviço (de listar_servicos)."),
      profissional_id: opcional("ID do profissional, ou null para qualquer um."),
      data: texto("Primeiro dia, AAAA-MM-DD."),
      dias: { type: ["integer", "null"], description: "Quantos dias consultar a partir da data (1 a 7). Padrão 1." },
      a_partir_das: opcional("Só horários a partir desta hora, HH:MM (ex.: 15:00; tarde = 12:00; noite = 18:00), ou null para o dia todo."),
    },
    z.object({
      servico_id: uuid,
      profissional_id: uuid.nullable(),
      data: dataLocal,
      dias: z.number().int().min(1).max(7).nullable(),
      a_partir_das: horaLocal.nullable(),
    }),
    (ops, e) => ops.consultarDisponibilidade(e),
  ),
  ferramenta(
    "agendar",
    "Cria o agendamento depois que o cliente confirmou serviço, profissional, dia e hora. O horário é conferido de novo antes de reservar.",
    {
      servico_id: texto("ID do serviço."),
      profissional_id: opcional("ID do profissional escolhido, ou null se o cliente aceita qualquer um."),
      inicio: texto("Início no horário local da empresa, AAAA-MM-DDTHH:MM."),
      nome_cliente: opcional("Nome que o cliente informou, se informou."),
      // Sem "enum" aqui: a API recusa enum junto com tipo ["string","null"]. Quem garante os valores é o zod abaixo.
      forma_pagamento: opcional('Como o cliente disse que vai pagar: "pix" ou "presencial" (só se o fluxo da empresa pede para perguntar), ou null.'),
    },
    z.object({
      servico_id: uuid,
      profissional_id: uuid.nullable(),
      inicio: dataHoraLocal,
      nome_cliente: z.string().max(120).nullable(),
      forma_pagamento: z.enum(["pix", "presencial"]).nullish(), // tolerante: resposta antiga sem o campo continua valendo
    }),
    (ops, e) => ops.agendar(e),
  ),
  ferramenta(
    "meus_agendamentos",
    "Lista os próximos agendamentos confirmados DESTE cliente (o da conversa). Use para remarcar, cancelar ou lembrar o horário.",
    {},
    z.object({}),
    (ops) => ops.meusAgendamentos(),
  ),
  ferramenta(
    "remarcar",
    "Muda o horário de um agendamento deste cliente, depois que ele confirmou o novo horário.",
    {
      agendamento_id: texto("ID vindo de meus_agendamentos."),
      novo_inicio: texto("Novo início no horário local, AAAA-MM-DDTHH:MM."),
      profissional_id: opcional("Novo profissional, ou null para manter o mesmo."),
    },
    z.object({ agendamento_id: uuid, novo_inicio: dataHoraLocal, profissional_id: uuid.nullable() }),
    (ops, e) => ops.remarcar(e),
  ),
  ferramenta(
    "cancelar",
    "Cancela um agendamento deste cliente, depois que ele confirmou o cancelamento.",
    { agendamento_id: texto("ID vindo de meus_agendamentos.") },
    z.object({ agendamento_id: uuid }),
    (ops, e) => ops.cancelar(e),
  ),
  ferramenta(
    "confirmar_presenca",
    "Registra que o cliente confirmou que vem ao horário (ex.: respondeu \"confirmo\" ao lembrete). Use só quando ele confirmar claramente.",
    { agendamento_id: texto("ID vindo de meus_agendamentos.") },
    z.object({ agendamento_id: uuid }),
    (ops, e) => ops.confirmarPresenca(e),
  ),
  ferramenta(
    "chamar_atendente",
    "Passa a conversa para uma pessoa da equipe e pausa as respostas automáticas. Use quando o cliente pedir, reclamar, tiver problema com pagamento/cobrança ou quando você não tiver certeza.",
    { motivo: texto("Resumo curto do motivo, para a equipe.") },
    z.object({ motivo: z.string().min(1).max(500) }),
    (ops, e) => ops.chamarAtendente(e),
  ),
];

export const DEFINICOES_FERRAMENTAS: Anthropic.Beta.BetaTool[] = FERRAMENTAS.map((f) => f.definicao);

/** Valida a entrada vinda do modelo e executa. Nunca lança: erro vira resultado para o modelo. */
export async function executarFerramenta(ops: Operacoes, nome: string, entrada: unknown): Promise<ResultadoFerramenta> {
  const f = FERRAMENTAS.find((x) => x.definicao.name === nome);
  if (!f) return { ok: false, erro: `Ferramenta desconhecida: ${nome}` };
  const validado = f.validar.safeParse(entrada);
  if (!validado.success) {
    return { ok: false, erro: `Entrada inválida: ${validado.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}` };
  }
  try {
    return await f.executar(ops, validado.data as never);
  } catch (erro) {
    console.error(`[agente] ferramenta ${nome} falhou`, erro);
    return { ok: false, erro: "Falha temporária ao consultar o sistema. Peça desculpas e ofereça chamar um atendente." };
  }
}
