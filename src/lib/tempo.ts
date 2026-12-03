/** Hora atual. Componentes de servidor rodam uma vez por requisição, então ler o relógio na renderização é seguro. */
export function agoraMs(): number {
  return Date.now();
}
