/* BORNEXA — configurateur · envoi de la demande
   Identique à l'ancien formulaire : Netlify Forms (→ Make → Notion), notification EmailJS,
   conversions GA4, et repli « contact direct » si rien ne répond à temps (jamais de faux succès).
   Photos réduites avant l'envoi (photos.js) ; délai 10 s, 30 s avec photos. Si la réponse
   arrive après l'écran de repli, l'écran de confirmation le remplace.
   Origine de la demande (annonce Google Ads, autre site, accès direct) : champ caché « bron » (source.js). */
import { clearOutside, clearHidden, emailParams, invalidContact } from './steps.js';
import { dict } from './i18n.js';
import { formBody, hasFiles } from './photos.js';
import { sourceLabel } from './source.js';

// origine de la visite, lue une seule fois à l'arrivée sur la page
const SOURCE = sourceLabel(location.search, document.referrer, location.hostname);

export function wireSubmit(form, ctx) {
  const btn = form.querySelector('#btn-submit');
  let sending = false, leadTracked = false;

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (sending) return;
    const lang = ctx.lang(), d = dict(lang);

    // validation des champs obligatoires (messages en ligne, focus sur le premier)
    const bad = invalidContact(form);
    for (const n of ['naam', 'telefoon', 'email']) {
      const el = form.elements[n];
      const ko = bad.includes(el);
      el.closest('.float-g').classList.toggle('is-invalid', ko);
      el.setAttribute('aria-invalid', ko ? 'true' : 'false');
    }
    if (bad.length) { bad[0].focus(); return; }

    sending = true;
    btn.disabled = true;
    const label = btn.innerHTML;
    btn.textContent = d.sending;
    clearOutside(form, ctx.flow());
    clearHidden(form);
    form.elements.lang.value = lang;
    if (form.elements.bron) form.elements.bron.value = SOURCE;
    const params = emailParams(form, lang, d);

    let state = '';                              // '' en cours · 'fallback' · 'ok'
    const finish = () => { if (state === 'ok') return; state = 'ok'; ctx.onSuccess(); track(); };
    const fallback = () => {
      if (state) return; state = 'fallback';
      sending = false; btn.disabled = false; btn.innerHTML = label;
      ctx.onFallback(d);
    };
    const safety = setTimeout(fallback, hasFiles(form) ? 30000 : 10000);

    // notification e-mail (EmailJS) — au mieux, ne bloque jamais l'envoi
    try {
      if (window.emailjs && typeof window.emailjs.send === 'function') {
        window.emailjs.send('service_jnr5z6q', lang === 'fr' ? 'template_8dpqasa' : 'template_trlr0zo', params, { publicKey: 'PIcG3UIV6sB7i2kl2' }).catch(() => {});
      }
    } catch (err) { /* rien */ }

    // enregistrement du lead (Netlify Forms, photos réduites) + confirmation
    formBody(form)
      .catch(() => new FormData(form))
      .then((body) => fetch('/', { method: 'POST', body }))
      .then((r) => { clearTimeout(safety); (r && r.ok) ? finish() : fallback(); })
      .catch(() => { clearTimeout(safety); fallback(); });
  });

  // les messages d'erreur disparaissent dès que le champ est corrigé
  form.addEventListener('input', (e) => {
    const g = e.target.closest && e.target.closest('.float-g.is-invalid');
    if (g && e.target.checkValidity()) { g.classList.remove('is-invalid'); e.target.setAttribute('aria-invalid', 'false'); }
  });

  // Conversion : événements GA4 importés dans Google Ads (mêmes noms qu'avant)
  function track() {
    if (leadTracked || typeof window.gtag !== 'function') return;
    leadTracked = true;
    // paramètres non personnels pour savoir quelles régions / prestations / marques convertissent
    // (à enregistrer comme dimensions personnalisées dans GA4 ; la province seulement, jamais le code postal)
    const v = (n) => { const el = form.elements[n]; return el ? String(el.value || '').slice(0, 100) : ''; };
    const pc = v('postcode').trim();
    const region = /^1[0-2][0-9]{2}$/.test(pc) ? 'brussel' : /^1[3-4][0-9]{2}$/.test(pc) ? 'brabant-wallon'
      : /^(1[5-9]|3[0-4])[0-9]{2}$/.test(pc) ? 'vlaams-brabant' : /^2[0-9]{3}$/.test(pc) ? 'antwerpen'
      : /^3[5-9][0-9]{2}$/.test(pc) ? 'limburg' : /^[4-7][0-9]{3}$/.test(pc) ? 'wallonie'
      : /^[89][0-9]{3}$/.test(pc) ? 'west-oost-vlaanderen' : 'onbekend';
    window.gtag('event', 'generate_lead', {
      currency: 'EUR', value: 1,
      lead_path: v('Type_Aanvraag'), lead_project: v('Type_Project'), lead_service: v('Type_Service'),
      lead_brand: v('Gewenst_Merk_Borne'), lead_network: v('Type_Installatie'), lead_battery: v('thuisbatterij'), lead_inverter: v('omvormer_type'), lead_region: region
    });
    window.gtag('event', 'SUBMIT_LEAD_FORM', { currency: 'EUR', value: 1 });
    // Google Ads : conversion PRINCIPALE « Devisaanvraag verzonden » — seulement après la confirmation
    // de l'enregistrement (Netlify OK), jamais au simple clic sur le bouton
    window.gtag('event', 'conversion', {
      send_to: 'AW-18373323504/380zCN_BvsUdEPDVirlE', value: 1.0, currency: 'EUR',
      transaction_id: 'devis-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)
    });
  }
}

/* écran de repli : contact direct (téléphone / WhatsApp) */
export function fallbackScreen(d) {
  const el = document.createElement('div');
  el.className = 'cfg-fallback';
  el.innerHTML = `<h3>${d.fallbackTitle}</h3><p>${d.fallbackMsg}</p>` +
    '<div class="cfg-fallback-btns"><a href="tel:+32460203839" class="cfg-next">☎ +32 460 20 38 39</a>' +
    '<a href="https://wa.me/32489247760" target="_blank" rel="noopener noreferrer" class="cfg-wa">WhatsApp</a></div>';
  return el;
}
