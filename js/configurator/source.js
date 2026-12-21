/* BORNEXA — configurateur · origine de la demande (champ caché « bron » du formulaire)
   Lue dans l'adresse de la page : paramètres utm ajoutés par Google Ads (suffixe de campagne)
   ou transmis par les liens internes du site (main.js) ; sinon, le site d'où vient le visiteur.
   Rien n'est stocké dans le navigateur (ni cookie, ni stockage local). */

// groupes d'annonces Google Ads (utm_content = {adgroupid}) ; un groupe inconnu garde son numéro
const AD_GROUPS = {
  '198890787013': 'Installatie Algemeen',
  '202324228989': 'Prijs laadpaal',
  '202799603887': 'Smappee'
};

const bare = (h) => String(h || '').toLowerCase().replace(/^www\./, '');

export function sourceLabel(search, referrer, host) {
  const p = new URLSearchParams(search || '');
  const g = (k) => (p.get(k) || '').trim().slice(0, 80);
  const src = g('utm_source'), med = g('utm_medium');
  const ads = (/^google$/i.test(src) && /^(cpc|ppc|paid)/i.test(med))
    || ['gclid', 'gbraid', 'wbraid'].some((k) => p.has(k));
  if (ads) {
    const kw = g('utm_term'), grp = g('utm_content');
    return ['Google Ads', kw && 'mot-clé : ' + kw, grp && 'groupe : ' + (AD_GROUPS[grp] || grp)]
      .filter(Boolean).join(' — ');
  }
  if (src) return [src, med, g('utm_campaign')].filter(Boolean).join(' / ');
  let ref = '';
  try { ref = referrer ? new URL(referrer).hostname : ''; } catch (e) { ref = ''; }
  if (ref && bare(ref) !== bare(host)) {
    return /(^|\.)google\./i.test(ref) ? 'Google (recherche naturelle)' : 'Lien depuis ' + ref;
  }
  return 'Site (accès direct ou recherche naturelle)';
}
