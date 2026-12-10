/* monitor-argiminas — app "mãe" da Argiminas (ANM + DOU + Mapa). No iPhone é SÓ PARA VER.
   Os dados chegam do repositório PRIVADO argiminas/monitor-argiminas-dados (pacote.json),
   montado pelo Apps Script "monitor-argiminas", que só LÊ o que o monitor-anm e o monitor-dou já geraram. */
'use strict';

const VERSAO_APP = 'ma-v1';
const DADOS_API = 'https://api.github.com/repos/argiminas/monitor-argiminas-dados/contents/';
const SIGMINE = 'https://geo.anm.gov.br/arcgis/rest/services/SIGMINE/dados_anm/MapServer/0/query';
const ORDEM_EMPRESAS = ['Argiminas', 'Venezia', 'Fontana', 'Rio Morto', 'Brasinor', 'Minertrans'];
const params = new URLSearchParams(location.search);
const TESTE = params.get('teste'); // ?teste=1 → usa o pacote guardado pela página teste/ (só no PC)

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// ------------------------------------------------------------ guardar no aparelho
function lerPref(k, padrao = '') { try { const v = localStorage.getItem(k); return v === null ? padrao : v; } catch { return padrao; } }
function gravarPref(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } }

// ------------------------------------------------------------ utilidades
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const digitos = (s) => String(s || '').replace(/\D/g, '');
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function isoBR(s) { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; }
function isoLocal(d = new Date()) { const z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; }
const hojeIso = () => isoLocal();
function somaDias(iso, n) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoLocal(d); }
function diasAte(iso) { return Math.round((new Date(iso + 'T12:00:00') - new Date(hojeIso() + 'T12:00:00')) / 864e5); }
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function dataLonga(iso) { const d = new Date(iso + 'T12:00:00'); return `${SEMANA[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`; }
function dataCurta(iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : ''; }
function rotuloDia(iso) {
  const n = diasAte(iso);
  if (n === 0) return 'Hoje';
  if (n === -1) return 'Ontem';
  const d = new Date(iso + 'T12:00:00');
  return `${SEMANA[d.getDay()].replace(/^./, (c) => c.toUpperCase())}, ${dataCurta(iso)}`;
}
function quandoGerado(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const dia = isoLocal(d);
  return dia === hojeIso() ? `hoje ${hm}` : dia === somaDias(hojeIso(), -1) ? `ontem ${hm}` : `${dataCurta(dia)} ${hm}`;
}
function plural(n, um, varios) { return `${n} ${n === 1 ? um : varios}`; }
let toastT;
function toast(txt, ms = 2600) { const t = $('#toast'); t.textContent = txt; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
function abrirLink(url) { if (url) window.open(url, '_blank', 'noopener'); }

const IC = {
  arquivo: '<svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg>',
  mapa: '<svg viewBox="0 0 24 24"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>',
  externo: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  processo: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
};

// ------------------------------------------------------------ dados
let P = null; // pacote atual
function carregaPacoteLocal() {
  try {
    const txt = TESTE ? lerPref('ma-teste-pacote') : lerPref('ma-pacote');
    P = txt ? JSON.parse(txt) : null;
  } catch { P = null; }
}
const anm = () => (P && P.anm) || { processos: [], prazos: [], documentos: [], andamentos: [] };
const dou = () => (P && P.dou) || { dias: [] };
const procPorNum = (num) => anm().processos.find((p) => digitos(p.processo) === digitos(num));

function prazosAbertos() {
  return anm().prazos.filter((p) => !p.entregue).map((p) => ({ ...p, n: p.limiteIso ? diasAte(p.limiteIso) : null }))
    .sort((a, b) => (a.n ?? 1e9) - (b.n ?? 1e9));
}
function pilulaPrazo(p) {
  if (p.entregue) return '<span class="pilula g">✔ entregue</span>';
  if (!p.limiteIso) return '<span class="pilula a">a verificar</span>';
  const n = diasAte(p.limiteIso);
  if (n < 0) return `<span class="pilula v">vencido há ${plural(-n, 'dia', 'dias')}</span>`;
  if (n === 0) return '<span class="pilula v">vence hoje</span>';
  if (n === 1) return '<span class="pilula v">vence amanhã</span>';
  return `<span class="pilula ${n <= 7 ? 'v' : ''}">em ${n} dias</span>`;
}
function novidadesDoDia(iso) {
  const docs = anm().documentos.filter((d) => isoBR(d.encontrado) === iso);
  const ands = anm().andamentos.filter((a) => isoBR(a.encontrado) === iso);
  return { docs, ands, total: docs.length + ands.length };
}
function ultimoDiaComNovidade() {
  const dias = [...anm().documentos, ...anm().andamentos].map((x) => isoBR(x.encontrado)).filter(Boolean).sort();
  return dias[dias.length - 1] || '';
}
const douHoje = () => dou().dias.find((d) => d.data === hojeIso() && !d.extra);
function contaAtos(dia) {
  let n = 0;
  (dia.blocos || []).forEach((b) => { n += b.itens.length + b.empresas.filter((e) => e.texto).length; });
  return n;
}

// ------------------------------------------------------------ navegação
let telaAtual = 'inicio';
function vai(t, opc = {}) {
  telaAtual = t;
  $$('.tela').forEach((s) => s.classList.toggle('ativa', s.id === 't-' + t));
  $$('#barra button').forEach((b) => b.classList.toggle('on', b.dataset.vai === t));
  document.body.classList.toggle('modo-mapa', t === 'mapa');
  if (!opc.manterRolagem) window.scrollTo(0, 0);
  if (t === 'mapa') abreMapa(opc.processo);
  if (t === 'anm' && opc.aba) trocaAba(opc.aba);
  if (opc.processo === undefined) history.replaceState(null, '', '#' + t);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-vai]');
  if (b) { e.preventDefault(); fechaFolha(); vai(b.dataset.vai, { aba: b.dataset.aba }); return; }
  const p = e.target.closest('[data-proc]');
  if (p) { e.preventDefault(); abreProcesso(p.dataset.proc); return; }
  const m = e.target.closest('[data-mapa]');
  if (m) { e.preventDefault(); fechaFolha(); vai('mapa', { processo: m.dataset.mapa }); return; }
  const d = e.target.closest('[data-doc]');
  if (d) { e.preventDefault(); abreDocumento(d.dataset.doc); return; }
  const z = e.target.closest('[data-prazo]');
  if (z) { e.preventDefault(); abrePrazo(z.dataset.prazo); return; }
  const l = e.target.closest('[data-link]');
  if (l) { e.preventDefault(); abrirLink(l.dataset.link); }
});

