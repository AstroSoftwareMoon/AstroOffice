// Importador de PowerPoint (.pptx) para AstroSlides: textos con formato, formas,
// imágenes, tablas (como texto), fondos de color o imagen y notas del orador.
import JSZip from 'jszip';
import { W, H, newId } from './themes.js';

const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };
const SHAPES = { rect: 'rect', roundRect: 'round', ellipse: 'ellipse', triangle: 'triangle', diamond: 'diamond', hexagon: 'hexagon', star5: 'star', rightArrow: 'arrow', wedgeRoundRectCallout: 'bubble', line: 'line' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const parseXML = (t) => new DOMParser().parseFromString(t, 'application/xml');
const kids = (el, ns, name) => (el ? [...el.childNodes].filter((n) => n.nodeType === 1 && n.namespaceURI === ns && n.localName === name) : []);
const kid = (el, ns, name) => kids(el, ns, name)[0] || null;
const desc = (el, ns, name) => (el ? [...el.getElementsByTagNameNS(ns, name)] : []);
function resolvePath(base, target) {
  const parts = base.split('/'); parts.pop();
  for (const seg of target.split('/')) { if (seg === '..') parts.pop(); else if (seg !== '.') parts.push(seg); }
  return parts.join('/');
}
async function rels(zip, partPath) {
  const p = partPath.replace(/([^/]+)$/, '_rels/$1.rels');
  const f = zip.file(p); if (!f) return {};
  const x = parseXML(await f.async('text'));
  const out = {};
  for (const r of x.getElementsByTagName('Relationship')) out[r.getAttribute('Id')] = { target: r.getAttribute('TargetMode') === 'External' ? null : resolvePath(partPath, r.getAttribute('Target')), type: r.getAttribute('Type') };
  return out;
}

export async function importPptx(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const pres = parseXML(await zip.file('ppt/presentation.xml').async('text'));
  const sz = desc(pres, NS_P, 'sldSz')[0];
  const cx = +(sz?.getAttribute('cx') || 12192000); const cy = +(sz?.getAttribute('cy') || 6858000);
  const k = Math.min(W / cx, H / cy); // píxeles por EMU
  const offX = (W - cx * k) / 2; const offY = (H - cy * k) / 2;
  const presRels = await rels(zip, 'ppt/presentation.xml');

  // Colores del tema (schemeClr)
  const scheme = {};
  const themeRel = Object.values(presRels).find((r) => /theme$/.test(r.type));
  if (themeRel?.target && zip.file(themeRel.target)) {
    const th = parseXML(await zip.file(themeRel.target).async('text'));
    const cs = desc(th, NS_A, 'clrScheme')[0];
    for (const c of cs ? [...cs.childNodes].filter((n) => n.nodeType === 1) : []) {
      const v = c.getElementsByTagNameNS(NS_A, 'srgbClr')[0]?.getAttribute('val') || c.getElementsByTagNameNS(NS_A, 'sysClr')[0]?.getAttribute('lastClr');
      if (v) scheme[c.localName] = '#' + v;
    }
    Object.assign(scheme, { tx1: scheme.dk1, bg1: scheme.lt1, tx2: scheme.dk2, bg2: scheme.lt2 });
  }
  const color = (el) => {
    if (!el) return null;
    const s = kid(el, NS_A, 'srgbClr'); if (s) return '#' + s.getAttribute('val');
    const sc = kid(el, NS_A, 'schemeClr'); if (sc) return scheme[sc.getAttribute('val')] || null;
    const sy = kid(el, NS_A, 'sysClr'); if (sy) return '#' + (sy.getAttribute('lastClr') || '000000');
    return null;
  };
  const media = async (target) => {
    const f = target && zip.file(target); if (!f) return null;
    const ext = target.split('.').pop().toLowerCase();
    if (!MIME[ext]) return null; // EMF/WMF/TIFF no se pueden mostrar
    return `data:${MIME[ext]};base64,${await f.async('base64')}`;
  };
  const box = (sp) => {
    // Las tablas y gráficos guardan la posición en <p:xfrm>; el resto en <a:xfrm>
    const xf = kid(sp, NS_P, 'xfrm') || desc(sp, NS_A, 'xfrm')[0];
    const off = xf && kid(xf, NS_A, 'off'); const ext = xf && kid(xf, NS_A, 'ext');
    if (!off || !ext) return null;
    return { x: Math.round(offX + +off.getAttribute('x') * k), y: Math.round(offY + +off.getAttribute('y') * k), w: Math.max(10, Math.round(+ext.getAttribute('cx') * k)), h: Math.max(6, Math.round(+ext.getAttribute('cy') * k)), rot: Math.round(+(xf.getAttribute('rot') || 0) / 60000) };
  };
  const ptToPx = (hundredthPt) => Math.round((hundredthPt / 100) * 12700 * k);
  const textOf = (txBody) => {
    let html = ''; let maxSz = 0; let align = null; let bold = false;
    for (const p of kids(txBody, NS_A, 'p')) {
      const pPr = kid(p, NS_A, 'pPr');
      const al = pPr?.getAttribute('algn'); if (al && !align) align = { ctr: 'center', r: 'right', just: 'justify', l: 'left' }[al];
      const bullet = pPr && (kid(pPr, NS_A, 'buChar') || kid(pPr, NS_A, 'buAutoNum'));
      let line = '';
      for (const r of [...p.childNodes].filter((n) => n.nodeType === 1)) {
        if (r.localName === 'br') { line += '<br>'; continue; }
        if (r.localName !== 'r' && r.localName !== 'fld') continue;
        const t = kid(r, NS_A, 't')?.textContent || '';
        const rPr = kid(r, NS_A, 'rPr');
        let seg = esc(t);
        if (rPr) {
          const szv = +(rPr.getAttribute('sz') || 0); if (szv > maxSz) maxSz = szv;
          const st = [];
          const c = color(kid(rPr, NS_A, 'solidFill')); if (c) st.push(`color:${c}`);
          if (szv) st.push(`font-size:${ptToPx(szv)}px`);
          if (st.length) seg = `<span style="${st.join(';')}">${seg}</span>`;
          if (rPr.getAttribute('b') === '1') { seg = `<b>${seg}</b>`; bold = true; }
          if (rPr.getAttribute('i') === '1') seg = `<i>${seg}</i>`;
          if (rPr.getAttribute('u') && rPr.getAttribute('u') !== 'none') seg = `<u>${seg}</u>`;
        }
        line += seg;
      }
      html += bullet ? `<ul><li>${line || '<br>'}</li></ul>` : `<div>${line || '<br>'}</div>`;
    }
    return { html: html.replace(/<\/ul><ul>/g, ''), size: maxSz ? ptToPx(maxSz) : null, align, bold };
  };

  const slides = [];
  const order = desc(pres, NS_P, 'sldId').map((s) => presRels[s.getAttributeNS(NS_R, 'id')]?.target).filter(Boolean);
  for (const path of order) {
    const f = zip.file(path); if (!f) continue;
    const x = parseXML(await f.async('text'));
    const r = await rels(zip, path);
    const els = [];
    const handle = async (node) => {
      for (const n of [...node.childNodes].filter((c) => c.nodeType === 1 && c.namespaceURI === NS_P)) {
        if (n.localName === 'grpSp') { await handle(n); continue; }
        const b = box(n);
        const ph = desc(n, NS_P, 'ph')[0]?.getAttribute('type');
        const fallback = ph === 'title' || ph === 'ctrTitle' ? { x: 90, y: 50, w: 1100, h: 120, rot: 0 } : ph === 'subTitle' ? { x: 160, y: 400, w: 960, h: 90, rot: 0 } : { x: 90, y: 190, w: 1100, h: 460, rot: 0 };
        const g = b || (ph != null || desc(n, NS_P, 'nvPr').length ? fallback : null);
        if (!g) continue;
        if (n.localName === 'pic') {
          const embed = desc(n, NS_A, 'blip')[0]?.getAttributeNS(NS_R, 'embed');
          const src = await media(r[embed]?.target);
          if (src) els.push({ id: newId(), type: 'image', src, ...g, fit: 'contain', radius: 0 });
          continue;
        }
        if (n.localName === 'graphicFrame') {
          const rows = desc(n, NS_A, 'tr').map((tr) => '<tr>' + desc(tr, NS_A, 'tc').map((tc) => `<td style="border-bottom:1px solid rgba(127,127,127,.35);padding:6px 8px">${desc(tc, NS_A, 't').map((t) => esc(t.textContent)).join(' ')}</td>`).join('') + '</tr>');
          if (rows.length) els.push({ id: newId(), type: 'text', role: 'body', ...g, text: `<table style="width:100%;border-collapse:collapse">${rows.join('')}</table>`, style: { fontSize: 18, valign: 'top', color: '#1d2030' } });
          continue;
        }
        if (n.localName !== 'sp') continue;
        const spPr = kid(n, NS_P, 'spPr');
        const geom = spPr && kid(spPr, NS_A, 'prstGeom')?.getAttribute('prst');
        const fill = spPr && kid(spPr, NS_A, 'noFill') ? null : color(spPr && kid(spPr, NS_A, 'solidFill'));
        const ln = spPr && kid(spPr, NS_A, 'ln');
        const stroke = ln && !kid(ln, NS_A, 'noFill') ? color(kid(ln, NS_A, 'solidFill')) : null;
        const tx = kid(n, NS_P, 'txBody');
        const t = tx ? textOf(tx) : { html: '', size: null };
        const isTitle = ph === 'title' || ph === 'ctrTitle';
        const style = { fontSize: t.size || (isTitle ? 58 : ph === 'subTitle' ? 32 : 30), align: t.align || (ph === 'ctrTitle' || ph === 'subTitle' ? 'center' : 'left'), valign: isTitle ? 'middle' : 'top', bold: isTitle || undefined, color: '#1d2030' };
        const plainText = t.html.replace(/<[^>]*>/g, '').trim();
        if ((fill || stroke) && geom && SHAPES[geom]) {
          els.push({ id: newId(), type: 'shape', shape: SHAPES[geom], ...g, fill: fill || null, stroke, strokeW: stroke ? 2 : 0, text: plainText ? t.html : '', style: { ...style, fontSize: t.size || 24, valign: 'middle', align: t.align || 'center', color: fill ? '#ffffff' : '#1d2030' } });
        } else if (plainText) {
          els.push({ id: newId(), type: 'text', role: isTitle ? 'title' : ph === 'subTitle' ? 'subtitle' : 'body', ...g, text: t.html, style });
        }
      }
    };
    await handle(desc(x, NS_P, 'spTree')[0] || x.documentElement);
    // Fondo
    let bg = null;
    const bgPr = desc(x, NS_P, 'bgPr')[0];
    if (bgPr) {
      const c = color(kid(bgPr, NS_A, 'solidFill'));
      if (c) bg = { type: 'color', value: c };
      const blip = desc(bgPr, NS_A, 'blip')[0]?.getAttributeNS(NS_R, 'embed');
      const src = blip && (await media(r[blip]?.target));
      if (src) bg = { type: 'image', value: src };
    }
    if (!bg) bg = { type: 'color', value: '#ffffff' };
    // Notas del orador
    let notes = '';
    const nRel = Object.values(r).find((v) => /notesSlide$/.test(v.type));
    if (nRel?.target && zip.file(nRel.target)) {
      const nx = parseXML(await zip.file(nRel.target).async('text'));
      notes = desc(nx, NS_P, 'sp').filter((sp) => desc(sp, NS_P, 'ph')[0]?.getAttribute('type') === 'body').map((sp) => desc(sp, NS_A, 'p').map((p) => desc(p, NS_A, 't').map((t) => t.textContent).join('')).join('\n')).join('\n').trim();
    }
    slides.push({ id: newId(), layout: 'blank', bg, transition: 'fade', notes, els });
  }
  if (!slides.length) throw new Error('El archivo no contiene diapositivas');
  return { theme: 'minimal', slides };
}
