"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { CAPITULOS, DURACAO_TREINAMENTO, enderecoDoPlayer, tempo } from "@/lib/treinamento";

/** Vídeo de treinamento com capítulos. Nada é carregado do YouTube antes de a pessoa clicar. */
export function Treinamento({ video }: { video: string }) {
  const [capitulo, setCapitulo] = useState<number | null>(null);
  const quadro = useRef<HTMLDivElement>(null);

  function tocar(i: number) {
    setCapitulo(i);
    quadro.current?.scrollIntoView({ block: "nearest" });
  }

  return (
    <section className="cartao" id="treinamento">
      <h2>Vídeo de treinamento</h2>
      <p className="sutil">
        Todas as telas explicadas em {DURACAO_TREINAMENTO}. Assista inteiro ou clique em um capítulo para ir direto ao assunto.
      </p>
      <div className="treinamento">
        <div className="treinamento-quadro" ref={quadro}>
          {capitulo === null ? (
            <button type="button" className="treinamento-capa" onClick={() => tocar(0)} aria-label="Assistir ao treinamento">
              <Image src="/ajuda/treinamento.jpg" alt="" fill sizes="(max-width: 900px) 100vw, 640px" unoptimized />
              <span className="treinamento-play" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="30" height="30">
                  <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
                </svg>
              </span>
            </button>
          ) : (
            // referrerPolicy: o painel não manda referência a outros sites, mas o YouTube exige saber quem incorpora.
            <iframe
              key={capitulo}
              src={enderecoDoPlayer(video, CAPITULOS[capitulo].inicio)}
              title={`Treinamento do Iris Atende: ${CAPITULOS[capitulo].titulo}`}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          )}
        </div>
        <ol className="treinamento-capitulos" aria-label="Capítulos do vídeo">
          {CAPITULOS.map((c, i) => (
            <li key={c.inicio}>
              <button type="button" onClick={() => tocar(i)} aria-current={capitulo === i ? "true" : undefined}>
                <span>{c.titulo}</span>
                <time>{tempo(c.inicio)}</time>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <p className="sutil treinamento-nota">O vídeo toca pelo YouTube. Empresas, clientes e telefones mostrados são fictícios.</p>
    </section>
  );
}