// ------------------------------------------------------------ folha de detalhes
function abreFolha(titulo, meta, html) {
  $('#folha-titulo').textContent = titulo;
  $('#folha-meta').textContent = meta || '';
  $('#folha-corpo').innerHTML = html;
  $('#folha-corpo').scrollTop = 0;
  $('#veu').classList.add('aberto');
  $('#folha').classList.add('aberta');
}
function fechaFolha() { $('#veu').classList.remove('aberto'); $('#folha').classList.remove('aberta'); }
$('#veu').addEventListener('click', fechaFolha);
$('#folha-fechar').addEventListener('click', fechaFolha);
(() => { // puxar a folha para baixo fecha
  let y0 = null;
  const f = $('#folha');
  f.addEventListener('touchstart', (e) => { y0 = ($('#folha-corpo').scrollTop <= 0) ? e.touches[0].clientY : null; }, { passive: true });
  f.addEventListener('touchend', (e) => { if (y0 !== null && e.changedTouches[0].clientY - y0 > 80) fechaFolha(); y0 = null; });
})();
const campo = (r, v, inteiro) => (v === '' || v == null) ? '' : `<div class="campo${inteiro ? ' inteiro' : ''}"><div class="r">${esc(r)}</div><div class="v">${esc(v)}</div></div>`;

function itemDoc(d, comProcesso = true) {
  const res = d.resumo && !/^nao analisado/i.test(d.resumo) ? d.resumo : '';
  return `<button class="item toca" data-doc="${esc(d.doc)}"><div class="corpo">
    <div class="t">${esc(d.tipo)}</div>
    <div class="meta">${comProcesso ? `${esc(d.processo)} · ${esc(d.empresa)} · ` : ''}doc. de ${esc(d.dataDoc)}</div>
    ${res ? `<div class="d">${esc(res)}</div>` : ''}</div>
    <div class="dir">${d.exige ? '<span class="pilula v">exige ação</span>' : ''}</div></button>`;
}
function itemAnd(a, comProcesso = true) {
  return `<button class="item toca" data-proc="${esc(a.processo)}"><div class="corpo">
    <div class="t">${esc(a.descricao)}</div>
    <div class="meta">${comProcesso ? `${esc(a.processo)} · ${esc(a.empresa)} · ` : ''}${esc(a.unidade)} · ${esc(a.datahora)}</div></div></button>`;
}
function itemPrazo(p, comProcesso = true) {
  return `<button class="item toca" data-prazo="${esc(p.doc)}"><div class="corpo">
    <div class="t">${comProcesso ? esc(p.processo) + ' · ' + esc(p.empresa) : esc(p.tipo)}</div>
    <div class="meta">${p.limiteIso ? 'até ' + esc(p.limite) : 'data a verificar'}${comProcesso ? ' · ' + esc(p.tipo) : ''}</div>
    <div class="d cheio">${esc(p.exigencia)}</div></div>
    <div class="dir">${pilulaPrazo(p)}</div></button>`;
}

