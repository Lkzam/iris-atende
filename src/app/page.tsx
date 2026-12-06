import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseUsuario } from "@/lib/supabase/servidor";
import { Marca } from "@/app/Marca";
import { Rodape } from "@/app/Documento";

// Página pública: o Google exige uma página inicial que explique o app e leve à política de privacidade.
// Quem já está logado vai direto para o painel.
export default async function Inicio() {
  const { data } = await (await supabaseUsuario()).auth.getUser();
  if (data.user) redirect("/painel");

  return (
    <div className="publico">
      <header className="publico-topo">
        <Marca />
        <Link href="/entrar">Entrar</Link>
      </header>
      <main className="documento">
        <h1>Atendimento e agendamento automático pelo WhatsApp</h1>
        <p className="destaque">
          O Iris Atende responde os clientes da sua empresa no WhatsApp, tira dúvidas e marca os horários direto na sua
          agenda, 24 horas por dia. Você acompanha tudo por um painel e assume a conversa quando quiser.
        </p>
        <ul>
          <li>Feito para salões, barbearias, clínicas e outros negócios com horário marcado.</li>
          <li>
            A assistente usa os seus serviços, preços e horários reais e nunca marca dois clientes no mesmo horário.
          </li>
          <li>Você recebe um aviso no WhatsApp a cada agendamento, remarcação ou cancelamento.</li>
          <li>
            Opcional: os horários entram também no seu Google Agenda, e seus compromissos de lá bloqueiam a agenda do
            atendimento.
          </li>
        </ul>
        <p>
          <Link href="/entrar" className="botao">
            Entrar ou criar conta
          </Link>
        </p>
      </main>
      <Rodape />
    </div>
  );
}
