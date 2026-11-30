/**
 * Formatting helpers for the operative report.
 *
 * Separated so they can be tested directly: every one is a pure function of its
 * argument, which is what makes the whole document reproducible.
 */

import { partiesTunis } from '@/lib/tunis';

/** Escapes anything reaching the document, including free-text staff entered. */
export function esc(v: string | null | undefined): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Fixed dd/mm/yyyy, never a locale default.
 *
 * The machine's locale must not change what a legal record says: 03/09 and
 * 09/03 are different days, and a report read elsewhere has to mean what it
 * meant when it was signed.
 */
// On the Tunis wall clock: the device's own zone must not change it either.
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = partiesTunis(d);
  return `${p.j}/${p.mo}/${p.a}`;
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = partiesTunis(d);
  return `${p.j}/${p.mo}/${p.a} ${p.h}:${p.mi}`;
}

export function phaseLabel(phase: string): string {
  if (phase === 'avant_sterilisation') return 'Avant stérilisation';
  if (phase === 'avant_intervention') return 'Avant intervention';
  if (phase === 'apres_intervention') return 'Après intervention';
  return phase;
}