function abreProcesso(num) {
  const p = procPorNum(num);
  if (!p) { toast('Processo não encontrado nos dados.'); return; }
  const k = digitos(p.processo);
  const prazos = anm().prazos.filter((z) => digitos(z.processo) === k);
  const docs = anm().documentos.filter((d) => digitos(d.processo) === k);
  const ands = anm().andamentos.filter((a) => digitos(a.processo) === k);
  abreFolha(p.processo, `${p.empresa}${p.razao ? ' · ' + p.razao : ''}`, `
    <div class="botoes" style="margin-top:4px">
      <button class="botao principal" data-mapa="${esc(p.processo)}">${IC.mapa}Ver no mapa</button>
      ${p.linkSei ? `<button class="botao" data-link="${esc(p.linkSei)}">${IC.externo}Abrir no SEI</button>` : ''}
    </div>
    <div class="campos" style="margin-top:16px">
      ${campo('Último andamento', `${p.descAndamento || ''}${p.ultAndamento ? ' · ' + p.ultAndamento : ''}${p.unidade ? ' · ' + p.unidade : ''}`, true)}
      ${campo('Último documento', p.ultDocumento, true)}
      ${campo('Próximo prazo', p.proximoPrazo || 'nenhum em aberto')}
      ${campo('Documentos no SEI', p.nDocs)}
      ${campo('Processo SEI', p.sei, true)}
      ${p.leitura && p.leitura !== 'ok' ? campo('Leitura', p.leitura, true) : ''}
    </div>
    ${prazos.length ? `<h2>Prazos</h2><div class="cartao lista">${prazos.map((z) => itemPrazo(z, false)).join('')}</div>` : ''}
    ${docs.length ? `<h2>Documentos novos (60 dias)</h2><div class="cartao lista">${docs.map((d) => itemDoc(d, false)).join('')}</div>` : ''}
    ${ands.length ? `<h2>Andamentos (60 dias)</h2><div class="cartao lista">${ands.map((a) => itemAnd(a, false)).join('')}</div>` : ''}
    ${!docs.length && !ands.length ? '<p class="nota">Sem documentos ou andamentos novos nos últimos 60 dias.</p>' : ''}`);
}
function abreDocumento(numero) {
  const d = anm().documentos.find((x) => x.doc === numero);
  if (!d) return;
  const z = anm().prazos.find((x) => x.doc === numero);
  const res = d.resumo && !/^nao analisado/i.test(d.resumo) ? d.resumo : 'Documento técnico (recibo, termo etc.): não tem resumo.';
  abreFolha(d.tipo, `${d.processo} · ${d.empresa}`, `
    <div class="campos">${campo('Data do documento', d.dataDoc)}${campo('Encontrado em', d.encontrado)}${campo('Unidade', d.unidade)}${campo('Nº do documento', d.doc)}</div>
    <p class="texto-longo">${esc(res)}</p>
    ${z ? `<div class="exig"><div class="r">Exigência</div><div class="texto-longo" style="margin-top:4px">${esc(z.exigencia)}</div>
      <div class="botoes" style="margin-top:8px">${pilulaPrazo(z)}${z.limiteIso ? `<span class="pilula">até ${esc(z.limite)}</span>` : ''}</div></div>` : ''}
    <div class="botoes">
      ${d.arquivo ? `<button class="botao principal" data-link="${esc(d.arquivo)}">${IC.arquivo}Abrir arquivo</button>` : ''}
      <button class="botao" data-proc="${esc(d.processo)}">${IC.processo}Ver processo</button>
    </div>`);
}
function abrePrazo(numero) {
  const z = anm().prazos.find((x) => x.doc === numero);
  if (!z) return;
  abreFolha(z.limiteIso ? `Até ${z.limite}` : 'Prazo a verificar', `${z.processo} · ${z.empresa} · ${z.tipo}`, `
    <div class="botoes" style="margin-top:0">${pilulaPrazo(z)}</div>
    <div class="exig"><div class="r">Exigência</div><div class="texto-longo" style="margin-top:4px">${esc(z.exigencia)}</div></div>
    <div class="campos" style="margin-top:12px">
      ${campo('Prazo', z.prazo)}${campo('Documento de', z.dataDoc)}
      ${campo('Conta a partir de', z.contaDe, true)}${campo('Origem da data', z.origem, true)}
      ${campo('Trecho do documento', z.trecho, true)}${campo('Situação', z.situacao, true)}
    </div>
    <div class="botoes">
      ${z.arquivo ? `<button class="botao principal" data-link="${esc(z.arquivo)}">${IC.arquivo}Abrir arquivo</button>` : ''}
      <button class="botao" data-proc="${esc(z.processo)}">${IC.processo}Ver processo</button>
    </div>`);
}

