'use strict';
{
/* ================= utilidades ================= */
const API = ((window.WB_CONFIG || {}).apiUrl || '').trim();
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const moneyV = n => fmt.format(Math.round(+n || 0));   // siempre visible (la venta que estás haciendo)
let priv = true;                                         // modo privado: valores ocultos
const money = n => priv ? '$ •••••' : moneyV(n);
const TZ = 'America/Bogota';
const dkF = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const today = () => dkF.format(new Date());
const keyDate = k => new Date(k + 'T12:00:00-05:00');
const addDays = (k, n) => dkF.format(new Date(keyDate(k).getTime() + n * 864e5));
const daysBetween = (a, b) => Math.round((keyDate(b) - keyDate(a)) / 864e5);
const longDay = k => new Intl.DateTimeFormat('es-CO', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(keyDate(k));
const shortDay = k => new Intl.DateTimeFormat('es-CO', { timeZone: TZ, day: 'numeric', month: 'short' }).format(keyDate(k));
const num = v => Math.max(0, parseInt(String(v ?? '').replace(/\D/g, ''), 10) || 0);
const normal = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const digits = s => String(s || '').replace(/\D/g, '').slice(-10);
const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const LS = {
  get(k, d) { try { const v = localStorage.getItem('wb_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('wb_' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem('wb_' + k); } catch {} }
};
const PAYS = ['Efectivo', 'Nequi', 'Daviplata', 'Transferencia'];
const TIPOS = {
  compra:   { t: 'Compra para el negocio', s: -1, h: 'Insumos y materiales: harina, pollo, empaques, gas…' },
  personal: { t: 'Gasto personal', s: -1, h: 'Cuando toman parte de la utilidad para comprarse algo.' },
  boda:     { t: 'Pago de la boda', s: -1, h: 'Salón, vestido, anillos, fotógrafo… lo que ya pagaron de la boda.' },
  aporte:   { t: 'Aporte', s: 1, h: 'Dinero que meten aparte al ahorro (por ejemplo, un ahorro que ya tenían).' }
};
const MSG_COBRO = `¡Hola [persona]! Espero que estés muy bien 😊 Te escribo para recordarte el pago de los pasteles, que quedó pendiente: son $[valor].

Estos son mis medios de pago:

Nequi
📱 Número: 3226522758
🔑 Llave: @NEQUIERY61

Cuando hagas el pago, envíame el comprobante, por favor. ¡Gracias! 😊`;
const MSG_PEDIDO = `¡Hola [persona]! 😊 Tu pedido de [detalle] está listo para el [fecha].

Valor pendiente: $[valor].

¡Gracias por tu compra!`;
const EYE_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M2 12s3.6-7 10-7c2 0 3.7.7 5.1 1.6M22 12s-3.6 7-10 7c-2 0-3.7-.7-5.1-1.6"/><path d="M3 21 21 3"/></svg>';
const PERIODS = [['hoy', 'Hoy'], ['semana', 'Semana'], ['mes', 'Mes'], ['todo', 'Todo'], ['rango', 'Fechas']];

/* ================= estado ================= */
let D = LS.get('data', null), Q = LS.get('queue', []), pin = LS.get('pin', ''), me = LS.get('me', null);
let X = {};
let cart = {}, seller = LS.get('seller', ''), client = null, modo = 'todo', metodo = LS.get('metodo', 'Efectivo');
let P = { pv: 'mes', pm: 'mes', pp: 'todo', ...LS.get('periodos', {}) }, R = { pv: {}, pm: {}, pp: {}, ...LS.get('rangos', {}) }, fSeller = '', fEstado = 'todas', fQ = '', openSale = null, payForm = null, masTab = 'clientes', openCli = null;
let movTipo = 'compra', movQuien = '', toastT = null, undoFn = null, syncing = false, lastOk = 0;
let autoDay = today(), hiddenAt = 0, unlocked = false; // unlocked: ya se puso el PIN en esta sesión (solo en memoria)
priv = LS.get('ocultar', true);
for (const k of ['pv', 'pm', 'pp']) if (!['hoy', 'semana', 'mes', 'todo', 'rango'].includes(P[k])) P[k] = k === 'pp' ? 'todo' : 'mes';
let separar = false;
let tipo = 'venta', editing = null, editFrom = 'ventas', pendTab = '', delivForm = null;
// lo que llevas escrito en un formulario abierto: así una sincronización no lo borra ni lo vuelve a marcar
let formEstado = {}, toPedForm = null;

/* ================= servidor ================= */
async function call(accion, datos) {
  const r = await fetch(API, { method: 'POST', body: JSON.stringify({ pin, accion, datos }), redirect: 'follow' });
  if (!r.ok) throw new Error('red');
  const j = await r.json();
  if (j.error) { const e = new Error(j.error); e.server = true; e.code = j.code; throw e; }
  return j;
}

function setNet(state, txt) {
  const n = $('#net');
  n.className = state;
  const pend = Q.length ? ` · ${plural(Q.length, 'cambio', 'cambios')} por enviar` : '';
  $('#netT').textContent = txt || (state === 'off' ? 'Sin conexión' + pend : state === 'sync' ? 'Sincronizando…' : `Hola, ${me ? me.nombre : ''} · Al día` + pend);
}

async function sync() {
  if (syncing || !pin) return;
  syncing = true;
  setNet('sync');
  try {
    for (;;) {
      const batch = Q.slice(0, 25);
      const j = await call(batch.length ? 'lote' : 'datos', { ops: batch });
      Q = Q.slice(batch.length); LS.set('queue', Q);
      (j.resultados || []).forEach(r => {
        if (!r || !r.error) return;
        if (/Operación desconocida/.test(r.error)) { toast('Falta actualizar Apps Script: pega el Code.gs nuevo y publica una "Nueva versión".'); if (r.op === 'qr') LS.del('qr'); }
        else toast('No se guardó: ' + r.error);
      });
      D = j.datos; me = j.yo; LS.set('data', D); LS.set('me', me);
      Q.forEach(applyLocal);
      lastOk = Date.now();
      if (!Q.length) break;
    }
    for (const c of ['breb', 'nequi']) {
      const k = QRK[c], v = D.config[k.ver], q = LS.get(k.ls, null);
      if (q && q.ver === 'local' && v && v !== 'local') LS.set(k.ls, { ver: v, data: q.data });   // el QR que subí aquí ya está en la hoja
      if (v && v !== 'local' && (!LS.get(k.ls, null) || LS.get(k.ls, null).ver !== v)) loadQR(c);
    }
    setNet('ok');
  } catch (e) {
    if (e.code === 'pin') { syncing = false; logout('Tu PIN ya no es válido. Vuelve a entrar.'); return; }
    if (e.server) { toast(e.message); setNet('ok'); } else setNet('off');
  }
  syncing = false;
  render();
}

/** Encola un cambio: se ve al instante y se envía en cuanto haya internet. */
function queue(op, datos) {
  const o = { op, datos };
  Q.push(o); LS.set('queue', Q);
  applyLocal(o);
  render();
  sync();
}

function applyLocal({ op, datos: d }) {
  if (!D) return;
  const up = (arr, obj) => { const i = arr.findIndex(x => x.id === obj.id); if (i >= 0) arr[i] = { ...arr[i], ...obj }; else arr.push(obj); };
  if (op === 'venta') {
    if (D.ventas.some(v => v.id === d.id)) return;
    let cid = d.clienteId || '';
    if (d.nuevoCliente) { cid = d.nuevoCliente.id; up(D.clientes, { id: cid, nombre: d.nuevoCliente.nombre, telefono: d.nuevoCliente.telefono || '', nota: '' }); }
    const total = d.items.reduce((a, i) => a + i.precio * i.cant, 0);
    D.ventas.push({ id: d.id, fecha: d.fecha, clienteId: cid, vendedorId: d.vendedorId, total, items: d.items, nota: d.nota || '',
                    detalle: d.items.map(i => `${i.cant}× ${i.nombre}`).join(', '), pend: true,
                    estado: d.estado === 'pedido' ? 'pedido' : 'entregada', fechaPedido: d.estado === 'pedido' ? d.fechaPedido : '' });
    if (d.pago && d.pago.monto > 0) D.pagos.push({ id: d.pago.id, ventaId: d.id, fecha: d.pago.fecha, monto: Math.min(d.pago.monto, total), metodo: d.pago.metodo, pend: true });
  } else if (op === 'editarVenta') {
    const v = D.ventas.find(x => x.id === d.id); if (!v) return;
    let cid = d.clienteId || '';
    if (d.nuevoCliente) { cid = d.nuevoCliente.id; up(D.clientes, { id: cid, nombre: d.nuevoCliente.nombre, telefono: d.nuevoCliente.telefono || '', nota: '' }); }
    Object.assign(v, { fecha: d.fecha, clienteId: cid, vendedorId: d.vendedorId, items: d.items, nota: d.nota || '', pend: true,
      total: d.items.reduce((a, i) => a + i.precio * i.cant, 0), detalle: d.items.map(i => `${i.cant}× ${i.nombre}`).join(', ') });
  } else if (op === 'entregar') {
    const v = D.ventas.find(x => x.id === d.id); if (!v) return;
    if (d.estado === 'pedido') Object.assign(v, { estado: 'pedido', fecha: d.fecha || v.fecha, fechaPedido: v.fechaPedido || v.fecha, pend: true });
    else Object.assign(v, { estado: 'entregada', fecha: d.fecha, pend: true });
    if (d.pago && d.pago.monto > 0 && !D.pagos.some(p => p.id === d.pago.id)) D.pagos.push({ ...d.pago, ventaId: d.id, pend: true });
  } else if (op === 'pago') {
    if (!D.pagos.some(p => p.id === d.id)) D.pagos.push({ ...d, pend: true });
  } else if (op === 'borrarPago') D.pagos = D.pagos.filter(p => p.id !== d.id);
  else if (op === 'borrarVenta') { D.ventas = D.ventas.filter(v => v.id !== d.id); D.pagos = D.pagos.filter(p => p.ventaId !== d.id); }
  else if (op === 'cliente') up(D.clientes, { id: d.id, nombre: d.nombre, telefono: d.telefono || '', nota: d.nota || '' });
  else if (op === 'borrarCliente') D.clientes = D.clientes.filter(c => c.id !== d.id);
  else if (op === 'producto') up(D.productos, { id: d.id, nombre: d.nombre, precio: d.precio, costo: d.costo, activo: d.activo !== false, ...(D.productos.some(p => p.id === d.id) ? {} : { orden: D.productos.length }) });
  else if (op === 'moverProducto') {
    const L = sortedProducts(), i = L.findIndex(p => p.id === d.id), j = i + (d.dir < 0 ? -1 : 1);
    if (i >= 0 && j >= 0 && j < L.length) { [L[i], L[j]] = [L[j], L[i]]; L.forEach((p, k) => p.orden = k); }
  } else if (op === 'borrarProducto') D.productos = D.productos.filter(p => p.id !== d.id);
  else if (op === 'persona') {
    const o = { id: d.id, nombre: d.nombre };
    if ('admin' in d) o.admin = d.admin; if ('activo' in d) o.activo = d.activo;
    if (!D.personas.some(p => p.id === d.id)) Object.assign(o, { admin: !!d.admin, activo: true });
    up(D.personas, o);
  } else if (op === 'movimiento') { if (!D.movimientos.some(m => m.id === d.id)) D.movimientos.push({ ...d, pend: true }); }
  else if (op === 'borrarMovimiento') D.movimientos = D.movimientos.filter(m => m.id !== d.id);
  else if (op === 'config') D.config = { ...D.config, ...d };
  else if (op === 'qr') D.config = { ...D.config, [QRK[d.cual === 'nequi' ? 'nequi' : 'breb'].ver]: 'local' };
  else if (op === 'qrBorrar') D.config = { ...D.config, [QRK[d.cual === 'nequi' ? 'nequi' : 'breb'].ver]: '' };
}

/* ================= derivados ================= */
function derive() {
  X = { cli: {}, per: {}, pagosDe: {}, pagado: {}, saldo: {}, venta: {} };
  D.clientes.forEach(c => X.cli[c.id] = c);
  D.personas.forEach(p => X.per[p.id] = p);
  D.pagos.forEach(p => (X.pagosDe[p.ventaId] ||= []).push(p));
  D.ventas.forEach(v => {
    X.venta[v.id] = v;
    const s = (X.pagosDe[v.id] || []).reduce((a, p) => a + p.monto, 0);
    X.pagado[v.id] = s; X.saldo[v.id] = Math.max(0, v.total - s);
  });
  const cobrado = D.pagos.reduce((a, p) => a + p.monto, 0);
  const mv = t => D.movimientos.filter(m => m.tipo === t).reduce((a, m) => a + m.monto, 0);
  X.bal = { cobrado, compra: mv('compra'), personal: mv('personal'), boda: mv('boda'), aporte: mv('aporte') };
  X.bal.disponible = cobrado + X.bal.aporte - X.bal.compra - X.bal.personal - X.bal.boda;
  X.bal.utilidad = cobrado - X.bal.compra;
  X.bal.deben = D.ventas.filter(isSale).reduce((a, v) => a + X.saldo[v.id], 0);
  X.ped = D.ventas.filter(v => v.estado === 'pedido').sort((a, b) => a.fecha.localeCompare(b.fecha));
}
const isSale = v => v.estado !== 'pedido';
const cliName = id => (X.cli[id] && X.cli[id].nombre) || (id ? 'Cliente' : 'Sin cliente');
const perName = id => (X.per[id] && X.per[id].nombre) || '—';
const sortedProducts = () => [...D.productos].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0) || a.nombre.localeCompare(b.nombre));
const activePeople = () => D.personas.filter(p => p.activo !== false);
/** Rango [desde, hasta] de un periodo. sec = 'pv' (Ventas), 'pm' (Dinero) o 'pp' (Pendientes), para "Fechas". */
function range(k, sec) {
  const t = today();
  if (k === 'hoy') return [t, t];
  if (k === 'semana') { const lun = addDays(t, -((keyDate(t).getUTCDay() + 6) % 7)); return [lun, addDays(lun, 6)]; }   // lunes a domingo
  if (k === 'mes') return [t.slice(0, 8) + '01', addDays(addDays(t.slice(0, 8) + '28', 7).slice(0, 8) + '01', -1)];
  if (k === 'rango') {
    const r = R[sec] || {}, d = r.d || '0000-00-00', h = r.h || '9999-12-31';
    return d <= h ? [d, h] : [h, d];
  }
  return ['0000-00-00', '9999-12-31'];
}
const inR = (f, sec) => { const [a, b] = range(P[sec], sec); return f >= a && f <= b; };
const findDup = (nombre, tel, except) => {
  const n = normal(nombre), t = digits(tel);
  return D.clientes.find(c => c.id !== except && (normal(c.nombre) === n || (t.length >= 7 && digits(c.telefono) === t)));
};

/* ================= render ================= */
function render() {
  if (!D || !me) return;
  derive();
  $('#hsave').hidden = false; $('#eye').hidden = false; document.body.classList.add('dentro');
  $('#hAhorro').textContent = money(X.bal.disponible);
  $('#eye').innerHTML = priv ? EYE_OFF : EYE_ON;
  $('#eye').setAttribute('aria-label', priv ? 'Mostrar valores' : 'Ocultar valores');
  document.body.classList.toggle('priv', priv);
  const nDue = new Set(D.ventas.filter(v => isSale(v) && X.saldo[v.id] > 0).map(v => v.clienteId)).size + X.ped.length;
  $('#dueN').hidden = !nDue; $('#dueN').textContent = nDue;
  if (!syncing) setNet($('#net').className === 'off' ? 'off' : 'ok');
  renderPeriods(); renderVender(); renderCobrar(); renderVentas(); renderDinero(); renderMas();
}
/** Debajo de los botones: las fechas "desde / hasta" cuando se elige "Fechas", o el rango que se está viendo. */
function rangoHtml(sec) {
  const k = P[sec], r = R[sec] || {};
  if (k === 'rango') return `<div class="rango" data-sec="${sec}"><label>Desde<input type="date" data-rd="d" value="${r.d || ''}"></label><label>Hasta<input type="date" data-rd="h" value="${r.h || ''}"></label></div>`;
  if (k === 'todo') return '';
  const [a, b] = range(k, sec);
  return `<div class="rangotxt">${a === b ? esc(longDay(a)) : `Del ${esc(shortDay(a))} al ${esc(shortDay(b))}`}${sec === 'pp' ? ' · incluye los atrasados' : ''}</div>`;
}
function renderPeriods() {
  for (const c of $$('.periods')) {
    c.innerHTML = PERIODS.map(([k, l]) => `<button class="chip${P[c.dataset.k] === k ? ' on' : ''}" data-per="${k}">${l}</button>`).join('');
    let box = c.nextElementSibling;
    if (!box || !box.classList.contains('rangobox')) { box = document.createElement('div'); box.className = 'rangobox'; c.after(box); }
    if (!box.contains(document.activeElement)) box.innerHTML = rangoHtml(c.dataset.k);
  }
}

/* ---------- Vender ---------- */
function renderVender() {
  const ev = editing && X.venta[editing];
  if (editing && !ev) editing = null;
  const esPedido = ev ? ev.estado === 'pedido' : tipo === 'pedido';
  $('#editBar').hidden = !ev;
  if (ev) { $('#editT').textContent = `Editando ${ev.estado === 'pedido' ? 'pedido' : 'venta'} de ${cliName(ev.clienteId)}`; $('#editS').textContent = `Pagos ya registrados: ${moneyV(X.pagado[ev.id])}. Los pagos no cambian aquí.`; }
  $('#tipoRow').hidden = !!ev;
  for (const b of $$('#tipoRow [data-tipo]')) b.classList.toggle('on', b.dataset.tipo === tipo);
  $('#pagoBlock').hidden = !!ev;
  $('#vFechaL').textContent = esPedido ? 'Fecha de entrega' : 'Fecha de la venta';
  $('#abonoL').textContent = esPedido ? '¿Cuánto dio de anticipo?' : '¿Cuánto abonó?';
  const ml = esPedido ? ['Pagó todo', 'Dio anticipo', 'Paga al entregar'] : ['Pagó todo', 'Abonó', 'Queda debiendo'];
  $$('#modes button').forEach((b, i) => b.textContent = ml[i]);
  $('#noCli').textContent = esPedido ? 'Los pedidos necesitan cliente.' : 'Sin cliente: solo para ventas que se pagan completas.';
  const ppl = activePeople();
  if (!ppl.some(p => p.id === seller)) seller = (ppl.find(p => p.id === me.id) || ppl[0] || {}).id || '';
  $('#vSellers').innerHTML = ppl.map(p => `<button class="chip${p.id === seller ? ' on' : ''}" data-seller="${esc(p.id)}">${esc(p.nombre)}</button>`).join('');
  // cliente
  if (client) {
    const c = client.nuevo || X.cli[client.id] || {};
    const debe = client.id ? D.ventas.filter(v => isSale(v) && v.clienteId === client.id).reduce((a, v) => a + X.saldo[v.id], 0) : 0;
    $('#cliSel').innerHTML = `<div class="picked"><div><b>${esc(c.nombre)}</b><small class="muted">${esc(c.telefono || '')}${client.nuevo ? ' · cliente nuevo' : ''}${debe ? ' · ya debe ' + money(debe) : ''}</small></div><button class="link" data-act="cliClear">Cambiar</button></div>`;
  } else $('#cliSel').innerHTML = '';
  $('#cliPick').hidden = !!client;
  if (!client) renderCres();
  // productos
  const act = sortedProducts().filter(p => p.activo !== false);
  const sinPrecio = act.filter(p => !p.precio);
  $('#vNote').innerHTML = !act.length ? '<div class="card">Aún no hay productos. <a class="link" href="#mas" data-goto="productos">Agrégalos en Más › Productos</a></div>'
    : sinPrecio.length ? `<div class="card warn">Falta el precio de: ${sinPrecio.map(p => esc(p.nombre)).join(', ')}. <a class="link" href="#mas" data-goto="productos">Ponles precio</a></div>` : '';
  $('#tiles').innerHTML = act.map(p => {
    const q = cart[p.id] ? cart[p.id].cant : 0;
    return `<div class="tile${q ? ' has' : ''}" data-pid="${esc(p.id)}"><span class="nm">${esc(p.nombre)}</span><span class="pr">${moneyV(p.precio)}</span>
      <div class="qty"><button class="minus" aria-label="Quitar uno" ${q ? '' : 'disabled'}>−</button><span>${q}</span><button class="plus" aria-label="Agregar uno">+</button></div></div>`;
  }).join('');
  const ord = Object.fromEntries(sortedProducts().map((p, i) => [p.id, i]));
  $('#lines').innerHTML = Object.entries(cart).sort((a, b) => (ord[a[0]] ?? 999) - (ord[b[0]] ?? 999)).map(([k, c]) => {
    const p = D.productos.find(x => x.id === c.pid);
    return `<div class="line"><div class="ln">${esc(c.nombre)}<small>${p && c.precio !== p.precio ? 'Precio normal ' + moneyV(p.precio) : ''}</small></div><span class="st">${moneyV(c.precio * c.cant)}</span>
      <div class="lq"><button data-lq="-1" data-k="${esc(k)}" aria-label="Quitar uno">−</button><span>${c.cant}</span><button data-lq="1" data-k="${esc(k)}" aria-label="Agregar uno">+</button></div>
      <label>c/u <input inputmode="numeric" data-money aria-label="Precio por unidad de ${esc(c.nombre)}" value="${miles(c.precio) || 0}" data-price="${esc(k)}"></label></div>`;
  }).join('');
  for (const b of $$('#modes button')) b.classList.toggle('on', b.dataset.m === modo);
  $('#abonoRow').hidden = modo !== 'abono';
  $('#metodoRow').hidden = modo === 'debe';
  $('#metodos').innerHTML = PAYS.map(m => `<button class="chip${m === metodo ? ' on' : ''}" data-metodo="${m}">${m}</button>`).join('');
  if (!$('#vFecha').value) $('#vFecha').value = today();
  if (esPedido) $('#vFecha').removeAttribute('max'); else $('#vFecha').max = today();
  updateTotal();
}
function pedidoExistente() {
  if (editing || tipo !== 'pedido' || !client || !client.id) return null;
  const f = $('#vFecha').value;
  return D.ventas.find(v => v.estado === 'pedido' && v.clienteId === client.id && v.fecha === f) || null;
}
function cartTotal() { let t = 0, u = 0; for (const id in cart) { t += cart[id].precio * cart[id].cant; u += cart[id].cant; } return { t, u }; }
function updateTotal() {
  const { t, u } = cartTotal();
  $('#tTotal').textContent = moneyV(t);
  $('#tUnits').textContent = u ? plural(u, 'unidad', 'unidades') : 'Toca un producto para agregarlo';
  let w = '';
  const ab = num($('#abono').value);
  const ev = editing && X.venta[editing], esPedido = ev ? ev.estado === 'pedido' : tipo === 'pedido';
  if (!seller) w = 'Agrega una persona en Más › Personas.';
  else if (u && esPedido && !client) w = 'Para un pedido, elige o crea el cliente.';
  else if (ev && u && t < X.pagado[ev.id]) w = `Ya pagó ${moneyV(X.pagado[ev.id])}: el total no puede quedar menor. Quita un pago desde Ventas si hace falta.`;
  else if (ev && u && !client && t > X.pagado[ev.id]) w = 'Para dejar saldo pendiente, elige el cliente.';
  else if (!ev && u && modo !== 'todo' && !client) w = 'Para dejar saldo pendiente, elige o crea el cliente.';
  else if (!ev && u && modo === 'abono' && (!ab || ab >= t)) w = ab >= t && t ? 'El valor es igual o mayor al total: usa "Pagó todo".' : 'Escribe cuánto pagó.';
  const fv = $('#vFecha').value, otro = fv && fv !== today() && !esPedido, futura = otro && fv > today();
  $('#vFechaW').hidden = !otro;
  $('#esPedidoB').hidden = !futura || !!ev;
  if (futura) { $('#vFechaWt').textContent = `El ${shortDay(fv)} todavía no llega: una venta es de hoy o de antes. Si lo vas a entregar ese día, es un pedido.`; if (!w) w = ev ? 'Una venta entregada no puede tener fecha futura.' : ' '; }
  else if (otro) $('#vFechaWt').textContent = `Ojo: la fecha es ${shortDay(fv)}${fv.slice(0, 4) !== today().slice(0, 4) ? ' de ' + fv.slice(0, 4) : ''}, no hoy.`;
  $('#vWarn').textContent = w;
  const ex = pedidoExistente();
  $('#mergeNote').hidden = !ex;
  if (ex) $('#mergeNote').innerHTML = separar
    ? `<span>Se creará un pedido aparte para ${esc(cliName(ex.clienteId))}.</span><button class="link" data-act="mergeOn">Sumar al pedido que ya tiene</button>`
    : `<span><b>${esc(cliName(ex.clienteId))} ya tiene un pedido para el ${esc(shortDay(ex.fecha))}:</b> ${esc(ex.detalle)}. Lo que agregues se suma a ese pedido.</span><button class="link" data-act="mergeOff">Crear pedido aparte</button>`;
  $('#vSave').disabled = !u || !!w;
  const lbl = ev ? 'Guardar cambios' : ex && !separar ? 'Sumar al pedido' : esPedido ? 'Registrar pedido' : 'Registrar venta';
  $('#vSave').textContent = u ? `${lbl} · ${moneyV(t)}` : lbl;
}
function renderCres() {
  const raw = $('#cq').value, q = normal(raw), qd = raw.replace(/\D/g, '');
  let list;
  if (!q) {
    const last = {};
    [...D.ventas].sort((a, b) => (b.creado || b.fecha).localeCompare(a.creado || a.fecha)).forEach(v => { if (v.clienteId && !last[v.clienteId]) last[v.clienteId] = 1; });
    list = Object.keys(last).slice(0, 5).map(id => X.cli[id]).filter(Boolean);
  } else list = D.clientes.filter(c => normal(c.nombre).includes(q) || (qd.length >= 3 && digits(c.telefono).includes(qd))).slice(0, 7);
  const exact = q && D.clientes.some(c => normal(c.nombre) === q);
  $('#cres').innerHTML = (!q && list.length ? '<div class="muted sm" style="margin-top:8px">Recientes</div>' : '') +
    list.map(c => {
      const debe = D.ventas.filter(v => isSale(v) && v.clienteId === c.id).reduce((a, v) => a + X.saldo[v.id], 0);
      return `<button data-act="cliPick" data-id="${esc(c.id)}"><span>${esc(c.nombre)}<br><small>${esc(c.telefono)}</small></span><small>${debe ? 'Debe ' + money(debe) : ''}</small></button>`;
    }).join('') +
    (q && !exact ? `<button class="new" data-act="cliNew">+ Crear cliente nuevo: “${esc(raw.trim())}”</button>` : '');
  $('#noCli').hidden = !!q;
}
function checkNewCli() {
  const d = findDup($('#ncN').value, $('#ncT').value);
  $('#ncW').innerHTML = d ? `Ya existe <b>${esc(d.nombre)}</b>${d.telefono ? ' (' + esc(d.telefono) + ')' : ''}. <button class="link" data-act="cliPick" data-id="${esc(d.id)}">Usar ese cliente</button>` : '';
  return d;
}
function saveSale() {
  const { t, u } = cartTotal();
  if (!u) return;
  const fecha = $('#vFecha').value || today();
  const items = Object.values(cart).filter(c => c.cant > 0).map(c => ({ pid: c.pid, nombre: c.nombre, precio: c.precio, cant: c.cant }));
  const d = { id: editing || newId('v'), fecha, vendedorId: seller, items, nota: $('#vNota').value.trim() };
  if (client && client.nuevo) d.nuevoCliente = client.nuevo; else if (client) d.clienteId = client.id;
  LS.set('seller', seller);
  if (editing) {
    const back = editFrom;
    resetVender();
    queue('editarVenta', d);
    toast('Cambios guardados');
    location.hash = '#' + back;
    return;
  }
  const esPedido = tipo === 'pedido';
  const monto = modo === 'todo' ? t : modo === 'abono' ? num($('#abono').value) : 0;
  const ex = pedidoExistente();
  if (ex && !separar) {
    const its = (ex.items || []).map(i => ({ ...i }));
    for (const n of items) { const m = its.find(i => i.pid === n.pid && i.precio === n.precio); if (m) m.cant += n.cant; else its.push(n); }
    const nombre = cliName(ex.clienteId), fe = shortDay(ex.fecha);
    LS.set('metodo', metodo);
    resetVender();
    queue('editarVenta', { id: ex.id, fecha: ex.fecha, vendedorId: ex.vendedorId, clienteId: ex.clienteId, items: its, nota: [ex.nota, d.nota].filter(Boolean).join(' · ') });
    if (monto > 0) queue('pago', { id: newId('g'), ventaId: ex.id, monto, fecha: today(), metodo });
    toast(`Sumado al pedido de ${nombre} para el ${fe} · ${moneyV(t)}`);
    scrollTo({ top: 0 });
    return;
  }
  if (esPedido) { d.estado = 'pedido'; d.fechaPedido = today(); }
  if (monto > 0) d.pago = { id: newId('g'), monto, fecha: esPedido ? today() : fecha, metodo };
  LS.set('metodo', metodo);
  resetVender();
  queue('venta', d);
  toast(`${esPedido ? 'Pedido' : 'Venta'} registrad${esPedido ? 'o' : 'a'} · ${moneyV(t)}`, () => queue('borrarVenta', { id: d.id }));
  scrollTo({ top: 0 });
}
function resetVender() {
  cart = {}; client = null; modo = 'todo'; editing = null; tipo = 'venta'; separar = false;
  $('#vNota').value = ''; $('#abono').value = ''; $('#cq').value = ''; $('#vFecha').value = today(); $('#newCli').hidden = true;
}
function startEdit(id, from) {
  const v = X.venta[id]; if (!v) return;
  editing = id; editFrom = from; cart = {};
  (v.items || []).forEach((i, n) => { const k = cart[i.pid] ? i.pid + '_' + n : (i.pid || 'x' + n); cart[k] = { pid: i.pid, nombre: i.nombre, precio: i.precio, cant: i.cant }; });
  client = v.clienteId ? { id: v.clienteId } : null;
  seller = v.vendedorId;
  $('#vFecha').value = v.fecha; $('#vNota').value = v.nota || ''; $('#cq').value = ''; $('#newCli').hidden = true;
  location.hash = '#vender';
  render(); scrollTo({ top: 0 });
}

/* ---------- Cobrar ---------- */
function topedFormHtml(v) {
  return `<form class="payf" data-form="toped" data-id="${esc(v.id)}"><div class="sm">¿Era un pedido? Pasa a <b>Pendientes › Por entregar</b>. Los pagos que tenga se conservan como anticipo.</div>
    <label>Fecha de entrega<input type="date" name="fecha" value="${formEstado.fecha || (v.fecha > today() ? v.fecha : addDays(today(), 1))}"></label>
    <div class="acts" style="margin:0"><button class="btn dark" type="submit">Pasar a pedido</button><button class="btn" type="button" data-act="toPedClose">Cancelar</button></div></form>`;
}
function payFormHtml(max) {
  return `<form class="payf" data-form="pay"><div class="row2"><label>Monto que pagó<input name="monto" inputmode="numeric" data-money value="${formEstado.monto ?? miles(max)}"></label><label>Fecha del pago<input type="date" name="fecha" value="${formEstado.fecha || today()}" max="${today()}"></label></div>
    <div class="chips">${PAYS.map(m => `<button type="button" class="chip${m === metodo ? ' on' : ''}" data-pm="${m}">${m}</button>`).join('')}</div>
    <div class="acts" style="margin:0"><button class="btn dark" type="submit">Guardar pago</button><button class="btn" type="button" data-act="payClose">Cancelar</button></div></form>`;
}
function pendingByClient(filtro) {
  const g = {};
  D.ventas.filter(v => isSale(v) && X.saldo[v.id] > 0 && (!filtro || filtro(v))).forEach(v => (g[v.clienteId] ||= []).push(v));
  return Object.entries(g).map(([cid, vs]) => ({ cid, vs: vs.sort((a, b) => a.fecha.localeCompare(b.fecha)), debe: vs.reduce((a, v) => a + X.saldo[v.id], 0) }))
    .sort((a, b) => a.vs[0].fecha.localeCompare(b.vs[0].fecha));
}
const numFmt = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const miles = n => (+n ? numFmt.format(Math.round(+n)) : '');
// puntos de mil mientras se escribe un valor (15000 -> 15.000), sin mover el cursor
document.addEventListener('input', e => {
  const t = e.target;
  if (!t.matches || !t.matches('[data-money]')) return;
  const antes = t.value.slice(0, t.selectionStart ?? t.value.length).replace(/\D/g, '').length;
  const n = t.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  t.value = n ? numFmt.format(+n) : '';
  let pos = 0, c = 0;
  while (pos < t.value.length && c < antes) { if (/\d/.test(t.value[pos])) c++; pos++; }
  try { t.setSelectionRange(pos, pos); } catch {}
}, true);
function fillMsg(tpl, c, x) {
  const persona = String(c && c.nombre || '').trim().split(/\s+/)[0] || '';
  return String(tpl).replace(/\[(persona|nombre)\]/gi, persona).replace(/\[valor\]/gi, numFmt.format(Math.round(x.valor || 0)))
    .replace(/\[detalle\]/gi, x.detalle || '').replace(/\[fecha\]/gi, x.fecha || '');
}
const tplCobro = () => (D.config.msgCobro || '').trim() || MSG_COBRO;
const tplPedido = () => (D.config.msgPedido || '').trim() || MSG_PEDIDO;
/** Botón de WhatsApp. tipo: 'cobro' | 'pedido' | '' (solo abre el chat). */
function waLink(c, tipo, x) {
  const d = digits(c && c.telefono);
  if (d.length !== 10) return '';
  const msg = tipo === 'cobro' ? fillMsg(tplCobro(), c, x) : tipo === 'pedido' ? fillMsg(tplPedido(), c, x) : `¡Hola ${String(c.nombre).split(' ')[0]}!`;
  return `<a class="link" href="https://wa.me/57${d}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">WhatsApp</a>`;
}
function sumItems(vs) {
  const o = {};
  vs.forEach(v => (v.items || []).forEach(i => o[i.nombre] = (o[i.nombre] || 0) + i.cant));
  return Object.entries(o).sort((a, b) => b[1] - a[1]);
}
function whenLabel(f) {
  const d = daysBetween(today(), f);
  return d < 0 ? `Atrasado ${plural(-d, 'día', 'días')}` : d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : longDay(f);
}
/** Pedidos del periodo elegido en Pendientes. Hoy, Semana y Mes incluyen los atrasados (siguen por entregar). */
function enPeriodoPed(v) {
  const k = P.pp;
  if (k === 'todo') return true;
  const [a, b] = range(k, 'pp');
  return k === 'rango' ? v.fecha >= a && v.fecha <= b : v.fecha <= b;
}
function renderPedidos() {
  const L = X.ped.filter(enPeriodoPed), t = today(), m = addDays(t, 1), w = addDays(t, 6);
  const resumen = vs => sumItems(vs).map(([n, q]) => `${q} ${esc(n)}`).join(' · ');
  const semana = L.filter(v => v.fecha <= w);
  $('#pedSum').innerHTML = semana.length ? `<div class="prod"><div class="lab" style="margin:0">Próximos 7 días (incluye atrasados) · ${plural(semana.length, 'pedido', 'pedidos')}</div><b>${resumen(semana)}</b></div>` : '';
  const dias = [];
  const late = L.filter(v => v.fecha < t);
  if (late.length) dias.push({ cls: 'late', t: 'Atrasados', vs: late });
  [...new Set(L.filter(v => v.fecha >= t).map(v => v.fecha))].sort().forEach(f => {
    const nom = longDay(f), cap = nom.charAt(0).toUpperCase() + nom.slice(1);
    dias.push({ cls: '', t: f === t ? 'Hoy · ' + nom : f === m ? 'Mañana · ' + nom : cap, vs: L.filter(v => v.fecha === f), late: false });
  });
  $('#pedList').innerHTML = L.length ? dias.map(g => `<div class="dayhead ${g.cls}"><h3>${esc(g.t)}</h3><div><b>${resumen(g.vs)}</b><span class="muted sm"> · ${plural(g.vs.length, 'pedido', 'pedidos')}</span></div></div>` +
    g.vs.map(v => {
      const c = X.cli[v.clienteId], saldo = X.saldo[v.id], ab = X.pagado[v.id];
      return `<div class="debtor"><div class="dh"><div><b>${esc(cliName(v.clienteId))}</b><div class="muted sm">${g.cls === 'late' ? esc(whenLabel(v.fecha)) + ' · ' + esc(shortDay(v.fecha)) + ' · ' : ''}vende ${esc(perName(v.vendedorId))}${v.pend ? ' · por enviar' : ''}</div></div><div class="amt" style="color:var(--ink)">${money(v.total)}</div></div>
        <div style="margin-top:8px;font-weight:700">${esc(v.detalle)}</div>${v.nota ? `<div class="muted sm">${esc(v.nota)}</div>` : ''}
        <div class="sm" style="margin-top:4px">${ab ? `Anticipo ${money(ab)} · ` : ''}${saldo ? `<b style="color:var(--coral)">Falta ${money(saldo)}</b>` : '<span class="badge ok">Pagado</span>'}</div>
        ${(X.pagosDe[v.id] || []).map(p => `<div class="pl sm"><span>Pago ${esc(shortDay(p.fecha))} · ${esc(p.metodo || '')}${p.pend ? ' · por enviar' : ''}</span><span><b>${money(p.monto)}</b> <button class="link" data-act="delPay" data-id="${esc(p.id)}">Quitar</button></span></div>`).join('')}
        ${delivForm === v.id ? `<form class="payf" data-form="deliv" data-id="${esc(v.id)}" style="margin-top:10px"><label>Fecha de entrega<input type="date" name="fecha" value="${formEstado.fecha || t}" max="${t}"></label>
          ${saldo ? `<label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" name="pago" ${formEstado.pago === false ? '' : 'checked'} style="width:22px;height:22px"> Pagó lo que faltaba (${moneyV(saldo)})</label>
          <div class="chips"${formEstado.pago === false ? ' hidden' : ''}>${PAYS.map(x => `<button type="button" class="chip${x === metodo ? ' on' : ''}" data-pm="${x}">${x}</button>`).join('')}</div>` : ''}
          <div class="acts" style="margin:0"><button class="btn dark" type="submit">Confirmar entrega</button><button class="btn" type="button" data-act="delivClose">Cancelar</button></div></form>`
        : payForm && payForm.scope === 'v' && payForm.id === v.id ? '<p class="muted sm" style="margin:10px 0 4px">Pago antes de entregar: el pedido sigue en Por entregar.</p>' + payFormHtml(saldo)
        : `<div class="acts"><button class="btn dark sm" data-act="delivOpen" data-id="${esc(v.id)}">Entregado</button>${saldo ? `<button class="btn sm" data-act="payOpen" data-scope="v" data-id="${esc(v.id)}">Registrar pago</button>` : ''}<button class="btn sm" data-act="edit" data-id="${esc(v.id)}">Editar</button><button class="btn red sm" data-act="delSale" data-id="${esc(v.id)}">Cancelar pedido</button>${waLink(c, 'pedido', { valor: saldo, detalle: v.detalle, fecha: longDay(v.fecha) })}</div>`}
      </div>`;
    }).join('')).join('') : '<div class="empty">No hay pedidos por entregar.</div>';
}
function renderCobrar() {
  const tab = pendTab || (X.ped.length ? 'entregar' : 'cobrar');
  for (const b of $$('#pendTabs [data-pt]')) {
    b.classList.toggle('on', b.dataset.pt === tab);
    const n = b.dataset.pt === 'entregar' ? X.ped.filter(enPeriodoPed).length : pendingByClient(v => inR(v.fecha, 'pp')).length;
    b.textContent = (b.dataset.pt === 'entregar' ? 'Por entregar' : 'Por cobrar') + (n ? ` (${n})` : '');
  }
  $('#pPed').hidden = tab !== 'entregar'; $('#pDue').hidden = tab !== 'cobrar';
  renderPedidos();
  const G = pendingByClient(v => inR(v.fecha, 'pp')), tot = G.reduce((a, g) => a + g.debe, 0);
  $('#dueSum').innerHTML = G.length ? `<div class="kpis" style="margin-top:0"><div class="kpi main"><span>Les deben en total</span><b>${money(tot)}</b></div><div class="kpi"><span>Clientes con saldo</span><b>${G.length}</b></div></div>` : '';
  $('#dueList').innerHTML = G.length ? G.map(g => {
    const c = X.cli[g.cid], dias = daysBetween(g.vs[0].fecha, today());
    return `<div class="debtor"><div class="dh"><div><b>${esc(cliName(g.cid))}</b><div class="muted sm">${c && c.telefono ? esc(c.telefono) + ' · ' : ''}${dias > 0 ? 'debe desde hace ' + plural(dias, 'día', 'días') : dias === 0 ? 'desde hoy' : 'venta con fecha ' + shortDay(g.vs[0].fecha) + ' (futura)'}</div></div><div class="amt">${money(g.debe)}</div></div>
      ${g.vs.map(v => `<div class="dv"><div><b>${esc(shortDay(v.fecha))}</b> · ${esc(v.detalle)}<div class="muted sm">Total ${money(v.total)}${X.pagado[v.id] ? ' · abonó ' + money(X.pagado[v.id]) : ''} · vendió ${esc(perName(v.vendedorId))}</div></div>
        <div style="text-align:end"><b>${money(X.saldo[v.id])}</b><br><button class="link" data-act="payOpen" data-scope="v" data-id="${esc(v.id)}">Cobrar</button></div>
        <div class="acts" style="grid-column:1/-1;margin:2px 0 0;gap:14px"><button class="link sm" data-act="edit" data-id="${esc(v.id)}">Editar</button><button class="link sm" data-act="toPedOpen" data-id="${esc(v.id)}">Pasar a pedido</button></div></div>
        ${payForm && payForm.scope === 'v' && payForm.id === v.id ? payFormHtml(X.saldo[v.id]) : ''}${toPedForm === v.id ? topedFormHtml(v) : ''}`).join('')}
      <div class="acts">${g.vs.length > 1 ? `<button class="btn dark sm" data-act="payOpen" data-scope="c" data-id="${esc(g.cid)}">Registrar pago general</button>` : ''}${waLink(c, 'cobro', { valor: g.debe, detalle: g.vs.map(v => v.detalle).join('; '), fecha: shortDay(g.vs[0].fecha) })}</div>
      ${payForm && payForm.scope === 'c' && payForm.id === g.cid ? '<p class="muted sm">El pago se aplica primero a las deudas más antiguas.</p>' + payFormHtml(g.debe) : ''}</div>`;
  }).join('') : '<div class="empty">Nadie les debe nada. ¡Todo cobrado!</div>';
}
function savePay(f) {
  let monto = num(f.elements.monto.value);
  const fecha = f.elements.fecha.value || today();
  if (!monto) { toast('Escribe el monto'); return; }
  const vs = payForm.scope === 'v' ? [X.venta[payForm.id]] : (pendingByClient().find(g => g.cid === payForm.id) || { vs: [] }).vs;
  const ops = [];
  for (const v of vs) {
    if (!v || monto <= 0) break;
    const m = Math.min(monto, X.saldo[v.id]);
    if (m > 0) { ops.push({ id: newId('g'), ventaId: v.id, monto: m, fecha, metodo }); monto -= m; }
  }
  if (!ops.length) return;
  payForm = null; formEstado = {};
  ops.forEach(o => { Q.push({ op: 'pago', datos: o }); applyLocal({ op: 'pago', datos: o }); });
  LS.set('queue', Q); LS.set('metodo', metodo);
  render(); sync();
  const tot = ops.reduce((a, o) => a + o.monto, 0);
  toast(`Pago registrado · ${moneyV(tot)}` + (monto > 0 ? ` (sobraron ${moneyV(monto)})` : ''));
}

/* ---------- Ventas ---------- */
function renderVentas() {
  const sel = $('#fSeller');
  const opts = '<option value="">Todos los vendedores</option>' + D.personas.map(p => `<option value="${esc(p.id)}">${esc(p.nombre)}</option>`).join('');
  if (sel.dataset.o !== opts) { sel.innerHTML = opts; sel.dataset.o = opts; }
  sel.value = fSeller;
  for (const b of $$('#fEstado button')) b.classList.toggle('on', b.dataset.e === fEstado);
  const bySel = v => !fSeller || v.vendedorId === fSeller;
  const S = D.ventas.filter(v => isSale(v) && inR(v.fecha, 'pv') && bySel(v));
  const pays = D.pagos.filter(p => inR(p.fecha, 'pv') && X.venta[p.ventaId] && bySel(X.venta[p.ventaId]));
  let tot = 0, u = 0, cost = 0, hasCost = false;
  const bp = {}, bs = {}, bc = {}, bm = {};
  for (const v of S) {
    tot += v.total;
    (bs[v.vendedorId] ||= { n: perName(v.vendedorId), a: 0 }).a += v.total;
    if (v.clienteId) (bc[v.clienteId] ||= { n: cliName(v.clienteId), a: 0, k: 0 }), bc[v.clienteId].a += v.total, bc[v.clienteId].k++;
    for (const i of v.items || []) {
      u += i.cant;
      const o = (bp[i.pid || i.nombre] ||= { n: i.nombre, q: 0, a: 0 }); o.q += i.cant; o.a += i.cant * i.precio;
      if (i.costo) { hasCost = true; cost += i.costo * i.cant; }
    }
  }
  pays.forEach(p => bm[p.metodo || 'Otro'] = (bm[p.metodo || 'Otro'] || 0) + p.monto);
  const cobr = pays.reduce((a, p) => a + p.monto, 0);
  const deben = D.ventas.filter(v => isSale(v) && bySel(v)).reduce((a, v) => a + X.saldo[v.id], 0);
  $('#vKpis').innerHTML = `<div class="kpi main"><span>Vendido</span><b>${money(tot)}</b></div>
    <div class="kpi"><span>Cobrado</span><b>${money(cobr)}</b></div>
    <div class="kpi"><span>Les deben (total)</span><b>${money(deben)}</b></div>
    <div class="kpi"><span>Unidades</span><b>${u}</b></div>
    ${hasCost ? `<div class="kpi"><span>Ganancia estimada</span><b>${money(tot - cost)}</b></div>` : ''}`;
  const meters = (o, total, extra) => {
    const L = Object.values(o).sort((a, b) => b.a - a.a), mx = Math.max(1, ...L.map(x => x.a));
    return L.length ? L.map(x => `<div class="hr"><span class="n">${esc(x.n)}</span><span class="v">${money(x.a)}</span><div class="meter"><i style="width:${x.a / mx * 100}%"></i></div>${extra ? `<small>${extra(x, total)}</small>` : ''}</div>`).join('') : '<p class="muted sm">Sin datos en este periodo.</p>';
  };
  $('#byProd').innerHTML = meters(bp, tot, (x, t) => `${plural(x.q, 'unidad', 'unidades')} · ${t ? Math.round(x.a / t * 100) : 0}%`);
  $('#bySeller').innerHTML = meters(bs, tot, (x, t) => `${t ? Math.round(x.a / t * 100) : 0}% de lo vendido`);
  $('#byCli').innerHTML = meters(Object.fromEntries(Object.entries(bc).sort((a, b) => b[1].a - a[1].a).slice(0, 6)), tot, x => plural(x.k, 'compra', 'compras'));
  $('#byPay').innerHTML = meters(Object.fromEntries(Object.entries(bm).map(([k, a]) => [k, { n: k, a }])), cobr);
  // gráfico
  const [a0, b0] = range(P.pv, 'pv'), b = b0 > today() ? today() : b0, a = a0 < '1900' ? addDays(b, -29) : a0;
  let n = daysBetween(a, b) + 1; n = Math.max(7, Math.min(31, n));
  const days = [...Array(n)].map((_, i) => addDays(b, i - n + 1)), byDay = {};
  D.ventas.filter(v => isSale(v) && bySel(v)).forEach(v => byDay[v.fecha] = (byDay[v.fecha] || 0) + v.total);
  const dm = Math.max(1, ...days.map(d => byDay[d] || 0)), t = today(), step = n > 14 ? Math.ceil(n / 8) : 1;
  $('#chartT').textContent = `Ventas por día · últimos ${n} días`;
  $('#bars').innerHTML = days.map(d => `<div class="${d === t ? 't' : ''}" data-d="${d}"><i style="height:${(byDay[d] || 0) / dm * 100}%"></i></div>`).join('');
  $('#blab').innerHTML = days.map((d, i) => `<span>${(n - 1 - i) % step === 0 ? +d.slice(8) : ''}</span>`).join('');
  // historial
  const q = normal(fQ);
  const L = S.filter(v => (fEstado === 'todas' || (fEstado === 'pend' ? X.saldo[v.id] > 0 : X.saldo[v.id] === 0)) &&
    (!q || normal(cliName(v.clienteId) + ' ' + v.detalle + ' ' + v.nota).includes(q)));
  const g = {};
  L.forEach(v => (g[v.fecha] ||= []).push(v));
  $('#vList').innerHTML = L.length ? Object.keys(g).sort().reverse().map(d => `<div class="day"><span>${esc(longDay(d))}</span><span>${money(g[d].reduce((a, v) => a + v.total, 0))}</span></div>` +
    g[d].sort((x, y) => (y.creado || '').localeCompare(x.creado || '')).map(saleRow).join('')).join('') : '<div class="empty">No hay ventas con estos filtros.</div>';
}
function saleRow(v) {
  const saldo = X.saldo[v.id], ps = (X.pagosDe[v.id] || []).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const lastPay = ps.length ? ps[ps.length - 1].fecha : '';
  const badge = v.pend ? '<span class="badge pend">Por enviar</span>' : saldo === 0 ? `<span class="badge ok">Pagada${lastPay && lastPay !== v.fecha ? ' el ' + esc(shortDay(lastPay)) : ''}</span>` : `<span class="badge due">Debe ${money(saldo)}</span>`;
  const open = openSale === v.id;
  return `<button class="rowb" data-act="saleOpen" data-id="${esc(v.id)}" aria-expanded="${open}"><span class="t1">${esc(cliName(v.clienteId))}</span><span class="am">${money(v.total)}</span>
    <span class="t2">${esc(v.detalle)} · ${esc(perName(v.vendedorId))}</span><span style="text-align:end">${badge}</span></button>` +
    (open ? `<div class="detail">${v.fechaPedido ? `<div class="sm">Fue pedido el ${esc(shortDay(v.fechaPedido))} y se entregó el ${esc(shortDay(v.fecha))}.</div>` : ''}${v.nota ? `<div class="sm"><b>Nota:</b> ${esc(v.nota)}</div>` : ''}
      <div class="lab" style="margin:0">Pagos</div>
      ${ps.length ? ps.map(p => `<div class="pl"><span>${esc(shortDay(p.fecha))} · ${esc(p.metodo || '')}${p.pend ? ' · por enviar' : ''}</span><span><b>${money(p.monto)}</b> <button class="link" data-act="delPay" data-id="${esc(p.id)}">Quitar</button></span></div>`).join('') : '<div class="muted sm">Aún no ha pagado nada.</div>'}
      ${payForm && payForm.scope === 'v' && payForm.id === v.id ? payFormHtml(saldo) : ''}
      <div class="acts" style="margin:0">${saldo > 0 ? `<button class="btn dark sm" data-act="payOpen" data-scope="v" data-id="${esc(v.id)}">Registrar pago</button>` : ''}<button class="btn sm" data-act="edit" data-id="${esc(v.id)}">Editar</button><button class="btn red sm" data-act="delSale" data-id="${esc(v.id)}">Borrar venta</button><button class="btn sm" data-act="toPedOpen" data-id="${esc(v.id)}">Pasar a pedido</button></div>
      ${toPedForm === v.id ? topedFormHtml(v) : ''}</div>` : '');
}

/* ---------- Dinero ---------- */
function renderDinero() {
  const b = X.bal, meta = +D.config.meta || 0, fb = D.config.fechaBoda;
  const llevamos = b.disponible + b.boda, pct = meta && !priv ? Math.max(0, Math.min(1, llevamos / meta)) : 0;
  const C = 2 * Math.PI * 50, dias = fb ? daysBetween(today(), fb) : null;
  $('#jar').innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,.15)" stroke-width="12"/>
      <circle cx="60" cy="60" r="50" fill="none" stroke="#e2b04a" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C * pct} ${C}" opacity="${pct > 0.005 ? 1 : 0}" transform="rotate(-90 60 60)"/>
      <circle cx="51" cy="64" r="13" fill="none" stroke="#e2b04a" stroke-width="4"/><circle cx="69" cy="64" r="13" fill="none" stroke="#f6dca0" stroke-width="4"/><path d="M56 44l4-4 4 4-4 3z" fill="#fff"/></svg>
    <div><small>Ahorro disponible para la boda</small><b>${money(b.disponible)}</b>
    <p>${meta ? `Meta ${money(meta)} · llevan ${money(llevamos)} ${priv ? '' : `(${Math.round(pct * 100)}%)`}` : 'Pon una meta de ahorro en Más › Ajustes.'}${b.boda ? `<br>Ya pagado de la boda: ${money(b.boda)}` : ''}${dias != null ? `<br>${dias > 0 ? `Faltan ${plural(dias, 'día', 'días')} para la boda` : dias === 0 ? '¡Hoy es la boda!' : 'La boda ya pasó'}` : ''}</p></div>`;
  const row = (n, v, cls, sm) => `<div class="hr"><span class="n">${n}${sm ? `<br><small class="muted">${sm}</small>` : ''}</span><span class="v ${cls || ''}">${v}</span></div>`;
  $('#eq').innerHTML = row('Cobrado de ventas', '+ ' + money(b.cobrado), 'pos') + row('Aportes', '+ ' + money(b.aporte), 'pos') +
    row('Compras para el negocio', '− ' + money(b.compra), 'neg') + row('Gastos personales', '− ' + money(b.personal), 'neg') +
    row('Pagos de la boda', '− ' + money(b.boda), 'neg') + `<div class="hr tot"><span>Disponible</span><span class="v">${money(b.disponible)}</span></div>` +
    row('Utilidad del negocio', money(b.utilidad), '', 'Cobrado menos compras del negocio') + row('Les deben', money(b.deben), '', 'Todavía no ha entrado');
  for (const x of $$('#movTipo button')) x.classList.toggle('on', x.dataset.t === movTipo);
  $('#movHelp').textContent = TIPOS[movTipo].h;
  const ppl = activePeople();
  if (!ppl.some(p => p.id === movQuien)) movQuien = me.id;
  $('#mQuien').innerHTML = ppl.map(p => `<button type="button" class="chip${p.id === movQuien ? ' on' : ''}" data-quien="${esc(p.id)}">${esc(p.nombre)}</button>`).join('');
  if (!$('#mFecha').value) $('#mFecha').value = today();
  $('#mFecha').max = today();
  const M = D.movimientos.filter(m => inR(m.fecha, 'pm')).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const cob = D.pagos.filter(p => inR(p.fecha, 'pm')).reduce((a, p) => a + p.monto, 0);
  const ent = cob + M.filter(m => m.tipo === 'aporte').reduce((a, m) => a + m.monto, 0), sal = M.filter(m => m.tipo !== 'aporte').reduce((a, m) => a + m.monto, 0);
  $('#mSum').textContent = `En este periodo entraron ${money(ent)} (${money(cob)} cobrado de ventas) y salieron ${money(sal)}.`;
  $('#mList').innerHTML = M.length ? M.map(m => `<div class="dv"><div><span class="tag">${esc(TIPOS[m.tipo] ? TIPOS[m.tipo].t : m.tipo)}</span> <b>${esc(m.descripcion)}</b>
      <div class="muted sm">${esc(shortDay(m.fecha))} · ${esc(perName(m.personaId))}${m.pend ? ' · por enviar' : ''}</div></div>
      <div style="text-align:end"><b class="${TIPOS[m.tipo] && TIPOS[m.tipo].s > 0 ? 'pos' : 'neg'}">${TIPOS[m.tipo] && TIPOS[m.tipo].s > 0 ? '+' : '−'} ${money(m.monto)}</b><br><button class="link" data-act="delMov" data-id="${esc(m.id)}">Borrar</button></div></div>`).join('')
    : '<div class="empty" style="margin-top:8px">No hay movimientos en este periodo.</div>';
}

/* ---------- Más ---------- */
function renderMas() {
  for (const b of $$('#masTabs button')) b.classList.toggle('on', b.dataset.t === masTab);
  for (const k of ['clientes', 'productos', 'personas', 'ajustes']) $('#m' + k[0].toUpperCase() + k.slice(1)).hidden = masTab !== k;
  if (masTab === 'clientes') renderClientes();
  if (masTab === 'productos') renderProductos();
  if (masTab === 'personas') renderPersonas();
  if (masTab === 'ajustes') renderAjustes();
}
function renderClientes() {
  const q = normal($('#clq').value), qd = $('#clq').value.replace(/\D/g, '');
  const stats = {};
  D.ventas.forEach(v => { const s = (stats[v.clienteId] ||= { a: 0, d: 0, k: 0 }); s.a += v.total; if (isSale(v)) s.d += X.saldo[v.id]; s.k++; });
  const L = D.clientes.filter(c => !q || normal(c.nombre).includes(q) || (qd.length >= 3 && digits(c.telefono).includes(qd))).sort((a, b) => a.nombre.localeCompare(b.nombre));
  $('#cList').innerHTML = L.length ? L.map(c => {
    const s = stats[c.id] || { a: 0, d: 0, k: 0 }, open = openCli === c.id;
    const hist = open ? D.ventas.filter(v => v.clienteId === c.id).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 8) : [];
    return `<button class="rowb" data-act="cliOpen" data-id="${esc(c.id)}"><span class="t1">${esc(c.nombre)}</span><span class="am">${s.d ? `<span class="badge due">Debe ${money(s.d)}</span>` : ''}</span>
      <span class="t2">${esc(c.telefono || 'Sin teléfono')} · ${plural(s.k, 'compra', 'compras')} · ${money(s.a)}</span><span></span></button>` +
      (open ? `<form class="detail" data-form="cliEdit" data-id="${esc(c.id)}"><div class="row2"><label>Nombre<input name="nombre" value="${esc(c.nombre)}" maxlength="60"></label><label>Teléfono<input name="telefono" inputmode="tel" value="${esc(c.telefono)}" maxlength="30"></label></div>
        <label>Nota<input name="nota" value="${esc(c.nota)}" maxlength="140"></label>
        <div class="acts" style="margin:0"><button class="btn dark sm" type="submit">Guardar cambios</button>${s.k ? '' : `<button class="btn red sm" type="button" data-act="delCli" data-id="${esc(c.id)}">Eliminar</button>`}${s.d ? waLink(c, 'cobro', { valor: s.d, detalle: D.ventas.filter(v => isSale(v) && v.clienteId === c.id && X.saldo[v.id]).map(v => v.detalle).join('; ') }) : waLink(c, '', {})}</div>
        ${hist.length ? '<div class="lab" style="margin:6px 0 0">Últimas compras</div>' + hist.map(v => `<div class="pl sm"><span>${esc(shortDay(v.fecha))}${v.estado === 'pedido' ? ' (pedido)' : ''} · ${esc(v.detalle)}</span><b>${money(v.total)}${X.saldo[v.id] ? ' · debe ' + money(X.saldo[v.id]) : ''}</b></div>`).join('') : ''}</form>` : '');
  }).join('') : `<div class="empty">${D.clientes.length ? 'Ningún cliente coincide.' : 'Aún no hay clientes. Se crean aquí o al registrar una venta.'}</div>`;
}
function renderProductos() {
  $('#pPriv').hidden = !priv; $('#pList').hidden = priv; $('#pAdd').hidden = priv;
  if (priv) return;
  const L = sortedProducts();
  $('#pList').innerHTML = L.length ? L.map((p, i) => `<form class="card stack" data-form="prod" data-id="${esc(p.id)}" style="${p.activo === false ? 'opacity:.6' : ''}">
    <label>Nombre<input name="nombre" value="${esc(p.nombre)}" maxlength="60"></label>
    <div class="row2"><label>Precio<input name="precio" inputmode="numeric" data-money value="${miles(p.precio)}" placeholder="0"></label><label>Costo<input name="costo" inputmode="numeric" data-money value="${miles(p.costo)}" placeholder="opcional"></label></div>
    <div class="acts" style="margin:0"><button class="btn dark sm" type="submit">Guardar</button>
      <button class="btn sm" type="button" data-act="pUp" data-id="${esc(p.id)}" ${i ? '' : 'disabled'} aria-label="Subir">↑</button>
      <button class="btn sm" type="button" data-act="pDown" data-id="${esc(p.id)}" ${i < L.length - 1 ? '' : 'disabled'} aria-label="Bajar">↓</button>
      <button class="btn sm" type="button" data-act="pTog" data-id="${esc(p.id)}">${p.activo === false ? 'Mostrar en Vender' : 'Ocultar'}</button>
      <button class="btn red sm" type="button" data-act="pDel" data-id="${esc(p.id)}">Eliminar</button></div></form>`).join('') : '<div class="empty">Aún no hay productos.</div>';
}
function renderPersonas() {
  $('#uAdd').hidden = !me.admin;
  $('#uList').innerHTML = D.personas.map(p => {
    const mine = p.id === me.id, can = mine || me.admin;
    return `<form class="card stack" data-form="per" data-id="${esc(p.id)}" style="${p.activo === false ? 'opacity:.6' : ''}">
      <div class="dh"><b>${esc(p.nombre)}${mine ? ' (tú)' : ''}</b><span>${p.admin ? '<span class="tag">Administra</span>' : ''} ${p.activo === false ? '<span class="tag">Inactiva</span>' : ''}</span></div>
      ${can ? `<div class="row2"><label>Nombre<input name="nombre" value="${esc(p.nombre)}" maxlength="40"></label><label>Nuevo PIN (opcional)<input name="pin" inputmode="numeric" maxlength="8" placeholder="Dejar igual"></label></div>
      ${me.admin && !mine ? `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="admin" ${p.admin ? 'checked' : ''} style="width:22px;height:22px"> Puede administrar personas</label>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="activo" ${p.activo !== false ? 'checked' : ''} style="width:22px;height:22px"> Activa (puede entrar y vender)</label>` : ''}
      <div><button class="btn dark sm" type="submit">Guardar</button></div>` : ''}</form>`;
  }).join('');
}
function previewMsgs() {
  const ej = { nombre: 'Laura Gómez' };
  $('#msCv').textContent = fillMsg($('#msC').value || MSG_COBRO, ej, { valor: 15000, detalle: '2× Pastel de pollo, 1× Pastel mixto', fecha: shortDay(today()) });
  $('#msPv').textContent = fillMsg($('#msP').value || MSG_PEDIDO, ej, { valor: 7500, detalle: '3× Pastel de pollo', fecha: longDay(addDays(today(), 1)) });
}
function renderAjustes() {
  $('#cfgF').hidden = priv; $('#cfgPriv').hidden = !priv;
  const pf = $('#payDataF');
  if (!pf.contains(document.activeElement)) { $('#pdLlave').value = llave(); $('#pdTit').value = titular(); $('#pdNequi').value = nequiNum(); }
  for (const c of ['breb', 'nequi']) {
    const qd = qrData(c), box = $(`#qrUp-${c}`);
    box.querySelector('img').hidden = !qd; if (qd) box.querySelector('img').src = qd;
    box.querySelector('[data-act=qrDel]').hidden = !qd;
    box.querySelector('.qrempty').hidden = !!qd;
  }
  $('#prefOcultar').checked = LS.get('ocultar', true);
  $('#prefVoz').checked = LS.get('vozHabla', true);
  const noE = LS.get('vozNo', []);
  $('#vozNoList').innerHTML = noE.length ? noE.map(x => `<li>“${esc(x.t)}” <small class="muted">${esc(new Date(x.f).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}</small></li>`).join('') : '<li class="muted">Ninguna por ahora.</li>';
  $('#vozNoAct').hidden = !noE.length;
  const f = $('#cfgF');
  if (!f.contains(document.activeElement)) { $('#cfM').value = miles(D.config.meta); $('#cfF').value = D.config.fechaBoda || ''; }
  const mf = $('#msgF');
  if (!mf.contains(document.activeElement)) { $('#msC').value = tplCobro(); $('#msP').value = tplPedido(); }
  previewMsgs();
  const l = $('#sheetLink');
  if (/^https:\/\//.test(D.hoja || '')) { l.href = D.hoja; l.hidden = false; } else l.hidden = true;
  $('#qInfo').textContent = Q.length ? `${plural(Q.length, 'cambio guardado', 'cambios guardados')} en este celular, esperando internet para enviarse.` : 'Todo está enviado a tu hoja.' + (lastOk ? ` Última sincronización: ${new Date(lastOk).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}.` : '');
  $('#whoami').textContent = `Entraste como ${me.nombre}${me.admin ? ' (administra)' : ''}.`;
}

/* ================= eventos ================= */
document.addEventListener('click', e => {
  const t = e.target;
  const per = t.closest('[data-per]');
  if (per) {
    const sec = per.parentElement.dataset.k; P[sec] = per.dataset.per; openSale = null; LS.set('periodos', P);
    if (P[sec] === 'rango' && !R[sec].d) { R[sec] = { d: today().slice(0, 8) + '01', h: today() }; LS.set('rangos', R); }
    render(); return;
  }
  const g = t.closest('[data-goto]'); if (g) { masTab = g.dataset.goto; }
  const sb = t.closest('[data-seller]'); if (sb) { seller = sb.dataset.seller; renderVender(); return; }
  const mb = t.closest('[data-metodo]'); if (mb) { metodo = mb.dataset.metodo; renderVender(); return; }
  const pm = t.closest('[data-pm]'); if (pm) { metodo = pm.dataset.pm; for (const c of pm.parentElement.children) c.classList.toggle('on', c === pm); return; }
  const md = t.closest('#modes [data-m]'); if (md) { modo = md.dataset.m; renderVender(); if (modo === 'abono') $('#abono').focus(); return; }
  const qb = t.closest('[data-quien]'); if (qb) { movQuien = qb.dataset.quien; renderDinero(); return; }
  const tb = t.closest('#movTipo [data-t]'); if (tb) { movTipo = tb.dataset.t; renderDinero(); return; }
  const mt = t.closest('#masTabs [data-t]'); if (mt) { masTab = mt.dataset.t; renderMas(); return; }
  const es = t.closest('#fEstado [data-e]'); if (es) { fEstado = es.dataset.e; renderVentas(); return; }
  const tp = t.closest('#tipoRow [data-tipo]'); if (tp) { tipo = tp.dataset.tipo; modo = tipo === 'pedido' ? 'debe' : 'todo'; separar = false; $('#vFecha').value = today(); renderVender(); return; }
  const pt = t.closest('#pendTabs [data-pt]'); if (pt) { pendTab = pt.dataset.pt; renderCobrar(); return; }
  const lq = t.closest('[data-lq]');
  if (lq) { const c = cart[lq.dataset.k]; if (c) { c.cant = Math.max(0, c.cant + +lq.dataset.lq); if (!c.cant) delete cart[lq.dataset.k]; } renderVender(); return; }
  const bar = t.closest('#bars [data-d]');
  if (bar) { const d = bar.dataset.d, S = D.ventas.filter(v => isSale(v) && v.fecha === d && (!fSeller || v.vendedorId === fSeller)); $('#barCap').textContent = `${longDay(d)}: ${money(S.reduce((a, v) => a + v.total, 0))} · ${plural(S.length, 'venta', 'ventas')}`; return; }
  const tile = t.closest('.tile');
  if (tile) {
    const p = D.productos.find(x => x.id === tile.dataset.pid); if (!p) return;
    const c = cart[p.id] || { pid: p.id, nombre: p.nombre, cant: 0, precio: p.precio };
    if (t.closest('.minus')) c.cant = Math.max(0, c.cant - 1); else c.cant++;
    if (c.cant) cart[p.id] = c; else delete cart[p.id];
    renderVender(); return;
  }
  const a = t.closest('[data-act]'); if (!a) return;
  const id = a.dataset.id, act = a.dataset.act;
  const twoStep = (label) => { if (a.dataset.sure) return true; a.dataset.sure = 1; const o = a.textContent; a.textContent = label; setTimeout(() => { if (a.isConnected) { delete a.dataset.sure; a.textContent = o; } }, 3500); return false; };
  if (act === 'cliPick') { client = { id }; $('#newCli').hidden = true; $('#cq').value = ''; renderVender(); }
  else if (act === 'cliClear') { client = null; renderVender(); $('#cq').focus(); }
  else if (act === 'cliNew') { $('#newCli').hidden = false; $('#ncN').value = $('#cq').value.trim(); $('#ncT').value = /^\d/.test($('#cq').value.trim()) ? $('#cq').value.trim() : ''; $('#cres').innerHTML = ''; checkNewCli(); $('#ncT').focus(); }
  else if (act === 'cliNewNo') { $('#newCli').hidden = true; renderCres(); }
  else if (act === 'cliNewOk') {
    const nombre = $('#ncN').value.trim(); if (!nombre) { $('#ncW').textContent = 'Escribe el nombre.'; return; }
    const d = checkNewCli(); if (d) return;
    client = { nuevo: { id: newId('c'), nombre, telefono: $('#ncT').value.trim() } };
    $('#newCli').hidden = true; $('#cq').value = ''; renderVender();
  }
  else if (act === 'payOpen') { payForm = { scope: a.dataset.scope, id }; formEstado = {}; render(); const f = $('form[data-form=pay] input[name=monto]'); if (f) f.focus(); }
  else if (act === 'payClose') { payForm = null; formEstado = {}; render(); }
  else if (act === 'edit') startEdit(id, location.hash.slice(1) || 'ventas');
  else if (act === 'editCancel') { const back = editFrom; resetVender(); render(); location.hash = '#' + back; }
  else if (act === 'delivOpen') { delivForm = id; formEstado = {}; renderCobrar(); }
  else if (act === 'delivClose') { delivForm = null; formEstado = {}; renderCobrar(); }
  else if (act === 'toPedOpen') { toPedForm = id; payForm = null; formEstado = {}; renderVentas(); renderCobrar(); }
  else if (act === 'toPedClose') { toPedForm = null; formEstado = {}; renderVentas(); renderCobrar(); }
  else if (act === 'saleOpen') { openSale = openSale === id ? null : id; payForm = null; toPedForm = null; renderVentas(); }
  else if (act === 'delPay') { if (twoStep('¿Seguro?')) { queue('borrarPago', { id }); toast('Pago quitado'); } }
  else if (act === 'delSale') { if (twoStep('¿Seguro? Toca otra vez')) { openSale = null; queue('borrarVenta', { id }); toast('Venta borrada'); } }
  else if (act === 'delMov') { if (twoStep('¿Seguro?')) { queue('borrarMovimiento', { id }); toast('Movimiento borrado'); } }
  else if (act === 'cliOpen') { openCli = openCli === id ? null : id; renderClientes(); }
  else if (act === 'cliAddOpen') { $('#cliAdd').hidden = !$('#cliAdd').hidden; $('#caN').value = $('#clq').value.trim(); $('#caW').textContent = ''; if (!$('#cliAdd').hidden) $('#caN').focus(); }
  else if (act === 'delCli') { if (twoStep('¿Seguro?')) { openCli = null; queue('borrarCliente', { id }); } }
  else if (act === 'pUp' || act === 'pDown') queue('moverProducto', { id, dir: act === 'pUp' ? -1 : 1 });
  else if (act === 'pTog') { const p = D.productos.find(x => x.id === id); if (p) queue('producto', { ...p, activo: p.activo === false }); }
  else if (act === 'pDel') { if (twoStep('¿Seguro? Las ventas pasadas se conservan')) queue('borrarProducto', { id }); }
  else if (act === 'syncNow') sync();
  else if (act === 'vozNoCopy') { const L = LS.get('vozNo', []); try { navigator.clipboard.writeText('Frases que el asistente de voz no entendió:\n' + L.map(x => '- ' + x.t).join('\n')); toast('Copiadas. Pégalas en el chat con Claude.'); } catch { toast('No se pudo copiar'); } }
  else if (act === 'vozNoDel') { if (twoStep('¿Borrar la lista?')) { LS.set('vozNo', []); renderAjustes(); } }
  else if (act === 'mergeOff') { separar = true; updateTotal(); }
  else if (act === 'mergeOn') { separar = false; updateTotal(); }
  else if (act === 'qr') openQR(a.dataset.cual || 'breb', a.dataset.v ? +a.dataset.v : 0, a.dataset.who || '');
  else if (act === 'qrClose') $('#qrBox').hidden = true;
  else if (act === 'copyKey') { try { navigator.clipboard.writeText(a.dataset.v || llave()); toast('Copiado'); } catch { toast('No se pudo copiar'); } }
  else if (act === 'qrDel') { const c = a.dataset.cual; if (twoStep('¿Quitar este QR?')) { queue('qrBorrar', { cual: c }); LS.del(QRK[c].ls); toast('QR quitado'); } }
  else if (act === 'eye') { if (!priv) { priv = true; render(); } else if (unlocked) { priv = false; render(); } else openPriv(); }
  else if (act === 'privNo') closePriv();
  else if (act === 'usarHoy') { $('#vFecha').value = today(); updateTotal(); }
  else if (act === 'esPedido') { tipo = 'pedido'; modo = 'debe'; separar = false; renderVender(); }
  else if (act === 'msgReset') { $('#' + a.dataset.k).value = a.dataset.k === 'msC' ? MSG_COBRO : MSG_PEDIDO; previewMsgs(); }
  else if (act === 'logout') { if (twoStep(Q.length ? 'Hay cambios sin enviar. ¿Salir igual?' : '¿Seguro?')) logout(); }
});

document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'cq') renderCres();
  else if (t.id === 'ncN' || t.id === 'ncT') checkNewCli();
  else if (t.id === 'abono' || t.id === 'vFecha') { if (t.id === 'vFecha') separar = false; updateTotal(); }
  else if (t.dataset.price) {
    const c = cart[t.dataset.price]; if (!c) return;
    c.precio = num(t.value);
    const line = t.closest('.line'), p = D.productos.find(x => x.id === c.pid), sm = line.querySelector('.ln small');
    line.querySelector('.st').textContent = moneyV(c.precio * c.cant);
    if (sm) sm.textContent = p && c.precio !== p.precio ? 'Precio normal ' + moneyV(p.precio) : '';
    updateTotal();
  }
  else if (t.id === 'msC' || t.id === 'msP') previewMsgs();
  else if (t.dataset && t.dataset.rd) { const sec = t.closest('.rango').dataset.sec; R[sec][t.dataset.rd] = t.value; LS.set('rangos', R); if (sec === 'pv') renderVentas(); else if (sec === 'pm') renderDinero(); else renderCobrar(); }
  else if (t.id === 'fQ') { fQ = t.value; renderVentas(); }
  else if (t.id === 'clq') renderClientes();
  else if (t.id === 'caN' || t.id === 'caT') { const d = findDup($('#caN').value, $('#caT').value); $('#caW').textContent = d ? `Ya existe ${d.nombre}${d.telefono ? ' (' + d.telefono + ')' : ''}.` : ''; }
});
document.addEventListener('change', e => {
  if (e.target.id === 'prefOcultar') { LS.set('ocultar', e.target.checked); toast(e.target.checked ? 'Los valores se ocultarán al abrir la app' : 'Los valores se mostrarán al abrir la app'); }
  if (e.target.id === 'fSeller') { fSeller = e.target.value; renderVentas(); }
});
$('#vSave').addEventListener('click', saveSale);

