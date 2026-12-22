/**
 * Sauvegarde chiffrée (docs/SPEC.md, « Lot 5 », retours d'usage) : le contenu d'un fichier `.closeta`, avec
 * en plus le jeton du relais, est chiffré par un mot de passe (AES-256-GCM, clé dérivée par scrypt).
 * Sans le mot de passe, le fichier est illisible ; il n'existe aucun moyen de le retrouver.
 * Le hasard (sel, nonce) est fourni par l'appelant : ce module reste pur et testable.
 */
import { gcm } from '@noble/ciphers/aes.js';
import { scryptAsync } from '@noble/hashes/scrypt.js';

import { settings } from './settings';

export const FORMAT_CHIFFRE = 'closeta-chiffre';
export const VERSION_CHIFFRE = 1;

/** Ce que contient le fichier une fois déchiffré. */
export type Contenu = { sauvegarde: string; jeton: string | null; adresse: string | null };

const c = settings.sauvegarde.chiffrement;

const versBase64 = (o: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return btoa(s);
};
const depuisBase64 = (b: string): Uint8Array => Uint8Array.from(atob(b), (x) => x.charCodeAt(0));

const cle = (motDePasse: string, sel: Uint8Array) =>
  scryptAsync(new TextEncoder().encode(motDePasse.normalize('NFKC')), sel, { N: c.n, r: c.r, p: c.p, dkLen: 32 });

/** Vrai si le texte est l'enveloppe d'une sauvegarde chiffrée (sans la déchiffrer). */
export function estChiffree(texte: string): boolean {
  try {
    const o: unknown = JSON.parse(texte);
    return typeof o === 'object' && o !== null && (o as { format?: unknown }).format === FORMAT_CHIFFRE;
  } catch {
    return false;
  }
}

export const motDePasseValide = (m: string): boolean => m.length >= c.motDePasseMin && m.length <= 200;

export async function chiffrer(contenu: Contenu, motDePasse: string, sel: Uint8Array, nonce: Uint8Array): Promise<string> {
  const clair = new TextEncoder().encode(JSON.stringify(contenu));
  const donnees = gcm(await cle(motDePasse, sel), nonce).encrypt(clair);
  return JSON.stringify({
    format: FORMAT_CHIFFRE,
    version: VERSION_CHIFFRE,
    sel: versBase64(sel),
    nonce: versBase64(nonce),
    donnees: versBase64(donnees),
  });
}

export type Dechiffrement = { ok: true; contenu: Contenu } | { ok: false; raison: 'illisible' | 'mot_de_passe' | 'version_recente' };

export async function dechiffrer(texte: string, motDePasse: string): Promise<Dechiffrement> {
  let e: { format?: unknown; version?: unknown; sel?: unknown; nonce?: unknown; donnees?: unknown };
  try {
    e = JSON.parse(texte);
  } catch {
    return { ok: false, raison: 'illisible' };
  }
  if (!e || e.format !== FORMAT_CHIFFRE || typeof e.version !== 'number') return { ok: false, raison: 'illisible' };
  if (e.version > VERSION_CHIFFRE) return { ok: false, raison: 'version_recente' };
  if (typeof e.sel !== 'string' || typeof e.nonce !== 'string' || typeof e.donnees !== 'string') return { ok: false, raison: 'illisible' };
  let clair: Uint8Array;
  try {
    clair = gcm(await cle(motDePasse, depuisBase64(e.sel)), depuisBase64(e.nonce)).decrypt(depuisBase64(e.donnees));
  } catch {
    // Mauvais mot de passe ou fichier modifié : GCM ne les distingue pas.
    return { ok: false, raison: 'mot_de_passe' };
  }
  try {
    const o = JSON.parse(new TextDecoder().decode(clair)) as Partial<Contenu>;
    if (typeof o.sauvegarde !== 'string') return { ok: false, raison: 'illisible' };
    return {
      ok: true,
      contenu: {
        sauvegarde: o.sauvegarde,
        jeton: typeof o.jeton === 'string' && o.jeton ? o.jeton : null,
        adresse: typeof o.adresse === 'string' && o.adresse ? o.adresse : null,
      },
    };
  } catch {
    return { ok: false, raison: 'illisible' };
  }
}