// ------------------------------------------------------------ INÍCIO
function desenhaInicio() {
  const h = new Date().getHours();
  $('#saudacao').textContent = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  $('#hoje-txt').textContent = dataLonga(hojeIso()).replace(/^./, (c) => c.toUpperCase());
  $('#boas-vindas').innerHTML = P ? '' : `<div class="cartao" style="margin-bottom:14px">
      <div class="t" style="font-weight:600;font-size:16px">Bem-vindo ao monitor da Argiminas</div>
      <p class="sub" style="margin:6px 0 12px">Para os dados aparecerem, cole a chave de leitura uma vez neste aparelho.</p>
      <button class="botao principal largo" id="btn-boasvindas">Colar a chave de leitura</button></div>`;
  if (!P) $('#btn-boasvindas').onclick = abreAtualizacao;

  const abertos = prazosAbertos();
  const semana = abertos.filter((p) => p.n !== null && p.n <= 7);
  const novos = novidadesDoDia(hojeIso());
  const dh = douHoje();
  const atos = dh ? contaAtos(dh) : null;
  $('#kpis').innerHTML = `
    <button class="cartao kpi ${semana.length ? 'alerta' : ''}" data-vai="anm" data-aba="prazos"><div class="num">${P ? semana.length : '–'}</div><div class="rot">${semana.length === 1 ? 'prazo' : 'prazos'} em até 7 dias</div></button>
    <button class="cartao kpi" data-vai="anm" data-aba="hoje"><div class="num">${P ? novos.docs.length : '–'}</div><div class="rot">${novos.docs.length === 1 ? 'documento novo' : 'documentos novos'} na ANM hoje</div></button>
    <button class="cartao kpi ${dh && dh.alertas.length ? 'alerta' : ''}" data-vai="dou"><div class="num">${atos ?? '–'}</div><div class="rot">${dh ? 'atos no DOU de hoje' : 'DOU de hoje ainda não chegou'}</div></button>
    <button class="cartao kpi" data-vai="anm" data-aba="processos"><div class="num">${P ? anm().processos.length : '–'}</div><div class="rot">processos monitorados</div></button>`;

  // atenção: empresas no DOU de hoje e aviso do monitor-anm
  let at = '';
  if (dh && dh.alertas.length) {
    at += `<button class="cartao atencao" data-vai="dou" style="width:100%;text-align:left;margin-bottom:12px">
      <div class="rotulo">⚠ Atenção no DOU de hoje</div>
      ${dh.alertas.map((a) => `<div style="margin-top:4px"><b>${esc(a.titulo)}</b> — ${esc(a.texto)}</div>`).join('')}</button>`;
  }
  if (P && anm().aviso) at += `<div class="cartao atencao" style="margin-bottom:12px"><div class="rotulo">⚠ Monitor ANM</div>${esc(anm().aviso)}</div>`;
  $('#atencao-inicio').innerHTML = at;

  if (P) {
    const partes = [];
    partes.push(novos.docs.length ? plural(novos.docs.length, 'documento novo hoje', 'documentos novos hoje') : 'nada novo hoje');
    if (semana.length) partes.push(plural(semana.length, 'prazo nesta semana', 'prazos nesta semana'));
    $('#res-anm').textContent = partes.join(' · ');
    const ult = dou().dias[0];
    $('#res-dou').textContent = dh ? `DOU de hoje: ${plural(atos, 'ato', 'atos')}${dh.alertas.length ? ` · ${plural(dh.alertas.length, 'alerta', 'alertas')}` : ''}`
      : ult ? `Último: ${rotuloDia(ult.data).toLowerCase()} (${plural(contaAtos(ult), 'ato', 'atos')})` : 'Sem recortes nos últimos 60 dias';
    $('#res-mapa').textContent = `Áreas dos ${anm().processos.length} processos (SIGMINE)`;
  }
  $('#ponto-anm').style.display = novos.total ? 'block' : 'none';
  $('#ponto-dou').style.display = dh && dh.alertas.length ? 'block' : 'none';

  // próximo prazo
  const prox = abertos.find((p) => p.n !== null && p.n >= 0) || abertos.find((p) => p.n !== null);
  if (prox) {
    const total = prox.dataDoc && prox.limiteIso ? Math.max(1, diasAte(prox.limiteIso) - diasAte(isoBR(prox.dataDoc))) : 30;
    const pct = Math.min(100, Math.max(4, 100 - (prox.n / total) * 100));
    $('#proximo').innerHTML = `<h2>Próximo prazo <a class="mais" data-vai="anm" data-aba="prazos">ver todos</a></h2>
      <button class="cartao" data-prazo="${esc(prox.doc)}" style="width:100%;text-align:left">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><div class="t" style="font-weight:600;font-size:16px">${esc(prox.processo)} · ${esc(prox.empresa)}</div>${pilulaPrazo(prox)}</div>
        <div style="color:var(--cinza-med);font-size:13.5px;margin-top:6px">${esc(prox.exigencia)}</div>
        <div class="barra"><b style="width:${pct}%"></b></div>
        <div style="color:var(--cinza-med);font-size:12px;margin-top:6px">até ${esc(prox.limite)}</div></button>`;
  } else $('#proximo').innerHTML = P ? '<h2>Próximo prazo</h2><div class="cartao vazio">Nenhum prazo em aberto com data. 🎉</div>' : '';
}

