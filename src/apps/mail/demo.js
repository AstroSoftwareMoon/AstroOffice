// Bandeja de demostración de AstroMail: permite explorar la app sin conectar una cuenta.
const now = Date.now();
const ago = (min) => new Date(now - min * 60000).toISOString();
const ME = { name: 'Tú', address: 'tu@astrooffice.demo' };
const card = (title, body, color = '#3b82f6') => `<div style="max-width:560px;margin:0 auto;font-family:Arial,Helvetica,sans-serif;color:#1d2030">
<div style="background:linear-gradient(135deg,${color},#7c3aed);border-radius:14px 14px 0 0;padding:26px 28px;color:#fff"><div style="font-size:12px;letter-spacing:.15em;opacity:.85">ASTROOFFICE</div><div style="font-size:24px;font-weight:700;margin-top:6px">${title}</div></div>
<div style="border:1px solid #e6e8f0;border-top:0;border-radius:0 0 14px 14px;padding:22px 28px;line-height:1.6">${body}</div></div>`;

function seed() {
  let uid = 100;
  const m = (folder, o) => ({ uid: uid++, folder, seen: false, flagged: false, answered: false, attach: false, to: [ME], cc: [], date: ago(10), messageId: `<${uid}@demo>`, references: [], attachments: [], text: '', ...o });
  return [
    m('INBOX', { subject: '¡Bienvenido a AstroMail! 🚀', from: { name: 'Equipo AstroOffice', address: 'hola@astrooffice.demo' }, date: ago(4), flagged: true,
      html: card('Tu correo, en tu universo', `<p>¡Hola!</p><p>Esta es una <b>bandeja de demostración</b> para que pruebes AstroMail antes de conectar tu cuenta.</p>
      <ul><li>📥 Carpetas, búsqueda y filtros (no leídos, destacados, con adjuntos)</li><li>✍️ Redacción con formato, firmas y adjuntos</li><li>🛡️ Bloqueo de imágenes remotas que se usan para rastrearte</li><li>⌨️ Atajos: <b>R</b> responder, <b>A</b> responder a todos, <b>F</b> reenviar, <b>E</b> archivar, <b>S</b> destacar</li></ul>
      <p style="margin-top:18px"><a href="https://github.com/AstroSoftwareMoon/AstroOffice" style="background:#3b82f6;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700">Ver AstroOffice en GitHub</a></p>`) }),
    m('INBOX', { subject: 'Reunión del jueves: orden del día', from: { name: 'Laura Martínez', address: 'laura@constelacion.demo' }, date: ago(52), cc: [{ name: 'Bruno Díaz', address: 'bruno@constelacion.demo' }], attach: true,
      attachments: [{ index: 0, filename: 'orden-del-dia.pdf', contentType: 'application/pdf', size: 184320 }, { index: 1, filename: 'presupuesto.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 48200 }],
      html: `<p>Hola,</p><p>Os adjunto el orden del día para la reunión del <b>jueves a las 10:00</b> en la sala Andrómeda:</p><ol><li>Revisión del sprint</li><li>Presupuesto del trimestre (ver hoja adjunta)</li><li>Lanzamiento de la versión 1.0</li></ol><p>¿Podéis confirmar asistencia?</p><p>Un abrazo,<br>Laura</p>` }),
    m('INBOX', { subject: 'Tu factura de noviembre ya está disponible', from: { name: 'Nébula Cloud', address: 'facturas@nebula.demo' }, date: ago(60 * 5), seen: true,
      html: card('Factura de noviembre', `<table style="width:100%;border-collapse:collapse;font-size:14px"><tr><td style="padding:8px 0;border-bottom:1px solid #eee">Plan Pro (mensual)</td><td style="text-align:right;border-bottom:1px solid #eee">12,00 €</td></tr><tr><td style="padding:8px 0;border-bottom:1px solid #eee">Almacenamiento extra 100 GB</td><td style="text-align:right;border-bottom:1px solid #eee">2,50 €</td></tr><tr><td style="padding:10px 0"><b>Total</b></td><td style="text-align:right"><b>14,50 €</b></td></tr></table><p style="color:#64748b;font-size:12px">El cargo se realizará el día 5.</p>`, '#0ea5e9') }),
    m('INBOX', { subject: 'Fotos del viaje 🌄', from: { name: 'Carla Ruiz', address: 'carla.ruiz@correo.demo' }, date: ago(60 * 26), seen: true, attach: true, answered: true,
      attachments: [{ index: 0, filename: 'atardecer.jpg', contentType: 'image/jpeg', size: 2405000 }, { index: 1, filename: 'montaña.jpg', contentType: 'image/jpeg', size: 3120000 }],
      text: '¡Hola!\n\nTe paso un par de fotos del fin de semana. El atardecer desde el mirador fue increíble.\n\n¿Repetimos el mes que viene?\n\nCarla' }),
    m('INBOX', { subject: 'Novedades de diciembre: 5 consejos de productividad', from: { name: 'Boletín Órbita', address: 'boletin@orbita.demo' }, date: ago(60 * 30),
      html: `<div style="max-width:560px;margin:0 auto;font-family:Georgia,serif"><img src="https://tracking.orbita.demo/pixel.gif?u=123" width="1" height="1" alt=""><img src="https://cdn.orbita.demo/cabecera.png" alt="Cabecera del boletín" style="width:100%;height:120px;background:#eef"><h2>5 consejos para empezar el mes</h2><p>1. Planifica la semana el lunes. 2. Agrupa los correos en dos franjas al día. 3. Usa plantillas. 4. Desconecta notificaciones. 5. Celebra lo conseguido.</p></div>` }),
    m('INBOX', { subject: 'Confirmación de tu reserva', from: { name: 'Hotel Estrella Polar', address: 'reservas@estrellapolar.demo' }, date: ago(60 * 50), seen: true,
      html: card('Reserva confirmada ✔', '<p>Habitación doble · 2 noches<br><b>Entrada:</b> 12 de diciembre, 15:00<br><b>Salida:</b> 14 de diciembre, 12:00</p><p>Código de reserva: <b>EP-48213</b></p>', '#10b981') }),
    m('INBOX', { subject: 'Re: propuesta de diseño', from: { name: 'Andrea Solís', address: 'andrea@nebulalabs.demo' }, date: ago(60 * 75), seen: true, text: '¡Me encanta la segunda opción! Ajustaría un poco el contraste del botón principal.\n\nAndrea' }),
    m('\\Sent', { subject: 'Re: Fotos del viaje 🌄', from: ME, to: [{ name: 'Carla Ruiz', address: 'carla.ruiz@correo.demo' }], date: ago(60 * 24), seen: true, text: '¡Qué pasada! Sí, ¡repetimos seguro!' }),
    m('\\Archive', { subject: 'Contrato firmado', from: { name: 'Gestoría Luna', address: 'info@gestorialuna.demo' }, date: ago(60 * 24 * 12), seen: true, text: 'Adjuntamos el contrato firmado por ambas partes.' }),
    m('\\Junk', { subject: '¡¡Has ganado un crucero espacial!!', from: { name: 'Premios', address: 'premio@sospechoso.demo' }, date: ago(60 * 24 * 2), html: '<p>Haz clic <a href="http://sospechoso.demo/premio">aquí</a> para reclamar tu premio.</p>' }),
  ];
}

export function demoBackend() {
  const msgs = seed();
  const folders = [['INBOX', 'Bandeja de entrada', '\\Inbox'], ['Enviados', 'Enviados', '\\Sent'], ['Borradores', 'Borradores', '\\Drafts'], ['Archivo', 'Archivo', '\\Archive'], ['Spam', 'Spam', '\\Junk'], ['Papelera', 'Papelera', '\\Trash'], ['Trabajo', 'Trabajo', null]];
  const pathOf = (key) => (key.startsWith('\\') ? folders.find((f) => f[2] === key)?.[0] : key);
  for (const x of msgs) x.folder = pathOf(x.folder);
  return {
    demo: true,
    accounts: async () => [{ id: 'demo', name: 'Cuenta de demostración', email: ME.address, color: '#3b82f6', signature: 'Enviado desde AstroMail', secure: true }],
    folders: async () => folders.map(([path, name, special]) => ({ path, name, special, delimiter: '/', unseen: msgs.filter((m) => m.folder === path && !m.seen).length, total: msgs.filter((m) => m.folder === path).length })),
    list: async ({ folder, query }) => {
      let items = msgs.filter((m) => m.folder === folder);
      if (query) { const q = query.toLowerCase(); items = items.filter((m) => (m.subject + m.from.name + m.from.address + (m.text || '') + (m.html || '')).toLowerCase().includes(q)); }
      items = [...items].sort((a, b) => b.date.localeCompare(a.date));
      return { total: items.length, items: items.map(({ html, text, attachments, ...rest }) => rest) };
    },
    get: async ({ uid }) => { const m = msgs.find((x) => x.uid === uid); m.seen = true; return { ...m, key: 'demo', from: [m.from] }; },
    flag: async ({ uids, flag, on }) => { for (const m of msgs) if (uids.includes(m.uid)) { if (flag === '\\Seen') m.seen = on; if (flag === '\\Flagged') m.flagged = on; } return true; },
    move: async ({ uids, dest }) => { const p = pathOf(dest); for (const m of msgs) if (uids.includes(m.uid)) m.folder = p || 'Papelera'; return true; },
    send: async (m) => { msgs.push({ uid: Date.now(), folder: 'Enviados', subject: m.subject || '(Sin asunto)', from: ME, to: [{ name: '', address: m.to }], cc: [], date: new Date().toISOString(), seen: true, flagged: false, attach: !!m.attachments?.length, html: m.html, text: m.text, attachments: [], messageId: '', references: [] }); return true; },
    saveAttachment: async () => { throw new Error('En la demostración los adjuntos no se pueden descargar.'); },
  };
}