document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, kind = f.dataset.form, el = f.elements;
  if (kind === 'pay') savePay(f);
  else if (kind === 'toped') {
    const v = X.venta[f.dataset.id]; if (!v) return;
    const fe = el.fecha.value || addDays(today(), 1);
    toPedForm = null; openSale = null; formEstado = {};
    queue('entregar', { id: v.id, estado: 'pedido', fecha: fe });
    toast(`Pasó a pedido para el ${shortDay(fe)} · Pendientes › Por entregar`);
  }
  else if (kind === 'deliv') {
    const v = X.venta[f.dataset.id]; if (!v) return;
    const fecha = el.fecha.value || today(), d = { id: v.id, fecha };
    if (el.pago && el.pago.checked && X.saldo[v.id] > 0) d.pago = { id: newId('g'), monto: X.saldo[v.id], fecha, metodo };
    delivForm = null; formEstado = {}; LS.set('metodo', metodo);
    queue('entregar', d);
    toast(`Pedido entregado${d.pago ? ' y cobrado' : ''}`);
  }
  else if (kind === 'cliEdit') {
    const d = { id: f.dataset.id, nombre: el.nombre.value.trim(), telefono: el.telefono.value.trim(), nota: el.nota.value.trim() };
    if (!d.nombre) return toast('El nombre no puede quedar vacío');
    const dup = findDup(d.nombre, d.telefono, d.id); if (dup) return toast(`Ya existe ${dup.nombre}`);
    queue('cliente', d); toast('Cliente guardado');
  } else if (kind === 'prod') {
    const p = D.productos.find(x => x.id === f.dataset.id); if (!p) return;
    const nombre = el.nombre.value.trim(); if (!nombre) return toast('El nombre no puede quedar vacío');
    queue('producto', { id: p.id, nombre, precio: num(el.precio.value), costo: num(el.costo.value), activo: p.activo !== false }); toast('Producto guardado');
  } else if (kind === 'per') {
    const d = { id: f.dataset.id, nombre: el.nombre.value.trim() };
    if (!d.nombre) return toast('Falta el nombre');
    const np = el.pin.value.trim(); if (np) { if (!/^\d{4,8}$/.test(np)) return toast('El PIN debe tener de 4 a 8 números'); d.pin = np; }
    if (el.admin) d.admin = el.admin.checked; if (el.activo) d.activo = el.activo.checked;
    queue('persona', d);
    if (d.id === me.id && np) { pin = np; LS.set('pin', pin); }
    toast('Guardado');
  } else if (f.id === 'cliAdd') {
    const d = { id: newId('c'), nombre: $('#caN').value.trim(), telefono: $('#caT').value.trim(), nota: $('#caO').value.trim() };
    if (!d.nombre) return;
    const dup = findDup(d.nombre, d.telefono); if (dup) { $('#caW').textContent = `Ya existe ${dup.nombre}.`; return; }
    queue('cliente', d); f.reset(); f.hidden = true; $('#clq').value = ''; toast(`${d.nombre} agregado`);
  } else if (f.id === 'pAdd') {
    const nombre = $('#paN').value.trim(); if (!nombre) return;
    queue('producto', { id: newId('p'), nombre, precio: num($('#paP').value), costo: num($('#paC').value), activo: true }); f.reset(); toast(`${nombre} agregado`);
  } else if (f.id === 'uAdd') {
    const nombre = $('#uaN').value.trim(), p = $('#uaP').value.trim();
    if (!nombre || !/^\d{4,8}$/.test(p)) return toast('Escribe el nombre y un PIN de 4 a 8 números');
    queue('persona', { id: newId('u'), nombre, pin: p, admin: $('#uaA').checked }); f.reset(); toast(`${nombre} agregada. Su PIN es para entrar en su celular.`);
  } else if (f.id === 'movF') {
    const monto = num($('#mMonto').value); if (!monto) return toast('Escribe el monto');
    queue('movimiento', { id: newId('m'), tipo: movTipo, monto, fecha: $('#mFecha').value || today(), descripcion: $('#mDesc').value.trim() || TIPOS[movTipo].t, personaId: movQuien || me.id });
    $('#mMonto').value = ''; $('#mDesc').value = ''; $('#mFecha').value = today();
    toast(`${TIPOS[movTipo].t} guardado · ${moneyV(monto)}`);
  } else if (f.id === 'payDataF') {
    queue('config', { pagoLlave: $('#pdLlave').value.trim(), pagoTitular: $('#pdTit').value.trim(), pagoNequi: $('#pdNequi').value.trim() }); toast('Datos de pago guardados');
  } else if (f.id === 'msgF') {
    queue('config', { msgCobro: $('#msC').value.trim(), msgPedido: $('#msP').value.trim() }); toast('Mensajes guardados');
  } else if (f.id === 'cfgF') {
    queue('config', { meta: num($('#cfM').value), fechaBoda: $('#cfF').value || '' }); toast('Guardado');
  }
});