// ------------------------------------------------------------ ANM
let abaAnm = 'hoje';
function trocaAba(a) {
  abaAnm = a;
  $$('#anm-abas button').forEach((b) => b.classList.toggle('on', b.dataset.aba === a));
  desenhaAnm();
}
$('#anm-abas').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) trocaAba(b.dataset.aba); });
$('#busca').addEventListener('input', () => desenhaAnm());
function confere(x) {
  const q = $('#busca').value.trim();
  if (!q) return true;
  const qd = digitos(q);
  if (qd.length >= 3 && digitos(x.processo).includes(qd)) return true;
  return semAcento(`${x.processo} ${x.empresa} ${x.razao || ''}`).includes(semAcento(q));
}
function ordemEmpresa(e) { const i = ORDEM_EMPRESAS.indexOf(e); return i < 0 ? 99 : i; }
function grupoPorData(lista, chave, render) {
  const g = {};
  lista.forEach((x) => { const k = isoBR(x[chave]); (g[k] = g[k] || []).push(x); });
  return Object.keys(g).sort().reverse().map((k) => `<h2>${esc(rotuloDia(k))}</h2><div class="cartao lista">${g[k].map(render).join('')}</div>`).join('');
}
function desenhaAnm() {
  const A = anm();
  $('#anm-sub').textContent = P ? `${A.processos.length} processos · lidos ${A.atualizado ? 'em ' + A.atualizado : ''}` : 'Sem dados ainda';
  const el = $('#anm-conteudo');
  if (!P) { el.innerHTML = '<div class="cartao vazio">Os dados ainda não chegaram neste aparelho.</div>'; return; }
  const busca = $('#busca').value.trim();
  if (abaAnm === 'hoje') {
    let dia = hojeIso();
    let nov = novidadesDoDia(dia);
    let html = '';
    if (!nov.total) {
      html += '<div class="cartao vazio">Nada novo nos processos hoje.</div>';
      dia = ultimoDiaComNovidade();
      nov = dia ? novidadesDoDia(dia) : nov;
      if (dia) html += `<h2>Últimas novidades · ${esc(rotuloDia(dia).toLowerCase())}</h2>`;
    } else html += '<h2>Novidades de hoje</h2>';
    const docs = nov.docs.filter(confere), ands = nov.ands.filter(confere);
    if (docs.length) html += `<div class="cartao lista">${docs.map((d) => itemDoc(d)).join('')}</div>`;
    if (ands.length) html += `<h2>Andamentos</h2><div class="cartao lista">${ands.map((a) => itemAnd(a)).join('')}</div>`;
    if (busca && !docs.length && !ands.length) html += '<div class="cartao vazio">Nada com essa busca.</div>';
    el.innerHTML = html;
  } else if (abaAnm === 'prazos') {
    const ab = prazosAbertos().filter(confere);
    const comData = ab.filter((p) => p.n !== null), semData = ab.filter((p) => p.n === null);
    const ent = A.prazos.filter((p) => p.entregue).filter(confere);
    el.innerHTML = (comData.length ? `<h2>Em aberto</h2><div class="cartao lista">${comData.map((p) => itemPrazo(p)).join('')}</div>` : '')
      + (semData.length ? `<h2>Data a verificar</h2><div class="cartao lista">${semData.map((p) => itemPrazo(p)).join('')}</div>` : '')
      + (!comData.length && !semData.length ? '<div class="cartao vazio">Nenhum prazo em aberto.</div>' : '')
      + (ent.length ? `<h2>Entregues</h2><div class="cartao lista">${ent.map((p) => itemPrazo(p)).join('')}</div>` : '');
  } else if (abaAnm === 'processos') {
    const lista = A.processos.filter(confere).sort((a, b) => ordemEmpresa(a.empresa) - ordemEmpresa(b.empresa)
      || a.empresa.localeCompare(b.empresa) || digitos(a.processo).localeCompare(digitos(b.processo)));
    const g = {};
    lista.forEach((p) => (g[p.empresa] = g[p.empresa] || []).push(p));
    const abertosPorProc = {};
    prazosAbertos().forEach((z) => { const k = digitos(z.processo); if (!abertosPorProc[k]) abertosPorProc[k] = z; });
    el.innerHTML = Object.keys(g).map((emp) => `<h2>${esc(emp)} <span style="font-weight:500">· ${g[emp].length}</span></h2><div class="cartao lista">${g[emp].map((p) => {
      const z = abertosPorProc[digitos(p.processo)];
      return `<button class="item toca" data-proc="${esc(p.processo)}"><div class="corpo"><div class="t">${esc(p.processo)}</div>
        <div class="meta">${esc(p.descAndamento)}${p.ultAndamento ? ' · ' + esc(p.ultAndamento.slice(0, 10)) : ''}</div></div>
        <div class="dir">${z ? pilulaPrazo(z) : ''}${p.leitura && p.leitura !== 'ok' ? '<span class="pilula a">não lido</span>' : ''}<span class="seta">›</span></div></button>`;
    }).join('')}</div>`).join('') || '<div class="cartao vazio">Nenhum processo com essa busca.</div>';
  } else {
    const docs = A.documentos.filter(confere);
    el.innerHTML = docs.length ? grupoPorData(docs, 'encontrado', (d) => itemDoc(d)) : '<div class="cartao vazio">Nenhum documento novo nos últimos 60 dias.</div>';
  }
}

// ------------------------------------------------------------ DOU
function desenhaDou() {
  const el = $('#dou-conteudo');
  const dias = dou().dias;
  if (!P) { el.innerHTML = '<div class="cartao vazio">Os dados ainda não chegaram neste aparelho.</div>'; return; }
  if (!dias.length) { el.innerHTML = '<div class="cartao vazio">Nenhum recorte nos últimos 60 dias.</div>'; return; }
  $('#dou-sub').textContent = `Seções 1 e 3 · ${plural(dias.length, 'edição', 'edições')} nos últimos 60 dias`;
  el.innerHTML = dias.map((d, i) => {
    const n = contaAtos(d);
    const ato = (it) => `<div class="ato"><div class="t">${esc(it.titulo)}</div>${it.texto ? `<div class="d">${esc(it.texto)}</div>` : ''}
      ${it.link ? `<a class="link-dou" data-link="${esc(it.link)}" href="#">Ver no DOU ↗</a>` : ''}</div>`;
    const blocos = d.blocos.map((b) => {
      const emp = b.empresas.filter((e) => e.texto);
      if (!b.itens.length && !emp.length) return '';
      return `<div class="bloco-t">${esc(b.titulo)}</div>
        ${emp.map((e) => `<div class="ato empresa"><div class="t">${esc(e.nome)}</div><div class="d">${esc(e.texto)}</div>${e.link ? `<a class="link-dou" data-link="${esc(e.link)}" href="#">Ver no DOU ↗</a>` : ''}</div>`).join('')}
        ${b.itens.map(ato).join('')}`;
    }).join('');
    return `<details class="cartao dia" ${i === 0 ? 'open' : ''}>
      <summary><div><div class="t">${esc(rotuloDia(d.data))}${d.extra ? ' · edição extra' : ''}</div><div class="meta">${dataLonga(d.data)} · ${plural(n, 'ato', 'atos')}</div></div>
        ${d.alertas.length ? `<span class="pilula v" style="margin-left:auto">${plural(d.alertas.length, 'alerta', 'alertas')}</span>` : '<span style="margin-left:auto"></span>'}<span class="seta" style="margin-left:6px">›</span></summary>
      <div class="conteudo">
        ${d.alertas.length ? `<div class="cartao atencao" style="padding:12px 14px;box-shadow:none"><div class="rotulo">⚠ Atenção</div>${d.alertas.map((a) => `<div style="margin-top:6px"><b>${esc(a.titulo)}</b> — ${esc(a.texto)}${a.link ? ` <a class="link-dou" data-link="${esc(a.link)}" href="#">Ver no DOU ↗</a>` : ''}</div>`).join('')}</div>` : ''}
        ${blocos || '<p class="nota">Nada do Ministério de Minas e Energia nem das empresas neste dia.</p>'}
        ${d.outros ? `<p class="nota">${esc(d.outros)}</p>` : ''}
        ${d.arquivos.length ? `<div class="botoes">${d.arquivos.map((a) => `<button class="botao" data-link="${esc(a.url)}">${IC.arquivo}${esc(rotuloPdf(a.nome))} · ${String(a.mb).replace('.', ',')} MB</button>`).join('')}</div>` : ''}
      </div></details>`;
  }).join('') + '<p class="rodape">Os PDFs abrem no Google Drive (precisa de internet e da conta Google com acesso).</p>';
}
function rotuloPdf(nome) { const m = /secao0?(\d)(?:_extra_?([A-Z]))?/i.exec(nome || ''); return m ? `PDF Seção ${m[1]}${m[2] ? ' extra ' + m[2] : ''}` : 'PDF'; }

