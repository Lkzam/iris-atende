import { contatoLegal, Documento } from "@/app/Documento";

export const metadata = { title: "Política de privacidade" };

export default function Privacidade() {
  const { responsavel, email } = contatoLegal();
  return (
    <Documento titulo="Política de privacidade">
      <p>
        O Iris Atende é um sistema que atende pelo WhatsApp os clientes de empresas como salões, barbearias e clínicas,
        responde dúvidas e marca horários na agenda delas usando inteligência artificial. Esta política explica quais
        dados tratamos, para quê e quais são os seus direitos, de acordo com a Lei Geral de Proteção de Dados (Lei
        13.709/2018, &quot;LGPD&quot;).
      </p>

      <h2>Quem é responsável</h2>
      <p>
        Responsável pelo serviço: {responsavel}. Para qualquer assunto de privacidade, inclusive para exercer os seus
        direitos, escreva para {email}.
      </p>
      <ul>
        <li>
          <strong>Dados das empresas que usam o sistema</strong> (conta, configurações, serviços, equipe): nós somos o
          controlador.
        </li>
        <li>
          <strong>Dados dos clientes que conversam com uma empresa pelo WhatsApp</strong>: a empresa é a controladora e
          nós tratamos esses dados em nome dela, como operador. Pedidos sobre esses dados podem ser feitos à própria
          empresa ou a nós, e nós encaminhamos.
        </li>
      </ul>

      <h2>Quais dados tratamos</h2>
      <ul>
        <li>
          <strong>Conta da empresa:</strong> e-mail e senha de acesso (a senha nunca é guardada em texto: o provedor de
          autenticação guarda só um resumo criptográfico dela), nome da empresa, endereço, telefone que recebe os
          avisos, serviços, preços, profissionais e horários de trabalho.
        </li>
        <li>
          <strong>Clientes da empresa:</strong> número de WhatsApp, nome informado no WhatsApp ou na conversa, as
          mensagens de texto trocadas com a empresa, os horários marcados e, se a empresa usar, a forma de pagamento
          escolhida (Pix ou no local). Áudios, fotos e vídeos não são guardados: o sistema só registra que foram
          enviados.
        </li>
        <li>
          <strong>Dados de uso:</strong> classificação automática de cada conversa (assunto, prioridade, se precisa de
          uma pessoa) e a quantidade de processamento de IA usada por empresa, para alertas e controle de custo.
        </li>
        <li>
          <strong>Google Agenda (só se a empresa conectar):</strong> veja a seção própria abaixo.
        </li>
      </ul>
      <p>
        Não pedimos nem guardamos CPF, dados de cartão, senhas de clientes ou dados de saúde. A assistente é orientada a
        não coletar esse tipo de informação.
      </p>

      <h2>Para que usamos</h2>
      <ul>
        <li>Responder os clientes da empresa, tirar dúvidas e marcar, remarcar ou cancelar horários.</li>
        <li>Avisar a empresa sobre agendamentos e conversas que precisam de uma pessoa.</li>
        <li>Mostrar à empresa a agenda, as conversas e os alertas no painel.</li>
        <li>Manter o sistema seguro, evitar abuso e calcular o custo do serviço.</li>
      </ul>
      <p>
        As bases legais são a execução do contrato com a empresa, o legítimo interesse em operar e proteger o serviço e,
        quando for o caso, o cumprimento de obrigações legais. Não vendemos dados e não usamos dados para publicidade.
      </p>

      <h2>Atendimento automatizado</h2>
      <p>
        Quem conversa com uma empresa pelo Iris Atende é avisado na primeira resposta de que o atendimento é automático.
        A assistente pode passar a conversa para uma pessoa da empresa quando for preciso, e a equipe pode assumir a
        conversa a qualquer momento.
      </p>

      <h2>Com quem compartilhamos</h2>
      <p>Usamos fornecedores que tratam os dados só para fazer o serviço funcionar:</p>
      <ul>
        <li>
          <strong>Supabase</strong>: banco de dados e autenticação.
        </li>
        <li>
          <strong>Vercel</strong>: hospedagem do site e do painel.
        </li>
        <li>
          <strong>Anthropic</strong>: o modelo de IA (Claude) que lê a conversa e escreve as respostas. Conforme os
          termos comerciais do fornecedor, os dados enviados pela API não são usados para treinar modelos.
        </li>
        <li>
          <strong>WhatsApp</strong>: as mensagens passam pelo WhatsApp, conectado ao número da própria empresa.
        </li>
        <li>
          <strong>Google</strong>: só quando a empresa conecta o Google Agenda.
        </li>
      </ul>
      <p>
        Alguns desses fornecedores mantêm servidores fora do Brasil. Nesses casos, a transferência é feita para executar
        o serviço contratado e com fornecedores que adotam medidas de segurança compatíveis com a LGPD.
      </p>

      <h2>Google Agenda</h2>
      <p>Se a empresa conectar uma conta Google, o Iris Atende pede permissão para:</p>
      <ul>
        <li>
          <strong>Ver o e-mail da conta</strong>, para mostrar no painel qual conta está conectada.
        </li>
        <li>
          <strong>Ver a lista de agendas</strong>, para a empresa escolher em qual agenda os horários entram.
        </li>
        <li>
          <strong>Ver e editar eventos da agenda escolhida</strong>, para criar, atualizar e cancelar os eventos dos
          horários marcados pelo sistema e para saber quais horários já estão ocupados por outros compromissos.
        </li>
      </ul>
      <p>
        Dos outros compromissos da agenda, o sistema usa só o início e o fim, para não oferecer aquele horário. Títulos,
        descrições e participantes desses eventos não são guardados. Os tokens de acesso do Google são guardados
        cifrados e apagados quando a empresa clica em &quot;Desconectar&quot; no painel. A empresa também pode remover o
        acesso a qualquer momento em{" "}
        <a href="https://myaccount.google.com/permissions" target="_blank" rel="noopener noreferrer">
          myaccount.google.com/permissions
        </a>
        .
      </p>
      <p>
        O uso e a transferência, para qualquer outro app, de informações recebidas das APIs do Google pelo Iris Atende
        seguem a{" "}
        <a
          href="https://developers.google.com/terms/api-services-user-data-policy"
          target="_blank"
          rel="noopener noreferrer"
        >
          Política de Dados do Usuário dos Serviços de API do Google
        </a>
        , incluindo os requisitos de Uso Limitado. Os dados do Google não são usados para treinar modelos de IA, não são
        vendidos e não são usados para publicidade.
      </p>

      <h2>Por quanto tempo guardamos</h2>
      <p>
        Guardamos os dados enquanto a empresa usar o serviço. Quando a empresa encerra a conta, os dados dela e dos seus
        clientes são apagados, salvo o que a lei obrigar a manter. Um cliente pode pedir a exclusão das próprias
        conversas a qualquer momento, pela empresa ou pelo contato acima.
      </p>

      <h2>Segurança</h2>
      <p>
        Os dados de cada empresa ficam isolados das demais, o acesso ao painel exige login, as conexões usam HTTPS e as
        credenciais de integração são guardadas cifradas. Nenhum sistema é totalmente imune a falhas; se acontecer um
        incidente que possa causar risco relevante, avisaremos as empresas afetadas e a ANPD, como manda a lei.
      </p>

      <h2>Seus direitos</h2>
      <p>
        Você pode pedir: confirmação de que tratamos seus dados, acesso, correção, anonimização ou exclusão,
        portabilidade, informação sobre com quem compartilhamos e revisão de decisões automatizadas. Escreva para{" "}
        {email}. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).
      </p>

      <h2>Mudanças nesta política</h2>
      <p>
        Se esta política mudar, a data no topo é atualizada. Mudanças importantes são avisadas às empresas pelo painel
        ou por e-mail.
      </p>
    </Documento>
  );
}
