import { DateTime } from "luxon";
import { exigirDono, supabaseUsuario } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { BotaoEnviar } from "../BotaoEnviar";
import { FormConvite } from "./FormConvite";
import { remover, reenviarConvite, salvarTelas } from "./acoes";
import { CaixasTelas } from "./CaixasTelas";
import { GRUPOS, ehGrupo, podeAbrir, type Grupo } from "@/lib/acesso";
import { MAXIMO_USUARIOS } from "./limite";

export const metadata = { title: "Usuários · Iris Atende" };

export default async function Usuarios() {
  const s = await exigirDono();
  const sb = await supabaseUsuario();
  const { data: membros } = await sb
    .from("membros")
    .select("usuario_id, papel, telas, criado_em")
    .eq("empresa_id", s.empresaId)
    .order("criado_em");
  // E-mails ficam no Auth (só o servidor lê); a lista de quem é da empresa veio pela RLS acima.
  const admin = supabaseAdmin();
  const pessoas = await Promise.all(
    (membros ?? []).map(async (m) => {
      const { data } = await admin.auth.admin.getUserById(m.usuario_id);
      return {
        ...m,
        email: data.user?.email ?? "(sem e-mail)",
        entrou: data.user?.last_sign_in_at ?? null,
      };
    }),
  );

  // Só os grupos que existem no plano (ex.: plano Serviços não mostra "Reservas").
  const AMOSTRA: Record<Grupo, string> = {
    agenda: "/painel/agenda",
    conversas: "/painel/conversas",
    reservas: "/painel/reservas",
    relatorio: "/painel/relatorio",
    cadastros: "/painel/servicos",
    ia: "/painel/ia",
    empresa: "/painel/empresa",
    assinatura: "/painel/assinatura",
  };
  const doPlano = (g: Grupo) =>
    g === "cadastros" ? true : podeAbrir({ papel: "dono", telas: null, plano: s.plano }, AMOSTRA[g]);
  const grupos = GRUPOS.map((g) => g.id).filter(doPlano);
  const nomes = (telas: string[] | null) =>
    telas === null ? "Todas as telas" : GRUPOS.filter((g) => telas.includes(g.id)).map((g) => g.nome).join(", ") || "Nenhuma tela";

  return (
    <>
      <div className="cabecalho">
        <h1>Usuários</h1>
        <p className="sutil">
          Quem pode entrar no painel da {s.empresaNome}. Cada pessoa tem o próprio login, até {MAXIMO_USUARIOS} por empresa.
        </p>
      </div>

      <section className="cartao">
        <h2>Convidar alguém da equipe</h2>
        <p className="sutil">
          A pessoa recebe um e-mail com um link para criar a senha e só vê as telas que você marcar. Dá para mudar depois.
          Só o dono convida ou remove pessoas e troca o plano.
        </p>
        <FormConvite grupos={grupos} />
      </section>

      <section className="cartao">
        <h2>Equipe</h2>
        <table>
          <tbody>
            {pessoas.map((p) => (
              <tr key={p.usuario_id}>
                <td>
                  <strong>{p.email}</strong>
                  {p.usuario_id === s.usuarioId && <span className="sutil"> (você)</span>}
                  <div className="sutil">
                    {p.entrou
                      ? `Último acesso ${DateTime.fromISO(p.entrou, { zone: "America/Sao_Paulo" }).toFormat("dd/MM 'às' HH:mm")}`
                      : "Convite enviado, ainda não entrou"}
                  </div>
                  {p.papel === "atendente" && (
                    <>
                      <div className="sutil resumo-telas">Acessa: {nomes(p.telas as string[] | null)}</div>
                      <details className="mudar-acesso">
                        <summary>Mudar acesso</summary>
                        <form action={salvarTelas}>
                          <input type="hidden" name="usuario" value={p.usuario_id} />
                          <CaixasTelas
                            id={`u-${p.usuario_id}`}
                            grupos={grupos}
                            marcadas={((p.telas as string[] | null) ?? grupos).filter(ehGrupo)}
                          />
                          <div style={{ marginTop: 10 }}>
                            <BotaoEnviar pendente="Salvando...">Salvar acesso</BotaoEnviar>
                          </div>
                        </form>
                      </details>
                    </>
                  )}
                </td>
                <td>
                  <span className={`selo ${p.papel === "dono" ? "acao" : ""}`}>{p.papel === "dono" ? "Dono" : "Equipe"}</span>
                </td>
                <td className="acoes-celula">
                  {p.papel === "atendente" && (
                    <div className="acoes">
                      {!p.entrou && (
                        <form action={reenviarConvite}>
                          <input type="hidden" name="usuario" value={p.usuario_id} />
                          <BotaoEnviar className="secundario" pendente="Enviando...">
                            Reenviar convite
                          </BotaoEnviar>
                        </form>
                      )}
                      <form action={remover}>
                        <input type="hidden" name="usuario" value={p.usuario_id} />
                        <BotaoEnviar className="perigo" pendente="Removendo...">
                          Remover
                        </BotaoEnviar>
                      </form>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