// ------------------------------------------------------------ MAPA (online, áreas do SIGMINE)
let mapa = null, camadaAreas = null, camadaPontos = null, baseAtual = null;
const camadasBase = {};
const areasPorProc = {};
function avisoMapa(txt, ms) {
  const a = $('#mapa-aviso');
  a.textContent = txt || ''; a.style.display = txt ? 'block' : 'none';
  clearTimeout(avisoMapa.t);
  if (txt && ms) avisoMapa.t = setTimeout(() => (a.style.display = 'none'), ms);
}
function montaMapa() {
  if (mapa || !window.L) return;
  mapa = L.map('mapa', { zoomControl: false, attributionControl: true, preferCanvas: false }).setView([-28.4, -49.3], 9);
  camadasBase.ruas = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' });
  camadasBase.satelite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Esri, Maxar' });
  trocaBase(lerPref('ma-base', 'ruas'));
  camadaAreas = L.featureGroup().addTo(mapa);
  camadaPontos = L.featureGroup();
  mapa.on('zoomend', mostraPontos);
  desenhaAreas();
}
function trocaBase(b) {
  if (!camadasBase[b]) b = 'ruas';
  if (baseAtual) mapa.removeLayer(camadasBase[baseAtual]);
  camadasBase[b].addTo(mapa).bringToBack();
  baseAtual = b; gravarPref('ma-base', b);
  $$('#camadas button').forEach((x) => x.classList.toggle('on', x.dataset.base === b));
}
$('#camadas').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) trocaBase(b.dataset.base); });
$('#btn-tudo').addEventListener('click', () => { if (camadaAreas && camadaAreas.getLayers().length) mapa.fitBounds(camadaAreas.getBounds(), { padding: [30, 30] }); });
let marcaLocal = null;
$('#btn-local').addEventListener('click', () => {
  if (!navigator.geolocation) { toast('Este aparelho não informou a localização.'); return; }
  navigator.geolocation.getCurrentPosition((pos) => {
    const ll = [pos.coords.latitude, pos.coords.longitude];
    if (marcaLocal) marcaLocal.setLatLng(ll);
    else marcaLocal = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#1E88E5', fillOpacity: 1 }).addTo(mapa);
    mapa.setView(ll, Math.max(mapa.getZoom(), 14));
  }, () => toast('Não deu para pegar a localização (permita no Safari).'), { enableHighAccuracy: true, timeout: 12000 });
});

