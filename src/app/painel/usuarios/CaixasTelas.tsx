"use client";
import { useRef } from "react";
import { GRUPOS, PERFIS, type Grupo } from "@/lib/acesso";

/** Caixinhas "quais telas esta pessoa abre" + atalhos (Só a agenda, Recepção, Tudo). name="tela" em cada caixinha. */
export function CaixasTelas({ marcadas, grupos, id }: { marcadas: Grupo[]; grupos: Grupo[]; id: string }) {
  const caixa = useRef<HTMLFieldSetElement>(null);
  const aplicar = (lista: Grupo[]) => {
    for (const c of caixa.current?.querySelectorAll<HTMLInputElement>('input[name="tela"]') ?? []) {
      c.checked = lista.includes(c.value as Grupo);
    }
  };
  return (
    <fieldset className="caixas-telas" ref={caixa}>
      <legend>O que esta pessoa pode abrir</legend>
      <div className="atalhos-telas">
        {PERFIS.map((p) => (
          <button key={p.nome} type="button" className="secundario" onClick={() => aplicar(p.grupos)}>
            {p.nome}
          </button>
        ))}
      </div>
      <div className="grade-telas">
        {GRUPOS.filter((g) => grupos.includes(g.id)).map((g) => (
          <label key={g.id} htmlFor={`${id}-${g.id}`}>
            <input id={`${id}-${g.id}`} type="checkbox" name="tela" value={g.id} defaultChecked={marcadas.includes(g.id)} />
            <span>
              <strong>{g.nome}</strong>
              <span className="sutil">{g.descricao}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="sutil">Início e Ajuda todos veem. Usuários e a troca de plano são só do dono.</p>
    </fieldset>
  );
}
