-- Um login = uma empresa. Clique duplo em "Criar empresa" (11/12/2026) criou duas empresas para o mesmo login,
-- com 3 s de diferença. Agora a função trava por usuário e recusa se ele já é membro de alguma empresa.
create or replace function public.criar_empresa(p_nome text, p_nicho text default 'salao')
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_empresa uuid;
begin
  if auth.uid() is null then
    raise exception 'login necessário';
  end if;
  -- Dois pedidos ao mesmo tempo do mesmo login: o segundo espera o primeiro terminar e então vê a empresa criada.
  perform pg_advisory_xact_lock(hashtext('criar_empresa:' || auth.uid()::text));
  if exists (select 1 from public.membros where usuario_id = auth.uid()) then
    raise exception 'empresa_ja_existe' using errcode = 'P0001';
  end if;
  insert into public.empresas (nome, nicho) values (p_nome, coalesce(p_nicho, 'salao')) returning id into v_empresa;
  insert into public.membros (empresa_id, usuario_id, papel) values (v_empresa, auth.uid(), 'dono');
  insert into public.config_ia (empresa_id) values (v_empresa);
  return v_empresa;
end $$;
revoke all on function public.criar_empresa(text, text) from public;
grant execute on function public.criar_empresa(text, text) to authenticated;