function areasGuardadas() { try { return JSON.parse(lerPref('ma-areas', '{}')); } catch { return {}; } }
async function buscaAreas(forcar = false) {
  const guard = areasGuardadas();
  const nums = anm().processos.map((p) => p.processo).filter(Boolean);
  const chaveLista = nums.map(digitos).sort().join(',');
  const fresco = guard.quando && (Date.now() - guard.quando < 7 * 864e5) && guard.lista === chaveLista;
  if (!forcar && fresco) return guard.geo;
  if (!navigator.onLine || !nums.length) return guard.geo || null;
  const lista = nums.map((n) => `'${n.replace(/\./g, '')}'`).join(',');
  const corpo = new URLSearchParams({ where: `PROCESSO IN (${lista})`, outFields: 'PROCESSO,FASE,NOME,SUBS,USO,AREA_HA,UF,ULT_EVENTO',
    returnGeometry: 'true', outSR: '4326', geometryPrecision: '6', f: 'geojson' });
  try {
    avisoMapa('Buscando as áreas no SIGMINE (ANM)…');
    const r = await fetch(SIGMINE, { method: 'POST', body: corpo });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const geo = await r.json();
    if (!geo.features) throw new Error('resposta sem áreas');
    gravarPref('ma-areas', JSON.stringify({ quando: Date.now(), lista: chaveLista, geo }));
    avisoMapa('');
    return geo;
  } catch (e) {
    console.error(e);
    avisoMapa(guard.geo ? 'SIGMINE não respondeu: mostrando as áreas guardadas.' : 'Não deu para buscar as áreas no SIGMINE agora. Tente com internet.', 5000);
    return guard.geo || null;
  }
}
function popupArea(props) {
  const p = procPorNum(props.PROCESSO) || {};
  const num = p.processo || props.PROCESSO;
  const ha = props.AREA_HA ? Number(props.AREA_HA).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' ha' : '';
  return `<div class="t">${esc(num)}</div><div class="meta">${esc(p.empresa || props.NOME || '')}</div>
    <div style="margin-top:6px">${esc(props.FASE || '')}${props.SUBS ? ' · ' + esc(props.SUBS) : ''}${ha ? ' · ' + ha : ''}</div>
    ${props.ULT_EVENTO ? `<div class="meta" style="margin-top:4px">Último evento: ${esc(props.ULT_EVENTO)}</div>` : ''}
    ${p.processo ? `<button class="botao principal largo" data-proc="${esc(p.processo)}">Ver processo</button>` : ''}`;
}
async function desenhaAreas(forcar) {
  const geo = await buscaAreas(forcar);
  if (!geo || !mapa) return;
  camadaAreas.clearLayers();
  camadaPontos.clearLayers();
  Object.keys(areasPorProc).forEach((k) => delete areasPorProc[k]);
  const porUF = {};
  const opcPopup = { maxWidth: 300, autoPanPaddingTopLeft: L.point(12, 70), autoPanPaddingBottomRight: L.point(70, 110) };
  L.geoJSON(geo, {
    style: () => ({ color: '#E30613', weight: 2.2, fillColor: '#E30613', fillOpacity: 0.12 }),
    onEachFeature: (f, camada) => {
      const k = digitos(f.properties.PROCESSO);
      (areasPorProc[k] = areasPorProc[k] || []).push(camada);
      camada.bindPopup(() => popupArea(f.properties), opcPopup);
      camada.addTo(camadaAreas);
      (porUF[f.properties.UF || '?'] = porUF[f.properties.UF || '?'] || []).push(camada);
      // de longe as áreas ficam minúsculas: um ponto vermelho mostra onde estão
      L.circleMarker(camada.getBounds().getCenter(), { radius: 6, color: '#fff', weight: 2, fillColor: '#E30613', fillOpacity: 1 })
        .bindPopup(() => popupArea(f.properties), opcPopup).addTo(camadaPontos);
    },
  });
  if (focoPendente) focaProcesso(focoPendente);
  else if (!desenhaAreas.ja && camadaAreas.getLayers().length) {
    // abre no estado com mais áreas (o botão de "ver tudo" mostra todas)
    const uf = Object.keys(porUF).sort((a, b) => porUF[b].length - porUF[a].length)[0];
    mapa.fitBounds(L.featureGroup(porUF[uf]).getBounds(), { padding: [30, 30] });
  }
  desenhaAreas.ja = true;
  mostraPontos();
}
function mostraPontos() {
  if (!mapa) return;
  const longe = mapa.getZoom() < 12;
  if (longe && !mapa.hasLayer(camadaPontos)) camadaPontos.addTo(mapa);
  if (!longe && mapa.hasLayer(camadaPontos)) mapa.removeLayer(camadaPontos);
}
let focoPendente = null;
function focaProcesso(num) {
  const cam = areasPorProc[digitos(num)];
  if (!cam) {
    focoPendente = num;
    if (desenhaAreas.ja) { focoPendente = null; avisoMapa(`A área do ${num} não foi encontrada no SIGMINE.`, 4500); }
    return;
  }
  focoPendente = null;
  const g = L.featureGroup(cam);
  mapa.fitBounds(g.getBounds(), { padding: [40, 40], maxZoom: 15 });
  cam.forEach((c) => c.setStyle({ weight: 4, fillOpacity: 0.25 }));
  setTimeout(() => cam[0].openPopup(), 350);
  setTimeout(() => cam.forEach((c) => c.setStyle({ weight: 2.2, fillOpacity: 0.12 })), 4000);
}
function abreMapa(processo) {
  montaMapa();
  setTimeout(() => mapa && mapa.invalidateSize(), 400);
  setTimeout(() => {
    if (!mapa) return;
    mapa.invalidateSize();
    if (!navigator.onLine) avisoMapa('Sem internet: o fundo do mapa não carrega (as áreas guardadas aparecem).', 5000);
    if (processo) { history.replaceState(null, '', '#mapa'); focaProcesso(processo); }
  }, 60);
}

