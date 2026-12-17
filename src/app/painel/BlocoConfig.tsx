import Link from "next/link";
import { salvarBloco } from "./acoes-config";
import { PASSOS, type Campo, type IdPasso } from "@/lib/configuracao/campos";

/** Um bloco de configuração da IA (config_ia) dentro de outra tela: título, campos, regras fixas e Salvar. */
export function BlocoConfig({
  id,
  config,
  voltar,
  salvo,
}: {
  id: IdPasso;
  config: Record<string, unknown>;
  voltar: string;
  salvo?: boolean;
}) {
  const p = PASSOS[id];
  return (
    <form action={salvarBloco} className="cartao" id={`bloco-${id}`}>
      <h2>{p.titulo}</h2>
      <p className="sutil">{p.descricao}</p>
      {salvo && <div className="aviso ok">Salvo. Já vale para as próximas mensagens.</div>}
      <input type="hidden" name="passo" value={id} />
      <input type="hidden" name="voltar" value={voltar} />
      {p.campos.map((campo) => (
        <CampoForm key={campo.nome} campo={campo} valor={config[campo.nome]} />
      ))}
      {"fixas" in p && p.fixas && (
        <ul className="fixas" style={{ marginTop: 12 }}>
          {p.fixas.map((f) => (
            <li key={f}>🔒 {f}</li>
          ))}
        </ul>
      )}
      {"links" in p && p.links && (
        <p style={{ marginTop: 10 }}>
          {p.links.map((l, i) => (
            <span key={l.href + l.texto}>
              {i > 0 && " · "}
              <Link href={l.href}>{l.texto}</Link>
            </span>
          ))}
        </p>
      )}
      <div style={{ marginTop: 12 }}>
        <button type="submit">Salvar</button>
      </div>
    </form>
  );
}

function CampoForm({ campo, valor }: { campo: Campo; valor: unknown }) {
  const id = `campo-${campo.nome}`;
  switch (campo.tipo) {
    case "liga":
      return (
        <>
          <label htmlFor={id} style={{ fontWeight: 400 }}>
            <input id={id} type="checkbox" name={campo.nome} defaultChecked={Boolean(valor)} /> {campo.rotulo}
          </label>
          {campo.ajuda && <p className="sutil">{campo.ajuda}</p>}
        </>
      );
    case "numero":
      return (
        <>
          <label htmlFor={id}>{campo.rotulo}</label>
          <input id={id} name={campo.nome} type="number" min={campo.min} max={campo.max} defaultValue={Number(valor ?? 0)} required />
          {campo.ajuda && <p className="sutil">{campo.ajuda}</p>}
        </>
      );
    case "opcoes":
      return (
        <>
          <label htmlFor={id}>{campo.rotulo}</label>
          <select id={id} name={campo.nome} defaultValue={String(valor)}>
            {campo.opcoes.map((n) => (
              <option key={n} value={n}>
                {n} {campo.sufixo}
              </option>
            ))}
          </select>
        </>
      );
    case "curto":
      return (
        <>
          <label htmlFor={id}>{campo.rotulo}</label>
          <input
            id={id}
            name={campo.nome}
            maxLength={campo.max}
            defaultValue={String(valor ?? "")}
            placeholder={campo.placeholder}
            required={!campo.opcional}
          />
          {campo.ajuda && <p className="sutil">{campo.ajuda}</p>}
        </>
      );
    case "texto":
      return (
        <>
          <label htmlFor={id}>{campo.rotulo}</label>
          <textarea
            id={id}
            name={campo.nome}
            maxLength={campo.max}
            defaultValue={String(valor ?? "")}
            placeholder={campo.placeholder}
            style={campo.alto ? { minHeight: 200 } : undefined}
          />
        </>
      );
  }
}
