"use client";

/** Botão de excluir que pede confirmação antes de enviar o formulário. */
export function BotaoExcluir({ nome }: { nome: string }) {
  return (
    <button
      type="submit"
      className="perigo"
      onClick={(e) => {
        if (!confirm(`Excluir o serviço "${nome}"? Isso não pode ser desfeito.`)) e.preventDefault();
      }}
    >
      Excluir
    </button>
  );
}