// ------------------------------------------------------------ atualização automática
// O Apps Script envia o pacote para o repositório PRIVADO. Cada celular, com a chave de leitura
// colada uma vez, confere se há versão nova e baixa sozinho. A chave só LÊ esse repositório.
const atu = { baixando: false, ultima: 0, status: '' };
const chaveDados = () => lerPref('ma-chave', '');
async function pedeDados(nome) {
  // sem "cache: no-store" (o Safari do iPhone manda um cabeçalho que o GitHub recusa); o t= evita cópia velha
  const r = await fetch(DADOS_API + nome + '?t=' + Date.now(), {
    headers: { Accept: 'application/vnd.github.raw', Authorization: 'Bearer ' + chaveDados() },
  });
  if (r.status === 401 || r.status === 403 || r.status === 404) throw new Error('chave');
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r;
}
function mostraSync() {
  const s = $('#sync');
  s.classList.remove('ok', 'alerta', 'girando');
  if (atu.baixando) { s.classList.add('girando'); $('span', s).textContent = 'Atualizando…'; return; }
  if (!P) { s.classList.add('alerta'); $('span', s).textContent = TESTE ? 'Teste' : 'Sem dados'; return; }
  const horas = (Date.now() - new Date(P.gerado)) / 36e5;
  if (horas < 26 && navigator.onLine) s.classList.add('ok');
  $('span', s).textContent = 'Atualizado ' + quandoGerado(P.gerado);
  if ($('#atu-status')) $('#atu-status').textContent = atu.status || statusPadrao();
}
function statusPadrao() {
  if (TESTE) return 'Modo de teste (dados de exemplo do computador).';
  if (!chaveDados()) return 'Desligada: falta colar a chave de leitura.';
  return P ? `Ligada. Dados de ${quandoGerado(P.gerado)}.` : 'Ligada, aguardando o primeiro download.';
}
async function verificaAtualizacao(manual = false) {
  if (TESTE || atu.baixando) return;
  if (!chaveDados()) { if (manual) toast('Cole a chave de leitura primeiro.'); return; }
  if (!navigator.onLine) { if (manual) toast('Sem internet agora.'); return; }
  atu.baixando = true; atu.ultima = Date.now(); mostraSync();
  try {
    const v = await (await pedeDados('versao.json')).json();
    if (P && v.versao === lerPref('ma-versao') && !manual) { atu.status = ''; return; }
    if (P && v.versao === lerPref('ma-versao')) { atu.status = `Dados em dia (de ${quandoGerado(v.versao)}).`; if (manual) toast(atu.status); return; }
    const txt = await (await pedeDados('pacote.json')).text();
    const novo = JSON.parse(txt);
    if (!novo.anm || !novo.dou) throw new Error('pacote incompleto');
    if (!gravarPref('ma-pacote', txt)) throw new Error('sem espaço no aparelho');
    gravarPref('ma-versao', v.versao);
    P = novo;
    atu.status = `Dados atualizados (de ${quandoGerado(P.gerado)}).`;
    if (manual) toast(atu.status);
    desenhaTudo();
    if (mapa) desenhaAreas();
  } catch (e) {
    console.error(e);
    atu.status = e.message === 'chave' ? 'A chave não funcionou (errada, vencida ou sem acesso). Cole a chave de novo.'
      : `Não deu para atualizar agora (${e.message}). O app continua com os últimos dados.`;
    if (manual || e.message === 'chave') toast(atu.status, 4500);
  } finally {
    atu.baixando = false; mostraSync();
  }
}
function abreAtualizacao() {
  abreFolha('Atualização dos dados', 'ANM e DOU chegam sozinhos pela internet', `
    <p class="status" id="atu-status">${esc(atu.status || statusPadrao())}</p>
    <div class="botoes"><button class="botao principal" id="atu-agora">Atualizar agora</button></div>
    <h2>Chave de leitura</h2>
    <p class="sub" style="margin:0">Cole a chave uma vez em cada aparelho. Ela só consegue <b>ler</b> os dados, nada mais.</p>
    <input class="chave" id="atu-chave" type="password" placeholder="Cole aqui a chave de leitura" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(chaveDados())}">
    <div class="botoes"><button class="botao" id="atu-salvar">Salvar chave</button></div>
    <h2>Sobre</h2>
    <div class="campos">${campo('Dados gerados', P ? quandoGerado(P.gerado) : '—')}${campo('ANM lida em', P ? anm().atualizado : '—')}
      ${campo('Versão do app', VERSAO_APP)}${campo('Guarda', 'últimos 60 dias')}</div>
    <p class="rodape">No iPhone o app é só para ver: nada aqui muda os sistemas da ANM ou do DOU.</p>`);
  $('#atu-agora').onclick = () => verificaAtualizacao(true);
  $('#atu-salvar').onclick = () => {
    const k = $('#atu-chave').value.trim();
    if (!k) { toast('Cole a chave no campo.'); return; }
    gravarPref('ma-chave', k); gravarPref('ma-versao', '');
    toast('Chave salva. Baixando os dados…');
    verificaAtualizacao(true);
  };
}
$('#sync').addEventListener('click', abreAtualizacao);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    desenhaTudo();
    if (Date.now() - atu.ultima > 10 * 60e3) verificaAtualizacao();
  }
});
addEventListener('online', () => { mostraSync(); verificaAtualizacao(); });
addEventListener('offline', mostraSync);

// ------------------------------------------------------------ faixa embaixo (iPhone)
// No app instalado, o iPhone às vezes entrega uma janela mais baixa que a tela (falta a altura da
// barra de cima). O app mede a tela e a janela e estica o fundo e o mapa até embaixo.
function medeCSS(prop) {
  const d = document.createElement('div');
  d.style.cssText = `position:fixed;left:0;top:0;width:1px;height:${prop};pointer-events:none;visibility:hidden`;
  document.body.appendChild(d);
  const v = d.getBoundingClientRect().height;
  d.remove();
  return v;
}
function ajustaTela() {
  const app = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const deitado = innerWidth > innerHeight;
  const largTela = deitado ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
  const altTela = deitado ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
  const altJanela = Math.round(Math.min(innerHeight, document.documentElement.clientHeight || innerHeight, medeCSS('100%') || innerHeight));
  const sobra = altTela - altJanela;
  const falta = app && Math.abs(innerWidth - largTela) <= 2 && sobra > 8 && sobra <= 160 ? sobra : 0;
  document.documentElement.style.setProperty('--falta', falta + 'px');
  document.documentElement.style.setProperty('--topo', Math.round($('#topo').getBoundingClientRect().height) + 'px');
  if (mapa) mapa.invalidateSize();
}
addEventListener('resize', () => setTimeout(ajustaTela, 50));
addEventListener('orientationchange', () => setTimeout(ajustaTela, 300));

// ------------------------------------------------------------ início
function desenhaTudo() { desenhaInicio(); desenhaAnm(); desenhaDou(); mostraSync(); }
carregaPacoteLocal();
ajustaTela();
desenhaTudo();
{
  const h = location.hash.slice(1);
  if (['anm', 'dou', 'mapa'].includes(h)) vai(h);
}
verificaAtualizacao();
setInterval(() => { if (document.visibilityState === 'visible') { desenhaInicio(); mostraSync(); } }, 60e3);
if ('serviceWorker' in navigator && !TESTE) navigator.serviceWorker.register('sw.js').catch(() => {});
