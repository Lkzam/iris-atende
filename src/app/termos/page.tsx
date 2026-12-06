import Link from "next/link";
import { contatoLegal, Documento } from "@/app/Documento";

export const metadata = { title: "Termos de uso" };

export default function Termos() {
  const { responsavel, email } = contatoLegal();
  return (
    <Documento titulo="Termos de uso">
      <p>
        Estes termos valem para as empresas que criam conta e usam o Iris Atende (responsável: {responsavel}). Ao criar
        uma conta, a empresa concorda com eles e com a <Link href="/privacidade">Política de privacidade</Link>.
      </p>

      <h2>1. O que é o serviço</h2>
      <p>
        O Iris Atende conecta o WhatsApp da empresa a uma assistente de inteligência artificial que responde os
        clientes, tira dúvidas com base nas informações cadastradas e marca, remarca ou cancela horários na agenda do
        painel e, se a empresa quiser, no Google Agenda. A empresa acompanha tudo pelo painel e pode assumir qualquer
        conversa.
      </p>

      <h2>2. Conta e acesso</h2>
      <ul>
        <li>Quem cria a conta declara ter poderes para representar a empresa.</li>
        <li>A empresa cuida do sigilo do login e da senha e responde pelo que for feito com eles.</li>
        <li>As informações cadastradas (serviços, preços, horários, regras) devem ser verdadeiras e atualizadas.</li>
      </ul>

      <h2>3. Responsabilidades da empresa</h2>
      <ul>
        <li>
          Conectar um número de WhatsApp que ela tenha o direito de usar e seguir os termos do WhatsApp. A conexão é
          feita pelo WhatsApp Web, que não é a API oficial: o WhatsApp pode restringir ou bloquear o número, e isso não
          depende de nós. Recomendamos usar um número só da empresa.
        </li>
        <li>Ter base legal (LGPD) para tratar os dados dos próprios clientes e atender os pedidos deles.</li>
        <li>
          Não usar o serviço para spam, golpes, conteúdo ilegal ou para pedir dados sensíveis, como dados de saúde.
        </li>
        <li>Conferir a agenda e os alertas do painel e assumir as conversas que precisarem de uma pessoa.</li>
      </ul>

      <h2>4. Inteligência artificial</h2>
      <p>
        A assistente segue regras fixas de segurança e as configurações da empresa, mas pode errar ou entender mal uma
        mensagem. Ela não confirma pagamentos, não inventa serviços ou preços que não estejam cadastrados e passa para a
        equipe quando não tem certeza. Mesmo assim, a empresa continua responsável pelo atendimento prestado aos seus
        clientes e deve revisar o que for importante.
      </p>

      <h2>5. Disponibilidade</h2>
      <p>
        Trabalhamos para manter o serviço no ar, mas ele depende de fornecedores (WhatsApp, provedor de IA, hospedagem,
        Google) e pode ficar indisponível por manutenção ou falhas. Quando a IA ficar fora do ar, as mensagens ficam
        guardadas e são respondidas assim que ela voltar, e a empresa é avisada no painel.
      </p>

      <h2>6. Preço e pagamento</h2>
      <p>
        Os valores, a forma de cobrança e o período de teste, se houver, são os combinados na contratação. Mudanças de
        preço são avisadas com antecedência.
      </p>

      <h2>7. Encerramento</h2>
      <p>
        A empresa pode encerrar a conta quando quiser, pelo contato {email}. Podemos suspender ou encerrar contas que
        violem estes termos ou a lei. Depois do encerramento, os dados são apagados como descrito na política de
        privacidade.
      </p>

      <h2>8. Limitação de responsabilidade</h2>
      <p>
        Na medida permitida pela lei, não respondemos por lucros cessantes, perda de clientes ou danos indiretos, nem
        por bloqueios do número pelo WhatsApp ou falhas de serviços de terceiros. Nada nestes termos exclui direitos que
        a lei garante e que não podem ser afastados por contrato.
      </p>

      <h2>9. Mudanças nestes termos</h2>
      <p>
        Se estes termos mudarem, a data no topo é atualizada e as mudanças importantes são avisadas pelo painel ou por
        e-mail. Continuar usando o serviço depois do aviso significa concordar com a nova versão.
      </p>

      <h2>10. Lei aplicável e contato</h2>
      <p>Estes termos seguem as leis do Brasil. Dúvidas: {email}.</p>
    </Documento>
  );
}
