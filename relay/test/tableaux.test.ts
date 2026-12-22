import { describe, expect, it } from 'vitest';
import { lireTableauxTailles } from '../src/tableaux';

const colonnes = `<table><tr><th>Taille</th><th>Tour de poitrine</th><th>Épaules</th><th>Longueur</th><th>Manche</th></tr>
<tr><td>S</td><td>52</td><td>44,5</td><td>68</td><td>62</td></tr>
<tr><td>M</td><td>54-56</td><td>46</td><td>70</td><td></td></tr></table>`;

describe('lireTableauxTailles', () => {
  it('lit un tableau à colonnes et ignore fourchettes et cases vides', () => {
    expect(lireTableauxTailles(colonnes, 'haut')).toEqual({
      tailles: [
        { taille: 'S', mesures: { poitrine: 52, epaules: 44.5, longueur: 68, manche: 62 } },
        { taille: 'M', mesures: { epaules: 46, longueur: 70 } },
      ],
    });
  });
  it('lit un tableau renversé (tailles en colonnes)', () => {
    const html = `<table><tr><td>Taille</td><td>S</td><td>M</td></tr><tr><td>Waist</td><td>38</td><td>40</td></tr><tr><td>Inseam</td><td>78</td><td>80</td></tr></table>`;
    expect(lireTableauxTailles(html, 'bas').tailles[1]).toEqual({ taille: 'M', mesures: { taille: 40, entrejambe: 80 } });
  });
  it('ignore une colonne en pouces', () => {
    const html = `<table><tr><th>Size</th><th>Chest (inches)</th></tr><tr><td>S</td><td>20</td></tr></table>`;
    expect(lireTableauxTailles(html, 'haut').tailles).toEqual([]);
  });
  it('sans tableau : liste vide', () => {
    expect(lireTableauxTailles('<p>rien</p>', 'haut').tailles).toEqual([]);
  });
});