function openPriv() {
  $('#privBox').hidden = false; $('#privW').textContent = ''; $('#privPin').value = ''; $('#privPin').focus();
}
function closePriv() { $('#privBox').hidden = true; $('#privPin').blur(); }
$('#privF').addEventListener('submit', e => {
  e.preventDefault(); e.stopPropagation();
  if ($('#privPin').value.trim() === String(pin)) { priv = false; unlocked = true; closePriv(); render(); toast('Listo. Mientras la app siga abierta, el ojo muestra y oculta sin pedir PIN.'); }
  else { $('#privW').textContent = 'PIN incorrecto'; $('#privPin').value = ''; }
}, true);
const pagoDe = k => String((D && (D.config[k] ?? (D.config.pago || {})[k])) || '');
const llave = () => pagoDe('pagoLlave') || '@NEQUIERY61';
const titular = () => pagoDe('pagoTitular');
const nequiNum = () => pagoDe('pagoNequi');
const verNum = n => { const d = String(n).replace(/\D/g, ''); return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : String(n); };
const QRK = { breb: { ls: 'qr', ver: 'qrVer', nom: 'Bre-B' }, nequi: { ls: 'qrn', ver: 'qrnVer', nom: 'Nequi' } };
function qrData(c) { const k = QRK[c || 'breb'], q = LS.get(k.ls, null); return q && D && q.ver === D.config[k.ver] && D.config[k.ver] ? q.data : ''; }
async function loadQR(c) {
  if (!c) { loadQR('breb'); loadQR('nequi'); return; }
  const k = QRK[c];
  if (!D || !D.config[k.ver] || D.config[k.ver] === 'local') return;
  const q = LS.get(k.ls, null);
  if (q && q.ver === D.config[k.ver]) return;
  try { const j = await call('qr', { cual: c }); if (j.ver && j.data && (j.cual || 'breb') === c) { LS.set(k.ls, { ver: j.ver, data: j.data }); renderAjustes(); } } catch {}
}
function openQR(c, valor, quien) {
  const img = qrData(c);
  $('#qrTit').textContent = 'Paga con ' + QRK[c].nom;
  $('#qrNo').textContent = c === 'nequi' ? 'Aún no has subido tu QR de Nequi. Agrégalo en Más › Ajustes › Datos de pago. Mientras tanto, te pueden pagar a este número:'
    : 'Aún no has subido tu QR de Bre-B. Agrégalo en Más › Ajustes › Datos de pago. Mientras tanto, te pueden pagar con la llave:';
  $('#qrAmt').hidden = !valor;
  $('#qrAmtV').textContent = moneyV(valor);
  $('#qrWho').textContent = quien ? 'Cliente: ' + quien : '';
  $('#qrImg').hidden = !img; if (img) $('#qrImg').src = img;
  $('#qrNo').hidden = !!img;
  // debajo del QR, siempre los mismos datos: a nombre de quién y el número o la llave
  const dato = c === 'nequi' ? nequiNum() : llave();
  $('#qrKeyL').textContent = c === 'nequi' ? 'Número de Nequi' : 'Llave Bre-B';
  $('#qrKey').textContent = c === 'nequi' ? verNum(dato) : dato;
  $('#qrName').textContent = titular();
  $('#qrKeyBox').hidden = !dato && !titular();
  $('#qrCopy').hidden = !dato; $('#qrCopy').dataset.v = dato.replace(c === 'nequi' ? /\D/g : /^$/, '');
  $('#qrCopy').textContent = c === 'nequi' ? 'Copiar número' : 'Copiar llave';
  $('#qrHelp').innerHTML = c === 'nequi' ? 'Abre la app <b>Nequi</b> › escanea el código QR o envía la plata al número.'
    : 'Abre la app de tu banco › <b>Bre-B</b> › escanea el código QR o paga con la llave. Llega al instante desde cualquier banco.';
  $('#qrBox').hidden = false;
}
async function buscarQR(canvas) {
  if (!('BarcodeDetector' in window)) return null;
  try { const det = new BarcodeDetector({ formats: ['qr_code'] }); const r = await det.detect(canvas); return r && r[0] ? r[0].boundingBox : null; }
  catch { return null; }
}
async function procesarQR(file) {
  const url = URL.createObjectURL(file), img = new Image();
  await new Promise((ok, ko) => { img.onload = ok; img.onerror = ko; img.src = url; });
  const W = img.naturalWidth, H = img.naturalHeight, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(img, 0, 0);
  URL.revokeObjectURL(url);
  // recorta los bordes blancos de la captura
  const px = x.getImageData(0, 0, W, H).data;
  let t = H, b = -1, l = W, r = -1;
  for (let y = 0; y < H; y += 2) for (let i = 0; i < W; i += 2) {
    const k = (y * W + i) * 4;
    if (px[k] < 225 || px[k + 1] < 225 || px[k + 2] < 225) { if (y < t) t = y; if (y > b) b = y; if (i < l) l = i; if (i > r) r = i; }
  }
  if (b < 0) { t = 0; l = 0; b = H - 1; r = W - 1; }
  const pad = Math.round(Math.max(W, H) * 0.015);
  t = Math.max(0, t - pad); l = Math.max(0, l - pad); b = Math.min(H - 1, b + pad); r = Math.min(W - 1, r + pad);
  // si el celular sabe encontrar el código QR, recorta exactamente al código (igual para Nequi y Bre-B)
  const bb = await buscarQR(c);
  if (bb && bb.width > 40) {
    const m = bb.width * 0.03;
    const sx = Math.max(0, bb.x - m), sy = Math.max(0, bb.y - m), sw = Math.min(W - sx, bb.width + 2 * m), sh = Math.min(H - sy, bb.height + 2 * m);
    const lado = Math.min(800, Math.round(Math.max(sw, sh))), borde = Math.round(lado * 0.08);
    const o = document.createElement('canvas'); o.width = o.height = lado + 2 * borde;
    const ox = o.getContext('2d'); ox.fillStyle = '#fff'; ox.fillRect(0, 0, o.width, o.height);
    ox.imageSmoothingQuality = 'high'; ox.drawImage(c, sx, sy, sw, sh, borde, borde, lado, lado * sh / sw);
    const png = o.toDataURL('image/png'), jpg = o.toDataURL('image/jpeg', 0.92);
    return png.length <= jpg.length ? png : jpg;
  }
  const w = r - l + 1, h = b - t + 1;
  let out = '';
  for (const [max, q] of [[1000, 0.92], [800, 0.88], [650, 0.85]]) {
    const s = Math.min(1, max / Math.max(w, h)), o = document.createElement('canvas');
    o.width = Math.round(w * s); o.height = Math.round(h * s);
    const ox = o.getContext('2d'); ox.fillStyle = '#fff'; ox.fillRect(0, 0, o.width, o.height);
    ox.imageSmoothingQuality = 'high'; ox.drawImage(c, l, t, w, h, 0, 0, o.width, o.height);
    const png = o.toDataURL('image/png'), jpg = o.toDataURL('image/jpeg', q);
    out = png.length <= jpg.length ? png : jpg;
    if (out.length < 450000) break;
  }
  return out;
}
for (const c of ['breb', 'nequi']) $(`#qrUp-${c} input[type=file]`).addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const data = await procesarQR(f);
    LS.set(QRK[c].ls, { ver: 'local', data });
    queue('qr', { data, cual: c });
    toast(`QR de ${QRK[c].nom} guardado. Tócalo arriba en Más.`);
  } catch { toast('No se pudo leer esa imagen'); }
  e.target.value = '';
});
function recordarForm(e) {
  const f = e.target.form;
  if (!f || !['pay', 'deliv', 'toped'].includes(f.dataset.form)) return;
  const n = e.target.name;
  if (n === 'pago') { formEstado.pago = e.target.checked; const ch = f.querySelector('.chips'); if (ch) ch.hidden = !e.target.checked; }
  else if (n === 'monto' || n === 'fecha') formEstado[n] = e.target.value;
}
document.addEventListener('input', recordarForm);
document.addEventListener('change', recordarForm);
function toast(m, undo) {
  $('#tMsg').textContent = m;
  undoFn = undo || null;
  $('#tBtn').hidden = !undo;
  $('#toast').classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => { $('#toast').classList.remove('on'); undoFn = null; }, undo ? 7000 : 3500);
}
$('#tBtn').addEventListener('click', () => { const f = undoFn; undoFn = null; $('#toast').classList.remove('on'); if (f) { f(); toast('Deshecho'); } });

