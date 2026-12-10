import { DateTime } from "luxon";
import { exigirDono, supabaseUsuario } from "@/lib/supabase/servidor";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { BotaoEnviar } from "../BotaoEnviar";
import { FormConvite } from "./FormConvite";
import { remover, reenviarConvite } from "./acoes";
import { MAXIMO_USUARIOS } from "./limite";

export const metadata = { title: "Usuários · Iris Atende" };

export default async function Usuarios() {
  const s = await exigirDono();
  const sb = await supabaseUsuario();
  const { data: membros } = await sb
    .from("membros")
    .select("usuario_id, papel, criado_em")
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
          A pessoa recebe um e-mail com um link para criar a senha. Ela vê conversas, agenda, alertas e configurações do atendimento.
          Só o dono convida ou remove pessoas e cancela a assinatura.
        </p>
        <FormConvite />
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
