/** Une ligne de besoin : couverte par les boîtes associées, sinon par la réserve, sinon bloquante. */
export function etatBesoin(b: { quantite: number; associees: number; disponibles: number }): 'prete' | 'a_preparer' | 'bloquante' {
  if (b.associees >= b.quantite) return 'prete';
  return b.associees + b.disponibles >= b.quantite ? 'a_preparer' : 'bloquante';
}
