/* monitor-argiminas — app "mãe" da Argiminas (ANM + DOU + Mapa). No iPhone é SÓ PARA VER.
   Os dados chegam do repositório PRIVADO argiminas/monitor-argiminas-dados (pacote.json),
   montado pelo Apps Script "monitor-argiminas", que só LÊ o que o monitor-anm e o monitor-dou já geraram. */
'use strict';

const VERSAO_APP = 'ma-v13';
const DADOS_API = 'https://api.github.com/repos/argiminas/monitor-argiminas-dados/contents/';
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
  soGrupo();
}
// ANM: só as empresas do grupo (o Apps Script já filtra; aqui garante também para pacotes antigos)
function soGrupo() {
  if (!P || !P.anm) return;
  const ok = (x) => ORDEM_EMPRESAS.includes(String(x.empresa || '').trim());
  ['processos', 'prazos', 'documentos', 'andamentos'].forEach((k) => { P.anm[k] = (P.anm[k] || []).filter(ok); });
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
  const pa = e.target.closest('[data-pdfanm]');
  if (pa) {
    e.preventDefault();
    if (!pa.dataset.pdfanm) { toast('Este documento ainda não chegou no app. Ele chega na próxima atualização (de hora em hora).', 4000); return; }
    abreLeitor([{ nome: pa.dataset.titulo, caminho: pa.dataset.pdfanm }], null, null, pa.dataset.titulo);
    return;
  }
  const pd = e.target.closest('[data-pdf]');
  if (pd) { e.preventDefault(); abrePdfDou(pd.dataset.dia, pd.dataset.pdf, pd.dataset.arq, pd.dataset.dica); return; }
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
  limitaFolha();
}
// a folha nunca sobe até a barra do relógio do iPhone (o sistema embaça o que fica embaixo dela)
// altura da faixa do topo que o iPhone embaça (a mesma da .tampa-ios, que muda conforme o modelo)
const alturaFaixaIos = () => medeCSS('var(--barra-ios)');
function limitaFolha() {
  const f = $('#folha');
  f.style.maxHeight = '';
  const fundo = f.offsetTop + f.offsetHeight; // fim real da folha na tela (sem contar a animação)
  const topo = alturaFaixaIos() + 10; // abaixo da faixa do relógio (ver .tampa-ios)
  f.style.maxHeight = Math.round(Math.min(fundo * 0.92, fundo - topo)) + 'px';
}
addEventListener('resize', () => { if ($('#folha').classList.contains('aberta')) limitaFolha(); });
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
// documento da ANM: abre aqui no app (cópia em PDF no repositório privado), nunca no Google Drive
function botaoArquivoAnm(x) {
  return `<button class="botao principal" data-pdfanm="${esc(x.caminho || '')}" data-titulo="${esc((x.tipo || 'Documento') + ' · ' + (x.processo || ''))}">${IC.arquivo}Abrir documento</button>`;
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
      ${d.arquivo ? botaoArquivoAnm(d) : ''}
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
      ${z.arquivo ? botaoArquivoAnm(z) : ''}
      <button class="botao" data-proc="${esc(z.processo)}">${IC.processo}Ver processo</button>
    </div>`);
}

// ------------------------------------------------------------ INÍCIO
const IC_DOU = '<svg viewBox="0 0 24 24"><path d="M4 5h12v14H6a2 2 0 0 1-2-2z"/><path d="M16 8h4v9a2 2 0 0 1-4 0M7 9h6M7 13h6"/></svg>';
const IC_ANM = '<svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>';

// relógios: Brasília e o horário do lugar onde o aparelho está
const TZ_BR = 'America/Sao_Paulo';
function horaEm(tz, d = new Date()) {
  const o = { hour: '2-digit', minute: '2-digit' };
  if (tz) o.timeZone = tz;
  return d.toLocaleTimeString('pt-BR', o);
}
function diaEm(tz, d = new Date()) {
  const o = { weekday: 'short', day: '2-digit', month: '2-digit' };
  if (tz) o.timeZone = tz;
  return d.toLocaleDateString('pt-BR', o).replace('.', '');
}
function nomeFuso() {
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* sem fuso */ }
  return tz;
}
function desenhaRelogios() {
  const agora = new Date();
  $('#relogios').innerHTML = `<i></i>Brasília ${horaEm(TZ_BR, agora)} · ${diaEm(TZ_BR, agora)}`;
}

function desenhaInicio() {
  const h = new Date().getHours();
  $('#saudacao').textContent = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  desenhaRelogios();
  $('#boas-vindas').innerHTML = P ? '' : `<div class="cartao" style="margin-top:14px">
      <div class="t" style="font-weight:600;font-size:16px">Bem-vindo ao monitor da Argiminas</div>
      <p class="sub" style="margin:6px 0 12px">Para os dados aparecerem, cole a chave de leitura uma vez neste aparelho.</p>
      <button class="botao principal largo" id="btn-boasvindas">Colar a chave de leitura</button></div>`;
  if (!P) $('#btn-boasvindas').onclick = abreAtualizacao;

  // ---- DOU: só a edição de hoje (o histórico fica na aba DOU)
  const ult = dou().dias.find((d) => d.data === hojeIso());
  let hd = `<div class="cartao atu"><button class="atu-cab" data-vai="dou"><div class="icone">${IC_DOU}</div>
    <div><div class="t">DOU</div><div class="meta">${ult ? 'Hoje' + (ult.extra ? ' · edição extra' : '') + ' · ' + plural(contaAtos(ult), 'ato', 'atos') : 'nada hoje'}</div></div>
    <span class="mais">ver tudo ›</span></button>`;
  if (!P) hd += '<div class="vazio">Os dados ainda não chegaram.</div>';
  else if (!ult) hd += '<div class="vazio">Nenhum recorte do DOU hoje.</div>';
  else {
    const iDia = dou().dias.indexOf(ult);
    const linhas = [];
    ult.alertas.forEach((a) => linhas.push(itemDouInicio(iDia, `<span class="marca-emp">${esc(a.titulo)}</span>`, a.texto, a.link, true)));
    (ult.blocos || []).forEach((b) => b.empresas.filter((e) => e.texto && !ult.alertas.some((a) => a.titulo === e.nome))
      .forEach((e) => linhas.push(itemDouInicio(iDia, `<span class="marca-emp">${esc(e.nome)}</span>`, e.texto, e.link, true))));
    (ult.blocos || []).forEach((b) => b.itens.forEach((it) => linhas.push(itemDouInicio(iDia, esc(it.titulo), it.texto, it.link, false))));
    hd += linhas.length ? `<div class="lista" style="padding:0">${linhas.slice(0, 4).join('')}</div>`
      + (linhas.length > 4 ? `<button class="botao largo" data-vai="dou" style="margin-top:6px">Mais ${linhas.length - 4} no DOU</button>` : '')
      : '<div class="vazio">Nada do Ministério de Minas e Energia nem das empresas.</div>';
  }
  $('#atu-dou').innerHTML = hd + '</div>';

  // ---- ANM: só as novidades de hoje e os prazos que vencem hoje (o histórico fica na aba ANM)
  const semana = prazosAbertos().filter((p) => p.n === 0);
  const nov = novidadesDoDia(hojeIso());
  let ha = `<div class="cartao atu"><button class="atu-cab" data-vai="anm" data-aba="hoje"><div class="icone">${IC_ANM}</div>
    <div><div class="t">ANM</div><div class="meta">${P ? (nov.total ? 'Hoje · ' + plural(nov.total, 'novidade', 'novidades') : 'nada novo hoje') + (anm().atualizado ? ' · lida ' + esc(anm().atualizado.slice(0, 5)) : '') : 'sem dados'}</div></div>
    <span class="mais">ver tudo ›</span></button>`;
  if (P) {
    const itens = [...semana.map((z) => itemPrazo(z)), ...nov.docs.map((d) => itemDoc(d)), ...nov.ands.map((a) => itemAnd(a))];
    ha += itens.length ? `<div class="lista" style="padding:0">${itens.slice(0, 5).join('')}</div>`
      + (itens.length > 5 ? `<button class="botao largo" data-vai="anm" data-aba="hoje" style="margin-top:6px">Mais ${itens.length - 5} na ANM</button>` : '')
      : '<div class="vazio">Nada novo hoje nos processos das empresas.</div>';
    if (anm().aviso) ha += `<div class="aviso-anm">⚠ ${esc(anm().aviso)}</div>`;
  } else ha += '<div class="vazio">Os dados ainda não chegaram.</div>';
  $('#atu-anm').innerHTML = ha + '</div>';

  $('#ponto-anm').style.display = novidadesDoDia(hojeIso()).total ? 'block' : 'none';
  const dh = douHoje();
  $('#ponto-dou').style.display = dh && dh.alertas.length ? 'block' : 'none';
}
function itemDouInicio(iDia, tituloHtml, texto, link, destaque) {
  const pg = paginaDoLink(link);
  return `<button class="item toca" data-dia="${iDia}" data-pdf="${esc(link || '')}" data-dica="${esc(dicaDe(texto))}"><div class="corpo">
    <div class="t">${tituloHtml}</div>${texto ? `<div class="d${destaque ? ' cheio' : ''}">${esc(texto)}</div>` : ''}</div>
    <div class="dir"><span class="pilula ${destaque ? 'v' : ''}">PDF${pg ? ' p. ' + pg : ''}</span></div></button>`;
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
// número da página original do DOU que está no link do item (…&jornal=515&pagina=120)
function paginaDoLink(link) { const m = /[?&]pagina=(\d+)/.exec(link || ''); return m ? Number(m[1]) : null; }
function jornalDoLink(link) { const m = /[?&]jornal=(\d+)/.exec(link || ''); return m ? Number(m[1]) : null; }
// palavras que ajudam a achar o item dentro do PDF, se a página não bater: nº de processo ou de ato
function dicaDe(texto) {
  const t = String(texto || '');
  const m = /\d{3}\.\d{3}\/\d{4}/.exec(t) || /\d{5}\.\d{6}\/\d{4}-\d{2}/.exec(t) || /n[ºo°]\s*[\d.]+\/\d{4}/i.exec(t);
  return m ? m[0] : '';
}
function desenhaDou() {
  const el = $('#dou-conteudo');
  const dias = dou().dias;
  if (!P) { el.innerHTML = '<div class="cartao vazio">Os dados ainda não chegaram neste aparelho.</div>'; return; }
  if (!dias.length) { el.innerHTML = '<div class="cartao vazio">Nenhum recorte nos últimos 60 dias.</div>'; return; }
  $('#dou-sub').textContent = `Seções 1 e 3 · ${plural(dias.length, 'edição', 'edições')} nos últimos 60 dias`;
  el.innerHTML = dias.map((d, i) => {
    const n = contaAtos(d);
    const botaoPdf = (link, texto) => link ? `<a class="link-dou" href="#" data-dia="${i}" data-pdf="${esc(link)}" data-dica="${esc(dicaDe(texto))}">Abrir no PDF${paginaDoLink(link) ? ' (p. ' + paginaDoLink(link) + ')' : ''} ›</a>` : '';
    const ato = (it) => `<div class="ato"><div class="t">${esc(it.titulo)}</div>${it.texto ? `<div class="d">${esc(it.texto)}</div>` : ''}${botaoPdf(it.link, it.texto)}</div>`;
    const blocos = d.blocos.map((b) => {
      const emp = b.empresas.filter((e) => e.texto);
      if (!b.itens.length && !emp.length) return '';
      return `<div class="bloco-t">${esc(b.titulo)}</div>
        ${emp.map((e) => `<div class="ato empresa"><div class="t">${esc(e.nome)}</div><div class="d">${esc(e.texto)}</div>${botaoPdf(e.link, e.texto)}</div>`).join('')}
        ${b.itens.map(ato).join('')}`;
    }).join('');
    return `<details class="cartao dia" ${i === 0 ? 'open' : ''}>
      <summary><div><div class="t">${esc(rotuloDia(d.data))}${d.extra ? ' · edição extra' : ''}</div><div class="meta">${dataLonga(d.data)} · ${plural(n, 'ato', 'atos')}</div></div>
        ${d.alertas.length ? `<span class="pilula v" style="margin-left:auto">${plural(d.alertas.length, 'empresa', 'empresas')}</span>` : '<span style="margin-left:auto"></span>'}<span class="seta" style="margin-left:6px">›</span></summary>
      <div class="conteudo">
        ${d.arquivos.length ? `<div class="pdfs">${d.arquivos.map((a, k) => `<button class="botao" data-dia="${i}" data-pdf="" data-arq="${k}">${IC.arquivo}<span><b>${esc(rotuloPdf(a.nome).replace(/^PDF /, ''))}</b><small>PDF · ${String(a.mb).replace('.', ',')} MB</small></span></button>`).join('')}</div>` : ''}
        ${d.alertas.length ? `<div class="cartao atencao" style="padding:12px 14px;box-shadow:none"><div class="rotulo">Empresas do grupo</div>${d.alertas.map((a) => `<div style="margin-top:6px"><b>${esc(a.titulo)}</b> — ${esc(a.texto)} ${botaoPdf(a.link, a.texto)}</div>`).join('')}</div>` : ''}
        ${blocos || '<p class="nota">Nada do Ministério de Minas e Energia nem das empresas neste dia.</p>'}
        ${d.outros ? `<p class="nota">${esc(d.outros)}</p>` : ''}
      </div></details>`;
  }).join('') + '<p class="rodape">Os PDFs abrem aqui no app e ficam guardados para ver sem internet.</p>';
}
function rotuloPdf(nome) { const m = /secao0?(\d)(?:_extra_?([A-Z]))?/i.exec(nome || ''); return m ? `PDF Seção ${m[1]}${m[2] ? ' extra ' + m[2] : ''}` : 'PDF'; }

// ------------------------------------------------------------ leitor de PDF (dentro do app)
// Os PDFs vêm do repositório privado (ramo "pdf"), com a mesma chave de leitura, e ficam guardados
// no aparelho. Nada de Google Drive nem de site do governo (bloqueado fora do Brasil).
const CACHE_PDF = 'ma-pdf';
let pdfjs = null;
async function carregaPdfjs() {
  if (!pdfjs) {
    pdfjs = await import('./vendor/pdfjs/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', location.href).href;
  }
  return pdfjs;
}
const chaveCachePdf = (caminho) => new Request(new URL('__pdf/' + caminho, location.href).href);
async function bytesPdf(caminho) {
  const c = 'caches' in window ? await caches.open(CACHE_PDF) : null;
  const guardado = c && await c.match(chaveCachePdf(caminho));
  if (guardado) return new Uint8Array(await guardado.arrayBuffer());
  if (TESTE) { const r = await fetch('../teste/pdf/' + caminho.split('/').pop()); if (!r.ok) throw new Error('sem PDF de teste'); return new Uint8Array(await r.arrayBuffer()); }
  if (!navigator.onLine) throw new Error('offline');
  const r = await fetch(DADOS_API + caminho.split('/').map(encodeURIComponent).join('/') + '?ref=pdf', {
    headers: { Accept: 'application/vnd.github.raw', Authorization: 'Bearer ' + chaveDados() },
  });
  if (!r.ok) throw new Error(r.status === 404 ? 'ainda não chegou' : 'HTTP ' + r.status);
  const buf = await r.arrayBuffer();
  if (c) await c.put(chaveCachePdf(caminho), new Response(buf, { headers: { 'content-type': 'application/pdf' } }));
  return new Uint8Array(buf);
}
// guarda no aparelho os PDFs das últimas edições (para ver sem internet) e apaga os que saíram do pacote
async function guardaPdfs() {
  if (TESTE || !('caches' in window) || !chaveDados() || !navigator.onLine) return;
  try {
    const c = await caches.open(CACHE_PDF);
    const todos = new Set([...dou().dias.flatMap((d) => d.arquivos.map((a) => a.caminho)), ...anm().documentos.map((d) => d.caminho)].filter(Boolean));
    for (const k of await c.keys()) { const cam = decodeURIComponent(k.url.split('/__pdf/')[1] || ''); if (!todos.has(cam)) await c.delete(k); }
    for (const d of dou().dias.slice(0, 5)) for (const a of d.arquivos) if (a.caminho) await bytesPdf(a.caminho).catch(() => {});
    for (const d of anm().documentos.slice(0, 30)) if (d.caminho) await bytesPdf(d.caminho).catch(() => {});
  } catch (e) { console.error(e); }
}

const leitor = { doc: null, zoom: 1, alvo: 1, obs: null, token: 0 };
function avisoLeitor(txt) { const a = $('#leitor-aviso'); a.textContent = txt || ''; a.style.display = txt ? 'block' : 'none'; }
function fechaLeitor() {
  $('#leitor').hidden = true;
  leitor.token++;
  if (leitor.obs) leitor.obs.disconnect();
  if (leitor.doc) leitor.doc.destroy();
  leitor.doc = null;
  $('#leitor-paginas').innerHTML = '';
}
$('#leitor-fechar').addEventListener('click', fechaLeitor);
$('#leitor-mais').addEventListener('click', () => mudaZoom(1.25));
$('#leitor-menos').addEventListener('click', () => mudaZoom(1 / 1.25));

// escolhe o PDF do dia (Seção 1 ou 3, pelo "jornal" do link) e a página certa dentro do recorte
async function abrePdfDou(iDia, link, iArq, dica) {
  const d = dou().dias[Number(iDia)];
  if (!d) return;
  const arqs = d.arquivos.filter((a) => a.caminho);
  if (!arqs.length) { toast(d.arquivos.length ? 'Os PDFs deste dia ainda não chegaram no app. Tente mais tarde.' : 'Este dia não tem PDF.', 3500); return; }
  let lista;
  if (iArq !== undefined && iArq !== '') lista = [d.arquivos[Number(iArq)]].filter((a) => a && a.caminho);
  else {
    const j = jornalDoLink(link);
    const sec = j === 515 ? 'secao01' : j === 529 ? 'secao02' : j === 530 ? 'secao03' : null;
    lista = [...arqs].sort((a, b) => (sec && b.nome.includes(sec) ? 1 : 0) - (sec && a.nome.includes(sec) ? 1 : 0));
  }
  if (!lista.length) { toast('Este PDF ainda não chegou no app.'); return; }
  abreLeitor(lista, paginaDoLink(link), dica);
}
async function abreLeitor(lista, pagOriginal, dica, titulo) {
  const meu = ++leitor.token;
  $('#leitor').hidden = false;
  $('#leitor-paginas').innerHTML = '';
  $('#leitor-titulo').textContent = titulo || rotuloPdf(lista[0].nome);
  $('#leitor-pag').textContent = '';
  avisoLeitor('Abrindo o PDF…');
  try {
    const lib = await carregaPdfjs();
    let escolhido = null, alvo = 1;
    for (const arq of lista) {
      const doc = await lib.getDocument({ data: await bytesPdf(arq.caminho), isEvalSupported: false }).promise;
      if (meu !== leitor.token) { doc.destroy(); return; }
      const p = pagOriginal ? await paginaNoRecorte(doc, pagOriginal, dica) : 1;
      if (p || lista.length === 1 || arq === lista[lista.length - 1]) { escolhido = { doc, arq }; alvo = p || 1; break; }
      doc.destroy();
    }
    if (!escolhido) throw new Error('PDF não encontrado');
    leitor.doc = escolhido.doc; leitor.alvo = alvo;
    $('#leitor-titulo').textContent = titulo || (rotuloPdf(escolhido.arq.nome) + ' · ' + escolhido.arq.nome.replace(/^DOU_(\d{4})\.(\d{2})\.(\d{2}).*$/, '$3/$2/$1'));
    avisoLeitor('');
    await montaPaginas();
  } catch (e) {
    console.error(e);
    avisoLeitor(e.message === 'offline' ? 'Sem internet e este PDF ainda não foi guardado no aparelho.'
      : e.message === 'ainda não chegou' ? 'Este PDF ainda não chegou no app. Tente mais tarde.' : 'Não deu para abrir o PDF (' + e.message + ').');
  }
}
// A 1ª página do recorte diz "Páginas originais do DOU: 146 a 153". Daí, a página 150 do DOU é a 6ª do PDF.
async function paginaNoRecorte(doc, pag, dica) {
  try {
    const capa = (await (await doc.getPage(1)).getTextContent()).items.map((i) => i.str).join(' ');
    const m = /P[áa]ginas originais do DOU:\s*([\d\s,ae]+?)(?:\(|\.|$)/i.exec(capa);
    if (m) {
      const faixa = /(\d+)\s*a\s*(\d+)/.exec(m[1]);
      if (faixa && pag >= +faixa[1] && pag <= +faixa[2]) return Math.min(doc.numPages, pag - +faixa[1] + 2);
      const nums = (m[1].match(/\d+/g) || []).map(Number);
      if (!faixa && nums.includes(pag)) return nums.indexOf(pag) + 2;
    }
    if (dica) { // não bateu: procura o número do processo/ato nas páginas
      const alvo = dica.replace(/\s+/g, '');
      for (let i = 2; i <= doc.numPages; i++) {
        const t = (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join('').replace(/\s+/g, '');
        if (t.includes(alvo)) return i;
      }
    }
  } catch (e) { console.error(e); }
  return null;
}
async function montaPaginas() {
  const caixa = $('#leitor-paginas');
  caixa.innerHTML = '';
  if (leitor.obs) leitor.obs.disconnect();
  const doc = leitor.doc;
  const v1 = (await doc.getPage(1)).getViewport({ scale: 1 });
  leitor.prop = v1.height / v1.width;
  const larg = larguraPagina();
  const folhas = document.createElement('div');
  folhas.className = 'folhas';
  caixa.appendChild(folhas);
  // desenha as páginas perto da tela e solta da memória as que ficaram longe (o iPhone tem pouca memória para imagens grandes)
  leitor.obs = new IntersectionObserver((ents) => ents.forEach((en) => {
    if (en.isIntersecting) desenhaPagina(en.target);
    else if (en.target.dataset.ok) { en.target.querySelectorAll('canvas').forEach((c) => c.remove()); delete en.target.dataset.ok; }
  }), { root: caixa, rootMargin: '800px 400px' });
  for (let i = 1; i <= doc.numPages; i++) {
    const div = document.createElement('div');
    div.className = 'pagina' + (i === leitor.alvo && leitor.alvo > 1 ? ' alvo' : '');
    div.dataset.n = i;
    div.style.width = larg + 'px';
    div.style.height = Math.round(larg * leitor.prop) + 'px';
    div.innerHTML = `<span class="num">${i}/${doc.numPages}</span>`;
    folhas.appendChild(div);
    leitor.obs.observe(div);
  }
  $('#leitor-pag').textContent = leitor.alvo > 1 ? `Página ${leitor.alvo} de ${doc.numPages} (o trecho está marcado em vermelho)` : `${doc.numPages} páginas`;
  const alvo = caixa.querySelector(`.pagina[data-n="${leitor.alvo}"]`);
  if (alvo) caixa.scrollTop = alvo.offsetTop - 12;
}
const larguraPagina = () => Math.round(($('#leitor-paginas').clientWidth - 30) * leitor.zoom);
async function desenhaPagina(div) {
  if (div.dataset.ok || !leitor.doc) return;
  const vez = (div.dataset.ok = String(Date.now() + Math.random()));
  const pag = await leitor.doc.getPage(Number(div.dataset.n));
  const larg = parseFloat(div.style.width) || div.clientWidth;
  const v = pag.getViewport({ scale: 1 });
  let esc = (larg / v.width) * Math.min(window.devicePixelRatio || 1, 2.5);
  const maxPix = 9e6; // limite seguro de imagem no iPhone
  if (v.width * v.height * esc * esc > maxPix) esc = Math.sqrt(maxPix / (v.width * v.height));
  const vp = pag.getViewport({ scale: esc });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
  await pag.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise.catch(() => {});
  if (div.dataset.ok !== vez) return; // a página mudou de tamanho ou saiu da tela enquanto desenhava
  div.querySelectorAll('canvas').forEach((c) => c.remove()); // troca a imagem antiga só quando a nova está pronta (sem piscar)
  div.prepend(canvas);
}
// muda o zoom mantendo parado o ponto (fx, fy) da tela; as imagens antigas ficam esticadas até as novas ficarem prontas
function aplicaZoom(novo, fx, fy) {
  if (!leitor.doc) return;
  const caixa = $('#leitor-paginas');
  novo = Math.min(4, Math.max(0.6, novo));
  const r = novo / leitor.zoom;
  if (Math.abs(r - 1) < 0.01) return;
  if (fx === undefined) { fx = caixa.clientWidth / 2; fy = caixa.clientHeight / 2; }
  const x = caixa.scrollLeft + fx, y = caixa.scrollTop + fy;
  leitor.zoom = novo;
  const larg = larguraPagina(), alt = Math.round(larg * leitor.prop);
  caixa.querySelectorAll('.pagina').forEach((div) => {
    div.style.width = larg + 'px'; div.style.height = alt + 'px';
    delete div.dataset.ok;
  });
  caixa.scrollLeft = x * r - fx;
  caixa.scrollTop = y * r - fy;
  // pede de novo o desenho das páginas visíveis, agora na resolução nova
  caixa.querySelectorAll('.pagina').forEach((div) => { leitor.obs.unobserve(div); leitor.obs.observe(div); });
}
function mudaZoom(f) { aplicaZoom(leitor.zoom * f); }

// zoom de pinça (dois dedos): durante o gesto só estica a imagem; ao soltar, redesenha nítido
(function pinca() {
  const caixa = $('#leitor-paginas');
  let ini = null;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  caixa.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 2 || !leitor.doc) return;
    const b = caixa.getBoundingClientRect();
    const fx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - b.left;
    const fy = (e.touches[0].clientY + e.touches[1].clientY) / 2 - b.top;
    const folhas = caixa.querySelector('.folhas');
    ini = { d: dist(e.touches), fx, fy, s: 1, folhas };
    folhas.style.transformOrigin = `${caixa.scrollLeft + fx - folhas.offsetLeft}px ${caixa.scrollTop + fy - folhas.offsetTop}px`;
    e.preventDefault();
  }, { passive: false });
  caixa.addEventListener('touchmove', (e) => {
    if (!ini || e.touches.length !== 2) return;
    e.preventDefault();
    const z = Math.min(4, Math.max(0.6, leitor.zoom * dist(e.touches) / ini.d));
    ini.s = z / leitor.zoom;
    ini.folhas.style.transform = `scale(${ini.s})`;
  }, { passive: false });
  const fim = () => {
    if (!ini) return;
    const { s, fx, fy, folhas } = ini;
    ini = null;
    folhas.style.transform = '';
    aplicaZoom(leitor.zoom * s, fx, fy);
  };
  caixa.addEventListener('touchend', (e) => { if (e.touches.length < 2) fim(); });
  caixa.addEventListener('touchcancel', fim);
  // no iPhone, impede que o gesto aumente a tela inteira do app em vez do PDF
  ['gesturestart', 'gesturechange'].forEach((t) => document.addEventListener(t, (e) => { if (!$('#leitor').hidden) e.preventDefault(); }, { passive: false }));
})();

// ------------------------------------------------------------ MAPA (cópia do monitor-earth em mapa/)
// O mapa é o mesmo do monitor-earth (camadas, bússola, satélite/ruas/relevo, GPS, pontos, régua,
// compartilhar e base offline), numa moldura. Os dados vêm do monitor-earth-dados (só leitura),
// com a mesma chave de leitura deste app.
let molduraMapa = null, focoMapa = null;
function janelaMapa() { try { return molduraMapa && molduraMapa.contentWindow; } catch { return null; } }
function configuraMapa() {
  const w = janelaMapa();
  if (!w || !w.document || !w.document.documentElement) return;
  const nav = $('#barra').getBoundingClientRect();
  w.document.documentElement.style.setProperty('--topo', Math.round(alturaFaixaIos()) + 'px'); // botões do mapa abaixo da faixa do relógio
  // espaço livre embaixo do mapa = do topo da barra do app até o fim da moldura (o painel e os avisos ficam acima dela)
  w.__baseMae = Math.max(0, Math.round(molduraMapa.getBoundingClientRect().bottom - nav.top + 10)) + 'px';
  w.document.documentElement.style.setProperty('--base', w.__baseMae);
  if (typeof w.ajustaAltura === 'function') { try { w.ajustaAltura(); } catch { /* mapa ainda montando */ } }
}
function abreMapa(processo) {
  if (processo) focoMapa = processo;
  if (!molduraMapa) {
    molduraMapa = document.createElement('iframe');
    molduraMapa.src = 'mapa/index.html';
    molduraMapa.title = 'Mapa';
    molduraMapa.setAttribute('allow', 'geolocation; screen-wake-lock; clipboard-write; web-share');
    molduraMapa.addEventListener('load', () => { configuraMapa(); setTimeout(configuraMapa, 600); enviaFoco(); });
    $('#mapa-moldura').appendChild(molduraMapa);
  } else {
    setTimeout(configuraMapa, 30);
    enviaFoco();
  }
  if (processo) history.replaceState(null, '', '#mapa');
}
function enviaFoco() {
  if (!focoMapa) return;
  const w = janelaMapa();
  if (w && typeof w.mapaFocaProcesso === 'function') { w.mapaFocaProcesso(focoMapa); focoMapa = null; }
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
    P = novo; soGrupo();
    atu.status = `Dados atualizados (de ${quandoGerado(P.gerado)}).`;
    if (manual) toast(atu.status);
    desenhaTudo();
    guardaPdfs();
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
  if (molduraMapa) configuraMapa();
}
addEventListener('resize', () => setTimeout(ajustaTela, 50));
addEventListener('orientationchange', () => setTimeout(ajustaTela, 300));

// ------------------------------------------------------------ modo claro / escuro
const IC_LUA = '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/></svg>';
const IC_SOL = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>';
const escuroAgora = () => document.documentElement.dataset.tema ? document.documentElement.dataset.tema === 'escuro' : matchMedia('(prefers-color-scheme: dark)').matches;
function mostraTema() {
  const esc = escuroAgora();
  $('#btn-tema').innerHTML = esc ? IC_SOL : IC_LUA;
  $('#btn-tema').setAttribute('aria-label', esc ? 'Mudar para o modo claro' : 'Mudar para o modo escuro');
  $('#cor-tema').setAttribute('content', esc ? '#111113' : '#ffffff');
}
$('#btn-tema').addEventListener('click', () => {
  const novo = escuroAgora() ? 'claro' : 'escuro';
  document.documentElement.dataset.tema = novo;
  gravarPref('ma-tema', novo);
  mostraTema();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', mostraTema);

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
setInterval(() => { if (document.visibilityState === 'visible') { desenhaRelogios(); mostraSync(); } }, 15e3);
mostraTema();
setTimeout(guardaPdfs, 4000);
if ('serviceWorker' in navigator && !TESTE) navigator.serviceWorker.register('sw.js').catch(() => {});
