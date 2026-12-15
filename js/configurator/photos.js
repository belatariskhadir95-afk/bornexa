/* BORNEXA — configurateur · photos réduites avant l'envoi
   Une photo de smartphone pèse 3 à 15 Mo : l'envoi dépassait la limite de Netlify Forms
   ou le délai de 10 s, et le visiteur voyait « Verzending onzeker » (cas Van Wezel, 15/12/2026).
   - chaque image de plus de 900 Ko est réduite à 2000 px de côté au maximum (JPEG 82 %) ;
   - si la réduction échoue (format illisible, ex. HEIC hors Safari), le fichier d'origine part ;
   - si l'ensemble dépasse encore 7 Mo, les plus gros fichiers sont retirés et signalés dans
     « bericht » : la demande et les coordonnées arrivent toujours. */

const PHOTO_FIELDS = ['foto_bord', 'foto_teller', 'foto_locatie'];
const MAX_SIDE = 2000;
const QUALITY = 0.82;
const SHRINK_FROM = 900 * 1024;
const MAX_TOTAL = 7 * 1024 * 1024;
const SHRINK_TIMEOUT = 8000;

export const hasFiles = (form) =>
  PHOTO_FIELDS.some((n) => { const el = form.elements[n]; return !!(el && el.files && el.files.length); });

/* lecture en data: URL — la CSP du site (_headers) autorise img-src data:, pas blob: */
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('decode'));
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* renvoie { blob, name } : la version réduite, ou le fichier d'origine */
async function shrink(file) {
  const same = { blob: file, name: file.name };
  if (file.size <= SHRINK_FROM || !/^image\//.test(file.type) || /gif|svg/.test(file.type)) return same;
  try {
    const img = await loadImage(file);
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return same;
    const k = Math.min(1, MAX_SIDE / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';                    // fond blanc : une image PNG transparente ne devient pas noire
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', QUALITY));
    if (!blob || blob.size >= file.size) return same;
    return { blob, name: (file.name.replace(/\.[^.]*$/, '') || 'foto') + '.jpg' };
  } catch (err) {
    return same;
  }
}

const withTimeout = (p, ms, fallback) =>
  Promise.race([p, new Promise((res) => setTimeout(() => res(fallback), ms))]);

/* corps de l'envoi Netlify : le formulaire tel quel, photos réduites */
export async function formBody(form) {
  const fd = new FormData(form);
  const sent = [];
  for (const n of PHOTO_FIELDS) {
    const el = form.elements[n];
    const file = el && el.files && el.files[0];
    if (!file) continue;
    const out = await withTimeout(shrink(file), SHRINK_TIMEOUT, { blob: file, name: file.name });
    if (out.blob !== file) fd.set(n, out.blob, out.name);
    sent.push({ n, name: out.name, size: out.blob.size });
  }
  let total = sent.reduce((s, x) => s + x.size, 0);
  const dropped = [];
  for (const x of sent.sort((a, b) => b.size - a.size)) {
    if (total <= MAX_TOTAL) break;
    fd.delete(x.n);
    dropped.push(x.name);
    total -= x.size;
  }
  if (dropped.length) {
    const note = '[Fichier trop lourd, non transmis : ' + dropped.join(', ') + ']';
    fd.set('bericht', [String(fd.get('bericht') || '').trim(), note].filter(Boolean).join('\n'));
  }
  return fd;
}
