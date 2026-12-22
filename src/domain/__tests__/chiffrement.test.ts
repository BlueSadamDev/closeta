import { chiffrer, dechiffrer, estChiffree, motDePasseValide } from '../chiffrement';

const sel = new Uint8Array(16).fill(7);
const nonce = new Uint8Array(12).fill(3);
const contenu = { sauvegarde: '{"format":"closeta"}', jeton: 'jeton-fictif-123', adresse: 'https://relais.exemple' };

describe('sauvegarde chiffrée', () => {
  it('se déchiffre avec le bon mot de passe et ne montre pas le jeton en clair', async () => {
    const f = await chiffrer(contenu, 'mot-de-passe-test', sel, nonce);
    expect(f).not.toContain('jeton-fictif');
    expect(f).not.toContain('relais.exemple');
    expect(estChiffree(f)).toBe(true);
    expect(await dechiffrer(f, 'mot-de-passe-test')).toEqual({ ok: true, contenu });
  });
  it('refuse un mauvais mot de passe et un fichier modifié', async () => {
    const f = await chiffrer(contenu, 'mot-de-passe-test', sel, nonce);
    expect(await dechiffrer(f, 'autre-mot-de-passe')).toEqual({ ok: false, raison: 'mot_de_passe' });
    const o = JSON.parse(f);
    o.donnees = o.donnees.slice(0, -4) + 'AAAA';
    expect(await dechiffrer(JSON.stringify(o), 'mot-de-passe-test')).toEqual({ ok: false, raison: 'mot_de_passe' });
  });
  it('sans jeton, le jeton reste absent', async () => {
    const f = await chiffrer({ sauvegarde: 'x', jeton: null, adresse: null }, 'mot-de-passe-test', sel, nonce);
    expect(await dechiffrer(f, 'mot-de-passe-test')).toEqual({ ok: true, contenu: { sauvegarde: 'x', jeton: null, adresse: null } });
  });
  it('reconnaît un fichier non chiffré ou illisible', async () => {
    expect(estChiffree('{"format":"closeta","version":5}')).toBe(false);
    expect(estChiffree('pas du json')).toBe(false);
    expect(await dechiffrer('pas du json', 'mot-de-passe-test')).toEqual({ ok: false, raison: 'illisible' });
  });
  it('exige 8 caractères au moins', () => {
    expect(motDePasseValide('1234567')).toBe(false);
    expect(motDePasseValide('12345678')).toBe(true);
  });
});
