-- Escrita por tela: até aqui a RLS só olhava a empresa. Um usuário convidado com acesso só à Agenda conseguia,
-- chamando a API do Supabase direto com o próprio login (fora do painel), apagar serviços, profissionais e
-- clientes, mudar a IA e ler todas as conversas. Agora a escrita (e a leitura das mensagens) segue os mesmos
-- grupos de telas de membros.telas que o painel já usa (src/lib/acesso.ts). Dono e convidado "todas as telas"
-- (telas null) continuam podendo tudo dentro da própria empresa.

-- true se o usuário logado é da empresa e é dono, tem todas as telas ou tem um dos grupos pedidos.
-- Lista vazia = só dono ou "todas as telas".
create or replace function public.posso_editar(p_empresa uuid, p_grupos text[])
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.membros m
    where m.usuario_id = auth.uid()
      and m.empresa_id = p_empresa
      and (m.papel = 'dono' or m.telas is null or m.telas && p_grupos)
  )
$$;
revoke all on function public.posso_editar(uuid, text[]) from public, anon;
grant execute on function public.posso_editar(uuid, text[]) to authenticated;

-- Cadastros (tela Serviços, Profissionais, Quartos, Mesas): todos da empresa leem; só quem tem "cadastros" escreve.
do $$
declare t text;
begin
  foreach t in array array[
    'profissionais', 'servicos', 'profissional_servicos', 'horarios_trabalho', 'bloqueios',
    'quartos', 'mesas', 'mesa_horarios'
  ] loop
    execute format('drop policy if exists %1$s_membros on public.%1$I', t);
    execute format('drop policy if exists %1$s_leitura on public.%1$I', t);
    execute format('drop policy if exists %1$s_insercao on public.%1$I', t);
    execute format('drop policy if exists %1$s_edicao on public.%1$I', t);
    execute format('drop policy if exists %1$s_exclusao on public.%1$I', t);
    execute format(
      'create policy %1$s_leitura on public.%1$I for select to authenticated
         using (empresa_id in (select public.minhas_empresas()))', t);
    execute format(
      'create policy %1$s_insercao on public.%1$I for insert to authenticated
         with check (public.posso_editar(empresa_id, array[''cadastros'']))', t);
    execute format(
      'create policy %1$s_edicao on public.%1$I for update to authenticated
         using (public.posso_editar(empresa_id, array[''cadastros'']))
         with check (public.posso_editar(empresa_id, array[''cadastros'']))', t);
    execute format(
      'create policy %1$s_exclusao on public.%1$I for delete to authenticated
         using (public.posso_editar(empresa_id, array[''cadastros'']))', t);
  end loop;
end $$;

-- Clientes: quem atende cadastra e corrige o nome; apagar, só o dono (ou "todas as telas").
drop policy if exists clientes_membros on public.clientes;
drop policy if exists clientes_leitura on public.clientes;
drop policy if exists clientes_insercao on public.clientes;
drop policy if exists clientes_edicao on public.clientes;
drop policy if exists clientes_exclusao on public.clientes;
create policy clientes_leitura on public.clientes for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
create policy clientes_insercao on public.clientes for insert to authenticated
  with check (public.posso_editar(empresa_id, array['agenda', 'conversas', 'reservas', 'ia']));
create policy clientes_edicao on public.clientes for update to authenticated
  using (public.posso_editar(empresa_id, array['agenda', 'conversas', 'reservas', 'ia']))
  with check (public.posso_editar(empresa_id, array['agenda', 'conversas', 'reservas', 'ia']));
create policy clientes_exclusao on public.clientes for delete to authenticated
  using (public.posso_editar(empresa_id, array[]::text[]));

-- Configuração da IA: tela IA, Dados da empresa (Pix) e Quartos/Mesas (regras de reserva). As colunas continuam
-- limitadas pelos grants (migrações 0004 em diante); a linha é criada por criar_empresa.
drop policy if exists config_ia_membros on public.config_ia;
drop policy if exists config_ia_leitura on public.config_ia;
drop policy if exists config_ia_edicao on public.config_ia;
create policy config_ia_leitura on public.config_ia for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
create policy config_ia_edicao on public.config_ia for update to authenticated
  using (public.posso_editar(empresa_id, array['ia', 'empresa', 'cadastros']))
  with check (public.posso_editar(empresa_id, array['ia', 'empresa', 'cadastros']));

-- Dados da empresa: tela "Empresa e conexões".
drop policy if exists empresas_edicao on public.empresas;
create policy empresas_edicao on public.empresas for update to authenticated
  using (public.posso_editar(id, array['empresa']))
  with check (public.posso_editar(id, array['empresa']));

-- Conversas e alertas: assumir/devolver a conversa e resolver alerta, só com "conversas".
drop policy if exists conversas_edicao on public.conversas;
create policy conversas_edicao on public.conversas for update to authenticated
  using (public.posso_editar(empresa_id, array['conversas']))
  with check (public.posso_editar(empresa_id, array['conversas']));

drop policy if exists classificacoes_resolver on public.classificacoes;
create policy classificacoes_resolver on public.classificacoes for update to authenticated
  using (public.posso_editar(empresa_id, array['conversas']))
  with check (public.posso_editar(empresa_id, array['conversas']));

-- O texto das conversas só para quem tem "conversas". (O Relatório conta mensagens pelo servidor.)
drop policy if exists mensagens_leitura on public.mensagens;
create policy mensagens_leitura on public.mensagens for select to authenticated
  using (public.posso_editar(empresa_id, array['conversas']));