function route() {
  const v = ['vender', 'cobrar', 'ventas', 'dinero', 'mas'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'vender';
  for (const s of $$('main section')) s.classList.toggle('on', s.id === v);
  for (const a of $$('nav a')) a.classList.toggle('on', a.dataset.v === v);
  if (v === 'mas' && D && X.saldo) renderMas();
}
addEventListener('hashchange', route);

/* ================= entrada ================= */
function newDay() {
  const t = today();
  if (t === autoDay) return;
  for (const id of ['#vFecha', '#mFecha']) if (!$(id).value || $(id).value === autoDay) $(id).value = t;
  autoDay = t;
  render();
}
function showApp() {
  $('#login').hidden = true; $('#app').hidden = false;
  $('#vFecha').value = today(); $('#mFecha').value = today();
  if (D) Q.forEach(applyLocal);
  route(); render();
}
function logout(msg) {
  pin = ''; me = null; D = null; Q = [];
  ['pin', 'me', 'data', 'queue'].forEach(LS.del);
  unlocked = false; priv = LS.get('ocultar', true);
  document.body.classList.remove('dentro'); $('#app').hidden = true; $('#hsave').hidden = true; $('#eye').hidden = true; $('#privBox').hidden = true; $('#qrBox').hidden = true;
  showLogin(msg);
}
async function showLogin(msg) {
  const L = $('#login'); L.hidden = false; $('#app').hidden = true;
  if (!API) { setNet('off', 'Falta configurar'); L.innerHTML = '<h2>Falta un paso</h2><p class="muted">Pega el enlace de tu servidor (la URL que termina en /exec) en el archivo <b>config.js</b> y vuelve a publicar la app.</p>'; return; }
  setNet('sync', 'Conectando…');
  let st;
  try { st = await call('estado'); setNet('ok', 'Conectado'); }
  catch (e) { setNet('off', 'Sin conexión'); L.innerHTML = '<h2>Sin conexión</h2><p class="muted">Para entrar la primera vez necesitas internet.</p><button class="btn dark" onclick="location.reload()">Reintentar</button>'; return; }
  if (!st.instalada) {
    L.innerHTML = `<h2>¡Bienvenidos!</h2><p class="muted">Crea tu usuario. Serás quien administra la app y luego agregas a tu pareja en Más › Personas.</p>
      <form id="first" class="stack" style="text-align:start"><label>Tu nombre<input id="fN" maxlength="40" required></label>
      <label>Tu PIN (4 a 8 números)<input id="fP" inputmode="numeric" type="password" maxlength="8" required></label>
      <label>Repite el PIN<input id="fP2" inputmode="numeric" type="password" maxlength="8" required></label><div id="fW" class="warn"></div>
      <button class="big" type="submit">Empezar</button></form>`;
    $('#first').addEventListener('submit', async e => {
      e.preventDefault(); e.stopPropagation();
      const n = $('#fN').value.trim(), p = $('#fP').value.trim();
      if (!/^\d{4,8}$/.test(p)) return $('#fW').textContent = 'El PIN debe tener de 4 a 8 números.';
      if (p !== $('#fP2').value.trim()) return $('#fW').textContent = 'Los PIN no coinciden.';
      try { pin = p; await call('crearAdmin', { nombre: n, pin: p }); await login(p); } catch (er) { $('#fW').textContent = er.server ? er.message : 'Sin conexión. Intenta de nuevo.'; }
    }, true);
    return;
  }
  let typed = '';
  const draw = (w) => {
    L.innerHTML = `<h2>Entra con tu PIN</h2>${w ? `<p class="warn">${esc(w)}</p>` : ''}<div class="pinv">${[...Array(Math.max(4, typed.length))].map((_, i) => `<i class="${i < typed.length ? 'f' : ''}"></i>`).join('')}</div>
      <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-k="${n}">${n}</button>`).join('')}<button data-k="del" aria-label="Borrar">⌫</button><button data-k="0">0</button><button data-k="ok" style="background:var(--plum);color:#fff">OK</button></div>`;
  };
  draw(msg);
  L.onclick = async e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = b.dataset.k;
    if (k === 'del') typed = typed.slice(0, -1);
    else if (k === 'ok') {
      if (typed.length < 4) return;
      const p = typed; typed = '';
      draw(); setNet('sync', 'Entrando…');
      try { await login(p); L.onclick = null; } catch (er) { setNet('ok', 'Conectado'); draw(er.server ? er.message : 'Sin conexión. Intenta de nuevo.'); }
      return;
    } else if (typed.length < 8) typed += k;
    draw();
  };
}
async function login(p) {
  pin = p;
  const j = await call('login');
  me = j.yo; D = j.datos; Q = [];
  LS.set('pin', pin); LS.set('me', me); LS.set('data', D); LS.set('queue', Q);
  lastOk = Date.now();
  showApp(); setNet('ok'); loadQR();
}

addEventListener('online', sync);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
  const fuera = hiddenAt ? Date.now() - hiddenAt : 0;
  if (fuera > 15 * 60000) unlocked = false;                       // más de 15 min fuera = app cerrada: pide el PIN otra vez
  if (LS.get('ocultar', true) && !priv && fuera > 60000) { priv = true; render(); }
  newDay(); if (pin) sync();
});
setInterval(() => {
  if (document.visibilityState !== 'visible' || !pin) return;
  newDay();
  const a = document.activeElement;
  if (a && a.matches && a.matches('input,textarea,select') && !Q.length) return; // no interrumpir mientras escribes
  sync();
}, 60000);

/* ================= asistente de voz ================= */
const VOZ = (() => {
  const UNI = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13,
    catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22,
    veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50,
    sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
    cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700,
    ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900 };
  const MULT = { mil: 1000, luca: 1000, lucas: 1000, millon: 1e6, millones: 1e6 };
  const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'pastel', 'pasteles', 'por', 'para', 'con', 'y', 'a', 'un', 'una', 'unos', 'unas']);
  const METODOS = [[/\befectivo|plata en mano|cash\b/, 'Efectivo'], [/\bnequi\b/, 'Nequi'], [/\bdaviplata\b/, 'Daviplata'],
    [/\btransferencia|transfiri|consign|bancolombia|bre ?b\b|llave\b/, 'Transferencia']];
  const sing = w => w.length > 4 && w.endsWith('es') && !w.endsWith('ces') ? [w, w.slice(0, -2), w.slice(0, -1)] : w.length > 3 && w.endsWith('s') ? [w, w.slice(0, -1)] : [w];

  function limpiar(t) {
    let s = normal(t).replace(/\$/g, ' ').replace(/(\d)[.,](?=\d{3}\b)/g, '$1').replace(/[¿?¡!.,;:]/g, ' ').replace(/\s+/g, ' ').trim();
    // número en palabras -> dígitos ("quince mil", "dos lucas", "veinte y cinco mil")
    const w = s.split(' '), out = [];
    for (let i = 0; i < w.length;) {
      const isNum = x => x in UNI || x in MULT || /^\d+$/.test(x);
      if (!isNum(w[i])) { out.push(w[i]); i++; continue; }
      let total = 0, cur = 0, j = i, used = false;
      while (j < w.length) {
        const x = w[j];
        if (/^\d+$/.test(x)) { cur += +x; used = true; j++; }
        else if (x in UNI) { if ((x === 'un' || x === 'una') && j + 1 < w.length && !(w[j + 1] in MULT) && !(w[j + 1] in UNI)) { cur += 1; used = true; j++; break; } cur += UNI[x]; used = true; j++; }
        else if (x in MULT) { cur = (cur || 1) * MULT[x]; total += cur; cur = 0; used = true; j++; }
        else if (x === 'y' && used && j + 1 < w.length && (w[j + 1] in UNI) && UNI[w[j + 1]] < 10) { j++; }
        else break;
      }
      if (!used) { out.push(w[i]); i++; continue; }
      out.push(String(Math.round(total + cur)));
      i = j;
    }
    return out.join(' ');
  }

  function fecha(s) {
    const t = today();
    let m;
    if (/\bpasado manana\b/.test(s)) return { f: addDays(t, 2), s: s.replace(/\bpasado manana\b/, ' ') };
    if (/\b(para|el|de) manana\b|\bmanana\b(?! (en la|por la) )/.test(s) && !/\b(en|por) la manana\b/.test(s)) return { f: addDays(t, 1), s: s.replace(/\bmanana\b/, ' ') };
    if (/\bhoy\b/.test(s)) return { f: t, s: s.replace(/\bhoy\b/, ' ') };
    if (/\bayer\b/.test(s)) return { f: addDays(t, -1), s: s.replace(/\bayer\b/, ' ') };
    if ((m = s.match(/\b(?:el )?(\d{1,2}) de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/))) {
      const mes = MESES.indexOf(m[2]) + 1, y = +t.slice(0, 4);
      let f = `${y}-${String(mes).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`;
      if (f < addDays(t, -60)) f = `${y + 1}${f.slice(4)}`;
      return { f, s: s.replace(m[0], ' ') };
    }
    for (let i = 0; i < 7; i++) {
      const re = new RegExp(`\\b(?:el |este |para el )?${DIAS[i]}\\b`);
      if (re.test(s)) {
        const hoyD = keyDate(t).getUTCDay();
        const d = (i - hoyD + 7) % 7;
        return { f: addDays(t, d), s: s.replace(re, ' ') };
      }
    }
    if ((m = s.match(/\b(?:para el|el dia|el) (\d{1,2})\b(?! (de|del|pollo|cerdo))/))) {
      const dia = +m[1];
      if (dia >= 1 && dia <= 31) {
        let f = t.slice(0, 8) + String(dia).padStart(2, '0');
        if (f < t) { const nm = addDays(t.slice(0, 8) + '28', 7); f = nm.slice(0, 8) + String(dia).padStart(2, '0'); }
        return { f, s: s.replace(m[0], ' ') };
      }
    }
    return { f: '', s };
  }

  function productos(s) {
    const act = D.productos.filter(p => p.activo !== false);
    const kw = act.map(p => ({ p, k: normal(p.nombre).split(' ').filter(w => !STOP.has(w)) }));
    const toks = s.split(' '), items = [], usados = new Set();
    toks.forEach((w, i) => {
      for (const f of sing(w)) {
        const cands = kw.filter(x => x.k.length && (x.k[0] === f || x.k.some(k => k === f)));
        if (!cands.length) continue;
        // elige el producto con más palabras presentes en la frase
        cands.sort((a, b) => b.k.filter(k => toks.some(t => sing(t).includes(k))).length - a.k.filter(k => toks.some(t => sing(t).includes(k))).length);
        const p = cands[0].p;
        if (usados.has(p.id + ':' + i)) return;
        let cant = 0;
        for (let j = i - 1; j >= Math.max(0, i - 4); j--) { if (/^\d+$/.test(toks[j])) { cant = +toks[j]; break; } if (!STOP.has(toks[j]) && !/^(mas|y)$/.test(toks[j])) break; }
        const prev = items.find(x => x.pid === p.id && x.pos === i);
        if (!prev) { items.push({ pid: p.id, nombre: p.nombre, precio: p.precio, cant: cant || 1, pos: i }); usados.add(p.id + ':' + i); }
        return;
      }
    });
    // une repetidos ("2 de pollo ... y 1 de pollo")
    const res = [];
    items.forEach(it => { const r = res.find(x => x.pid === it.pid); if (r) r.cant += it.cant; else res.push({ pid: it.pid, nombre: it.nombre, precio: it.precio, cant: it.cant }); });
    return res;
  }

  // ¿la palabra dicha se parece al nombre? (el micrófono a veces entiende "Lora" por "Laura")
  function sim(a, b) {
    if (a === b) return 1;
    if (a.length < 4 || b.length < 4) return 0;
    const m = [...Array(b.length + 1)].map((_, i) => [i]);
    for (let j = 1; j <= a.length; j++) m[0][j] = j;
    for (let i = 1; i <= b.length; i++) for (let j = 1; j <= a.length; j++)
      m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (b[i - 1] === a[j - 1] ? 0 : 1));
    const dist = m[b.length][a.length];
    if (a[0] === b[0] && dist <= 2 && Math.max(a.length, b.length) >= 5) return 0.8;
    return 1 - dist / Math.max(a.length, b.length);
  }
  function clientes(s) {
    const toks = s.split(' ').filter(w => w.length >= 3 && !STOP.has(w));
    const res = [];
    for (const c of D.clientes) {
      const ct = normal(c.nombre).split(' ').filter(w => w.length >= 2);
      if (!ct.length) continue;
      let score = 0;
      ct.forEach((w, k) => { const best = Math.max(0, ...toks.map(t => sim(t, w))); if (best >= 0.8) score += k === 0 ? 2 : 1; });
      const first = Math.max(0, ...toks.map(t => sim(t, ct[0])));
      if (first >= 0.8 || score >= 2) res.push({ c, score });
    }
    res.sort((a, b) => b.score - a.score);
    if (res.length > 1 && res[0].score > res[1].score) return [res[0].c];
    return res.map(r => r.c);
  }
  function nombreNuevo(s) {
    const malos = /^(pastel|pasteles|hoy|manana|nequi|efectivo|daviplata|transferencia|pedido|pedidos|venta|entrega|todo|fiado|debe|pago|pagado|mil|lucas|\d+)$/;
    const esProd = w => D.productos.some(p => normal(p.nombre).split(' ').some(k => sing(w).includes(k)));
    for (const m of s.matchAll(/\b(?:de|para|a|cliente|clienta|senora|senor|don|dona)\s+([a-z]+(?:\s+[a-z]+)?)/g)) {
      const ws = [];
      for (const w of m[1].split(' ')) { if (malos.test(w) || STOP.has(w) || esProd(w) || DIAS.includes(w)) break; ws.push(w); }
      if (ws.length) return ws.slice(0, 2).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
    }
    return '';
  }
  const metodoDe = s => { for (const [re, m] of METODOS) if (re.test(s)) return m; return ''; };
  const montoDe = (s, items) => {
    // el monto es el número más grande que no sea una cantidad de productos ni una fecha
    const ns = (s.match(/\b\d+\b/g) || []).map(Number).filter(n => !items.some(i => i.cant === n) || n >= 1000);
    if (!ns.length) return 0;
    let n = Math.max(...ns);
    if (n > 0 && n < 1000) n *= 1000;           // "pagó 15" = 15 mil
    return n;
  };
  const pendientesDe = cid => D.ventas.filter(v => v.clienteId === cid && X.saldo[v.id] > 0)
    .sort((a, b) => (isSale(a) === isSale(b) ? a.fecha.localeCompare(b.fecha) : isSale(a) ? -1 : 1));

  /** Convierte lo dicho en un plan: { tipo, resumen, decir, ejecutar(), opciones? } */
  function interpretar(texto) {
    const s0 = limpiar(texto);
    if (!s0) return { tipo: 'nada', decir: 'No te escuché.' };
    if (/^(cancela|cancelar|nada|olvidalo|no)$/.test(s0)) return { tipo: 'nada', decir: 'Listo, no hago nada.' };
    const esPregunta = /^(que|quien|quienes|cuanto|cuantos|cuantas|dime|hay|como voy|cual)\b/.test(s0);
    const { f, s } = fecha(s0);
    const items = productos(s);
    const cls = clientes(s);
    const metodo = metodoDe(s);
    const quiereEntrega = /\b(entregue|entregado|entregada|entrega|entregar|ya le lleve|le lleve|deje el pedido|ya recogio|recogio)\b/.test(s);
    const quierePedido = /\b(pedido|pedidos|encargo|encargue|encargaron|encargado|me pidio|pidio|pidieron|me pidieron|aparta|apartar|aparte|reserva|reservar|separar|separa)\b/.test(s);
    const quiereVenta = /\b(vendi|venta|vendimos|vendio)\b/.test(s);
    const quierePago = /\b(pago|pagado|pagada|pague|abono|abonaron|consigno|transfirio|me dio|me dieron|cancelo|me pagaron|me consigno)\b/.test(s);
    const debe = /\b(fiado|fio|debe|debiendo|queda debiendo|sin pagar|no pago|despues paga|paga al entregar|pago al entregar|contra entrega)\b/.test(s);
    const cli = cls[0] || null, ambiguo = cls.length > 1;

    if (esPregunta) return consulta(s0, s, f, cls);
    if (ambiguo && !(quiereVenta && !debe)) return { tipo: 'elegir', decir: `Hay varios clientes que se llaman parecido. ¿Cuál es?`, opciones: cls.slice(0, 4), texto };

    // ENTREGA
    const tienePedido = cli && D.ventas.some(v => v.estado === 'pedido' && v.clienteId === cli.id);
    if (quiereEntrega && (!items.length || tienePedido)) {
      if (!cli) return noEntendi('¿A quién le entregaste? Di, por ejemplo: entregué el pedido de Laura.');
      const ps = D.ventas.filter(v => v.estado === 'pedido' && v.clienteId === cli.id).sort((a, b) => Math.abs(daysBetween(a.fecha, today())) - Math.abs(daysBetween(b.fecha, today())));
      if (!ps.length) return noEntendi(`${cli.nombre} no tiene pedidos por entregar.`);
      const v = ps[0], saldo = X.saldo[v.id];
      const conPago = quierePago && !debe && saldo > 0;
      const met = metodo || LS.get('metodo', 'Efectivo');
      return {
        tipo: 'accion', titulo: 'Entregar pedido',
        lineas: [`Cliente: ${cli.nombre}`, `Pedido: ${v.detalle}`, `Era para: ${shortDay(v.fecha)}`, conPago ? `Pagó lo que faltaba: ${moneyV(saldo)} (${met})` : saldo ? `Queda debiendo: ${moneyV(saldo)}` : 'Ya estaba pagado'],
        decir: `Entregar el pedido de ${cli.nombre}: ${v.detalle}.${conPago ? ` Y pagó ${pesos(saldo)} por ${met}.` : saldo ? ` Queda debiendo ${pesos(saldo)}.` : ''} ¿Lo registro?`,
        ejecutar() {
          const d = { id: v.id, fecha: today() };
          if (conPago) { d.pago = { id: newId('g'), monto: saldo, fecha: today(), metodo: met }; LS.set('metodo', met); }
          queue('entregar', d);
          return 'Listo, pedido entregado.';
        }
      };
    }

    // PEDIDO NUEVO
    if (items.length && (quierePedido || (f && f > today() && !quiereVenta))) {
      const nuevo = !cli ? nombreNuevo(s) : '';
      if (!cli && !nuevo) return noEntendi('¿Para quién es el pedido? Di, por ejemplo: pedido de Laura, 3 de pollo para el sábado.');
      const fe = f || addDays(today(), 1);
      const total = items.reduce((a, i) => a + i.precio * i.cant, 0);
      const abono = quierePago && !debe ? (montoDe(s, items) || 0) : 0;
      const anticipo = /\b(todo|completo|pago todo|pagado)\b/.test(s) && quierePago && !debe ? total : Math.min(abono, total);
      const met = metodo || LS.get('metodo', 'Efectivo');
      const ex = cli ? D.ventas.find(v => v.estado === 'pedido' && v.clienteId === cli.id && v.fecha === fe) : null;
      const quien = cli ? cli.nombre : nuevo;
      const det = items.map(i => `${i.cant} ${i.nombre}`).join(', ');
      return {
        tipo: 'accion', titulo: ex ? 'Sumar al pedido' : 'Pedido nuevo',
        lineas: [`Cliente: ${quien}${cli ? '' : ' (cliente nuevo)'}`, `Productos: ${det}`, `Para: ${longDay(fe)}`, `Total: ${moneyV(total)}`,
          anticipo ? `Anticipo: ${moneyV(anticipo)} (${met})` : 'Paga al entregar', ex ? `Se suma a su pedido de ese día (${ex.detalle})` : ''].filter(Boolean),
        decir: `${ex ? 'Sumar al pedido' : 'Pedido'} de ${quien}: ${det}, para el ${longDay(fe)}. Total ${pesos(total)}.${anticipo ? ` Anticipo de ${pesos(anticipo)} por ${met}.` : ''} ¿Lo registro?`,
        ejecutar() {
          const its = items.map(({ pid, nombre, precio, cant }) => ({ pid, nombre, precio, cant }));
          if (ex) {
            const m = (ex.items || []).map(i => ({ ...i }));
            for (const n of its) { const k = m.find(i => i.pid === n.pid && i.precio === n.precio); if (k) k.cant += n.cant; else m.push(n); }
            queue('editarVenta', { id: ex.id, fecha: ex.fecha, vendedorId: ex.vendedorId, clienteId: ex.clienteId, items: m, nota: ex.nota || '' });
            if (anticipo) queue('pago', { id: newId('g'), ventaId: ex.id, monto: anticipo, fecha: today(), metodo: met });
          } else {
            const d = { id: newId('v'), fecha: fe, vendedorId: me.id, items: its, nota: 'Registrado por voz', estado: 'pedido', fechaPedido: today() };
            if (cli) d.clienteId = cli.id; else d.nuevoCliente = { id: newId('c'), nombre: nuevo, telefono: '' };
            if (anticipo) d.pago = { id: newId('g'), monto: anticipo, fecha: today(), metodo: met };
            queue('venta', d);
          }
          if (anticipo) LS.set('metodo', met);
          return ex ? 'Listo, sumado al pedido.' : 'Listo, pedido registrado.';
        }
      };
    }

    // VENTA
    if (items.length) {
      const total = items.reduce((a, i) => a + i.precio * i.cant, 0);
      const nuevo = !cli && debe ? nombreNuevo(s) : '';
      if (debe && !cli && !nuevo) return noEntendi('Para dejarla debiendo necesito el nombre del cliente.');
      const met = metodo || LS.get('metodo', 'Efectivo');
      const abono = quierePago && debe ? Math.min(montoDe(s, items), total) : 0;
      const quien = cli ? cli.nombre : nuevo;
      const det = items.map(i => `${i.cant} ${i.nombre}`).join(', ');
      const fe = f && f <= today() ? f : today();
      return {
        tipo: 'accion', titulo: 'Venta',
        lineas: [quien ? `Cliente: ${quien}${cli ? '' : ' (cliente nuevo)'}` : 'Sin cliente', `Productos: ${det}`, `Total: ${moneyV(total)}`,
          debe ? (abono ? `Abonó ${moneyV(abono)} (${met}) · debe ${moneyV(total - abono)}` : `Queda debiendo ${moneyV(total)}`) : `Pagada (${met})`, fe !== today() ? `Fecha: ${shortDay(fe)}` : ''].filter(Boolean),
        decir: `Venta${quien ? ' a ' + quien : ''}: ${det}. Total ${pesos(total)}, ${debe ? (abono ? `abonó ${pesos(abono)}` : 'queda debiendo') : 'pagada por ' + met}. ¿La registro?`,
        ejecutar() {
          const d = { id: newId('v'), fecha: fe, vendedorId: me.id, items: items.map(({ pid, nombre, precio, cant }) => ({ pid, nombre, precio, cant })), nota: 'Registrado por voz' };
          if (cli) d.clienteId = cli.id; else if (nuevo) d.nuevoCliente = { id: newId('c'), nombre: nuevo, telefono: '' };
          const monto = debe ? abono : total;
          if (monto > 0) { d.pago = { id: newId('g'), monto, fecha: fe, metodo: met }; LS.set('metodo', met); }
          queue('venta', d);
          return 'Listo, venta registrada.';
        }
      };
    }

    // PAGO
    if (quierePago || metodo) {
      if (!cli) return noEntendi('¿Quién te pagó? Di, por ejemplo: Laura pagó 15 mil por Nequi.');
      const pend = pendientesDe(cli.id), deuda = pend.reduce((a, v) => a + X.saldo[v.id], 0);
      if (!deuda) return noEntendi(`${cli.nombre} no tiene nada pendiente por pagar.`);
      let monto = /\b(todo|completo|lo que debe|lo que debia|el total|todo lo que)\b/.test(s) ? deuda : montoDe(s, []);
      if (!monto) monto = deuda;
      const sobra = Math.max(0, monto - deuda); monto = Math.min(monto, deuda);
      const met = metodo || LS.get('metodo', 'Efectivo');
      const plan = []; let r = monto;
      for (const v of pend) { if (r <= 0) break; const m = Math.min(r, X.saldo[v.id]); plan.push({ v, m }); r -= m; }
      return {
        tipo: 'accion', titulo: 'Registrar pago',
        lineas: [`Cliente: ${cli.nombre}`, `Monto: ${moneyV(monto)} (${met})`, ...plan.map(x => `${x.v.estado === 'pedido' ? 'Pedido' : 'Venta'} del ${shortDay(x.v.fecha)}: ${moneyV(x.m)}`),
          monto < deuda ? `Seguirá debiendo: ${moneyV(deuda - monto)}` : 'Queda a paz y salvo', sobra ? `Ojo: dijiste ${moneyV(monto + sobra)}, pero solo debía ${moneyV(deuda)}` : ''].filter(Boolean),
        decir: `Pago de ${cli.nombre} por ${pesos(monto)}, en ${met}.${monto < deuda ? ` Seguirá debiendo ${pesos(deuda - monto)}.` : ' Queda a paz y salvo.'} ¿Lo registro?`,
        ejecutar() {
          plan.forEach(x => queue('pago', { id: newId('g'), ventaId: x.v.id, monto: x.m, fecha: today(), metodo: met }));
          LS.set('metodo', met);
          return 'Listo, pago registrado.';
        }
      };
    }
    return noEntendi('No entendí. Puedes decir, por ejemplo: entregué el pedido de Laura.');
  }

  function consulta(s0, s, f, cls) {
    const cli = cls[0];
    if (cli && /\b(debe|deben|debia|saldo)\b/.test(s0)) {
      const d = pendientesDe(cli.id).filter(isSale).reduce((a, v) => a + X.saldo[v.id], 0);
      const ped = D.ventas.filter(v => v.estado === 'pedido' && v.clienteId === cli.id);
      return { tipo: 'respuesta', lineas: [`${cli.nombre} debe ${moneyV(d)}`, ped.length ? `Tiene ${plural(ped.length, 'pedido', 'pedidos')} por entregar` : ''].filter(Boolean),
        decir: d ? `${cli.nombre} te debe ${pesos(d)}.` : `${cli.nombre} no te debe nada.` };
    }
    if (/\b(entregar|entrega|entregas|pedidos|preparar|hacer|hago|cocinar)\b/.test(s0) || (f && /\b(tengo|hay)\b/.test(s0))) {
      const fe = f || today();
      const vs = D.ventas.filter(v => v.estado === 'pedido' && (f ? v.fecha === fe : v.fecha <= fe));
      if (!vs.length) return { tipo: 'respuesta', lineas: ['No hay pedidos'], decir: `No tienes pedidos para ${f ? 'el ' + longDay(fe) : 'hoy'}.` };
      const tot = sumItems(vs).map(([n, q]) => `${q} ${n}`).join(', ');
      const quienes = [...new Set(vs.map(v => cliName(v.clienteId)))];
      return { tipo: 'respuesta', lineas: [`${f ? longDay(fe) : 'Hoy (y atrasados)'}: ${plural(vs.length, 'pedido', 'pedidos')}`, tot, 'Para: ' + quienes.join(', ')],
        decir: `${f ? 'Para el ' + longDay(fe) : 'Para hoy'} tienes ${plural(vs.length, 'pedido', 'pedidos')}: ${tot}. Son de ${quienes.join(', ')}.` };
    }
    if (/\b(vendi|vendimos|ventas|venta|vendido)\b/.test(s0)) {
      const semana = /\bsemana\b/.test(s0), mes = /\bmes\b/.test(s0);
      const desde = semana ? addDays(today(), -6) : mes ? today().slice(0, 8) + '01' : (f || today()), hasta = f || today();
      const vs = D.ventas.filter(v => isSale(v) && v.fecha >= desde && v.fecha <= hasta), tot = vs.reduce((a, v) => a + v.total, 0);
      const cuando = semana ? 'en los últimos 7 días' : mes ? 'este mes' : f && f !== today() ? 'el ' + longDay(f) : 'hoy';
      return { tipo: 'respuesta', lineas: [`Vendido ${cuando}: ${moneyV(tot)}`, plural(vs.length, 'venta', 'ventas')], decir: `${cuando[0].toUpperCase() + cuando.slice(1)} has vendido ${pesos(tot)}, en ${plural(vs.length, 'venta', 'ventas')}.` };
    }
    if (/\b(deben|cobrar|me deben|debe)\b/.test(s0)) {
      const G = pendingByClient(), tot = G.reduce((a, g) => a + g.debe, 0);
      return { tipo: 'respuesta', lineas: [`Te deben ${moneyV(tot)}`, ...G.slice(0, 5).map(g => `${cliName(g.cid)}: ${moneyV(g.debe)}`)],
        decir: G.length ? `Te deben ${pesos(tot)} entre ${plural(G.length, 'cliente', 'clientes')}. ${G.slice(0, 3).map(g => `${cliName(g.cid)}, ${pesos(g.debe)}`).join('; ')}.` : 'Nadie te debe nada.' };
    }
    return noEntendi('Puedes preguntar: ¿qué tengo para entregar hoy?, ¿cuánto vendí hoy?, ¿cuánto me debe Laura?, o ¿quién me debe?');
  }
  const noEntendi = msg => ({ tipo: 'nada', decir: msg });
  const pesos = n => { n = Math.round(n); return n % 1000 === 0 && n >= 1000 ? `${numFmt.format(n / 1000)} mil pesos` : `${numFmt.format(n)} pesos`; };
  const esSi = t => /^(si|sí|claro|dale|listo|ok|okay|okey|de una|correcto|confirmo|confirmar|registra|registralo|hagale|hazlo|guardalo|guarda|si senor|si senora|asi es|perfecto|exacto)\b/.test(normal(t).replace(/[.,!¡¿?]/g, '').trim());
  const esNo = t => /^(no|cancela|cancelar|nada|negativo|olvidalo|espera|para)\b/.test(normal(t).replace(/[.,!¡¿?]/g, '').trim());
  return { interpretar, limpiar, fecha, esSi, esNo, pesos };
})();
window.__wbVoz = VOZ;   // para pruebas

/* ---------- micrófono y voz ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let vozPlan = null, vozRec = null, vozEstado = 'cerrado';
const vozHabla = () => LS.get('vozHabla', true) && 'speechSynthesis' in window;
function vozUI(estado, txt) {
  vozEstado = estado;
  $('#vozBox').hidden = estado === 'cerrado';
  $('#vozFab').classList.toggle('on', estado === 'escuchando' || estado === 'confirmando');
  $('#vozEst').textContent = { escuchando: 'Te escucho…', confirmando: 'Di "sí" para registrar o "no" para cancelar', pensando: 'Un momento…', listo: '', error: '' }[estado] || '';
  if (txt != null) $('#vozTxt').textContent = txt;
}
function hablar(texto, luego) {
  if (!vozHabla()) { if (luego) setTimeout(luego, 150); return; }
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = 'es-CO'; u.rate = 1.05;
    const v = speechSynthesis.getVoices().find(x => /^es[-_](CO|419|MX|US)/i.test(x.lang)) || speechSynthesis.getVoices().find(x => /^es/i.test(x.lang));
    if (v) u.voice = v;
    let hecho = false;
    const fin = () => { if (hecho) return; hecho = true; if (luego) setTimeout(luego, 250); };
    u.onend = fin; u.onerror = fin;
    setTimeout(fin, 1500 + texto.length * 75);   // por si el celular no avisa cuando termina
    speechSynthesis.speak(u);
  } catch { if (luego) luego(); }
}
function escuchar(modo) {
  if (!SR) { toast('Este navegador no permite hablarle a la app. Usa Chrome.'); return; }
  try { if (vozRec) vozRec.abort(); } catch {}
  const r = new SR();
  r.lang = 'es-CO'; r.interimResults = true; r.maxAlternatives = 3; r.continuous = false;
  let final = '', alts = [];
  r.onresult = e => {
    let t = '';
    for (const res of e.results) { t += res[0].transcript; if (res.isFinal) { final = t; alts = [...res].map(a => a.transcript); } }
    $('#vozTxt').textContent = '“' + t + '”';
  };
  r.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { vozUI('error', 'Dale permiso de micrófono a la app (en Chrome: candado › Micrófono › Permitir).'); } };
  r.onend = () => {
    vozRec = null;
    if (vozEstado === 'cerrado') return;
    if (modo === 'confirmar') {
      if (final && VOZ.esSi(final)) return vozConfirmar();
      if (final && VOZ.esNo(final)) return vozCancelar('Cancelado.');
      vozUI('confirmando'); $('#vozEst').textContent = 'No te escuché bien. Toca "Sí, registrar" o "No".'; return;
    }
    if (!final) { vozUI('error'); $('#vozEst').textContent = 'No te escuché. Toca el micrófono e inténtalo de nuevo.'; return; }
    // usa la alternativa que mejor se entienda
    let plan = null;
    for (const a of [final, ...alts]) { const p = VOZ.interpretar(a); if (!plan || (plan.tipo === 'nada' && p.tipo !== 'nada')) plan = p; if (p.tipo !== 'nada') break; }
    if (plan.tipo === 'nada' && !/^(cancela|cancelar|nada|olvidalo|no)$/.test(normal(final).trim())) {
      const L = LS.get('vozNo', []); L.unshift({ t: final, f: new Date().toISOString() }); LS.set('vozNo', L.slice(0, 20));
    }
    mostrarPlan(plan);
  };
  vozRec = r;
  vozUI(modo === 'confirmar' ? 'confirmando' : 'escuchando', modo === 'confirmar' ? null : '');
  if (modo !== 'confirmar') { $('#vozPlan').innerHTML = ''; $('#vozBtns').hidden = true; }
  try { r.start(); } catch { vozUI('error', 'No se pudo usar el micrófono.'); }
}
function mostrarPlan(plan) {
  vozPlan = plan;
  const L = plan.lineas || [];
  if (plan.tipo === 'elegir') {
    $('#vozPlan').innerHTML = `<div class="vozcard"><b>¿Cuál cliente?</b>${plan.opciones.map(c => `<button class="btn" data-vozcli="${esc(c.id)}">${esc(c.nombre)}${c.telefono ? ' · ' + esc(c.telefono) : ''}</button>`).join('')}</div>`;
    $('#vozBtns').hidden = true; vozUI('listo'); hablar(plan.decir); return;
  }
  $('#vozPlan').innerHTML = L.length || plan.titulo ? `<div class="vozcard">${plan.titulo ? `<b>${esc(plan.titulo)}</b>` : ''}${L.map(l => `<div>${esc(l)}</div>`).join('')}</div>` : `<div class="vozcard"><div>${esc(plan.decir)}</div></div>`;
  $('#vozBtns').hidden = plan.tipo !== 'accion';
  if (plan.tipo === 'accion') { vozUI('confirmando'); hablar(plan.decir, () => { if (vozEstado === 'confirmando' && vozPlan === plan) escuchar('confirmar'); }); }
  else { vozUI('listo'); if (plan.tipo === 'nada') $('#vozEst').textContent = 'Toca el micrófono para intentarlo otra vez.'; hablar(plan.decir); }
}
function vozConfirmar() {
  const p = vozPlan; if (!p || !p.ejecutar) return;
  try { if (vozRec) vozRec.abort(); } catch {}
  vozPlan = null;
  const msg = p.ejecutar();
  $('#vozBtns').hidden = true; vozUI('listo'); $('#vozEst').textContent = msg;
  hablar(msg);
  setTimeout(() => { if (vozEstado === 'listo' && !vozPlan) vozUI('cerrado'); }, 2500);
}
function vozCancelar(msg) {
  try { if (vozRec) vozRec.abort(); } catch {}
  vozPlan = null; $('#vozBtns').hidden = true; vozUI('listo'); $('#vozEst').textContent = msg || 'Cancelado.';
  if (msg) hablar(msg);
}
$('#vozFab').hidden = !SR;
$('#vozFab').addEventListener('click', () => { if (vozEstado === 'escuchando') { try { vozRec.stop(); } catch {} return; } $('#vozHelp').hidden = true; escuchar('orden'); });
$('#vozBox').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.vozcli) {
    const c = X.cli[b.dataset.vozcli]; const t = $('#vozTxt').textContent.replace(/[“”]/g, '');
    // vuelve a interpretar, dejando solo ese cliente con ese nombre
    const otros = D.clientes; D.clientes = [c]; const plan = VOZ.interpretar(t); D.clientes = otros; mostrarPlan(plan); return;
  }
  if (b.id === 'vozSi') vozConfirmar();
  else if (b.id === 'vozNo') vozCancelar();
  else if (b.id === 'vozOtra') escuchar('orden');
  else if (b.id === 'vozCerrar') { try { if (vozRec) vozRec.abort(); } catch {} try { speechSynthesis.cancel(); } catch {} vozPlan = null; vozUI('cerrado'); }
  else if (b.id === 'vozAyuda') $('#vozHelp').hidden = !$('#vozHelp').hidden;
});
document.addEventListener('change', e => { if (e.target.id === 'prefVoz') LS.set('vozHabla', e.target.checked); });

if (pin && me && D) { showApp(); sync(); } else if (pin && API) { login(pin).catch(() => showLogin()); } else showLogin();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
