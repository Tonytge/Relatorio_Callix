/* =========================================================================
   Lopes · Relatório da Discadora & Receptivo

   O arquivo tem duas partes:

   1) LEITURA (só roda no site): lê os exports da Callix e monta um "pacote de dados" compacto (sem nome/telefone de
      cliente).

   2) MOTOR — a função LopesReport(DATA, opts): faz TODAS as contas e desenha
      o relatório a partir do pacote. O MESMO motor roda no site e dentro do
      HTML exportado (ele é copiado para o arquivo com LopesReport.toString()),
      então o número da tela e o do arquivo são sempre o mesmo.
   ========================================================================= */

const CHART_JS_URL = 'https://cdn.jsdelivr.net/npm/chart.js@4.6.3/dist/chart.umd.min.js';
const TEAM_ORDER = ['Equipe Flávio', 'Equipe Márcia', 'Equipe Scarton', 'Equipe Thiago'];
const REQUIRED_KEYS = ['campanhas', 'receptivo', 'agentes', 'discadoraDetalhe', 'receptivoDetalhe'];

/* =========================================================================
   PARTE 1 — LEITURA DOS ARQUIVOS
   ========================================================================= */

const raw = {}; // tipo de arquivo -> linhas
let FULL = null; // pacote completo depois de "Gerar relatório"
let report = null; // instância do motor no site

function parseNum(v) {
  if (v === null || v === undefined) return 0;
  const s = String(v).trim().replace(/"/g, '').replace('%', '').replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

function toSec(t) {
  if (t === null || t === undefined || t === '') return 0;
  if (typeof t === 'number') return Math.max(0, Math.round(t));
  const parts = String(t).trim().split(':').map(Number);
  if (!parts.length || parts.some(isNaN)) return 0;
  if (parts.length === 3) return Math.max(0, parts[0] * 3600 + parts[1] * 60 + parts[2]);
  if (parts.length === 2) return Math.max(0, parts[0] * 60 + parts[1]);
  return 0;
}

// "16/12/2026 16:53:07", "16/12/2026" ou ISO -> "2026-12-16"
function dayKey(str) {
  const s = String(str || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}

// A equipe vem da coluna "Equipe" do CSV de performance, no formato do login
// do líder ("THIAGO.ES"). Vira "Equipe Thiago". Os líderes atuais têm o nome
// com acento; um líder novo vira "Equipe Nome" automaticamente.
const TEAM_NAMES = { FLAVIO: 'Equipe Flávio', MARCIA: 'Equipe Márcia', SCARTON: 'Equipe Scarton', THIAGO: 'Equipe Thiago' };
function normalizeEquipeLabel(v) {
  v = String(v || '').trim();
  if (!v) return '';
  if (!/\.ES$/i.test(v)) return v; // ex.: "Administração" continua como veio
  const code = v.replace(/\.ES$/i, '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (TEAM_NAMES[code]) return TEAM_NAMES[code];
  const nome = v.replace(/\.ES$/i, '').trim().toLowerCase();
  return 'Equipe ' + nome.charAt(0).toUpperCase() + nome.slice(1);
}
function isAdminTeam(t) {
  return /^administra/i.test(String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
}

function teamSort(a, b) {
  const ia = TEAM_ORDER.indexOf(a), ib = TEAM_ORDER.indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'pt-BR');
}

function detectCsvType(headers) {
  const h = headers.map((x) => String(x || '').trim());
  const has = (k) => h.includes(k);
  if (has('Tentativas') && has('Falta de agentes')) return 'campanhas';
  if (has('Recebidas') && has('Tempo Médio de Espera')) return 'receptivo';
  if (has('Nome do agente') && has('Chamadas atendidas de campanha')) return 'agentes';
  if (has('Qualificação') && has('Campanha')) return 'discadoraDetalhe';
  if (has('Qualificação') && has('Fila')) return 'receptivoDetalhe';
  return null;
}

function parseCsvText(text) {
  text = text.replace(/^\uFEFF/, '');
  const parsed = Papa.parse(text, { header: true, delimiter: ';', skipEmptyLines: true });
  return { rows: parsed.data, type: detectCsvType(parsed.meta.fields || []) };
}

function showError(msg) {
  const el = document.getElementById('uploadError');
  el.hidden = false;
  el.textContent = msg;
}

function markFound(key) {
  const li = document.querySelector(`#fileChecklist li[data-key="${key}"]`);
  if (li) li.classList.add('found');
  document.getElementById('generateBtn').disabled = !REQUIRED_KEYS.every((k) => raw[k]);
}

function readCsv(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const buf = e.target.result;
    // Callix exporta em UTF-8; se o arquivo passou pelo Excel pode virar
    // Windows-1252 — nesse caso tenta de novo com essa codificação.
    let res = parseCsvText(new TextDecoder('utf-8').decode(buf));
    if (!res.type) res = parseCsvText(new TextDecoder('windows-1252').decode(buf));
    if (!res.type) {
      showError(`Não reconheci o conteúdo de "${file.name}". Confira se é um dos exports da Callix.`);
      return;
    }
    raw[res.type] = res.rows;
    markFound(res.type);
  };
  reader.readAsArrayBuffer(file);
}

function handleFiles(fileList) {
  document.getElementById('uploadError').hidden = true;
  [...fileList].forEach((file) => {
    const name = file.name.toLowerCase();
    if (name.endsWith('.csv')) return readCsv(file);
    if (/\.xlsx?$/.test(name)) return showError(`"${file.name}" foi ignorado: a planilha de equipes não é mais necessária (a equipe vem do CSV de performance).`);
    showError(`Arquivo "${file.name}" não é .csv — ignorado.`);
  });
}

// Monta o pacote completo (todas as equipes). Nenhum nome/telefone de
// cliente entra aqui — só operador, equipe, qualificação, data e durações.
function buildFullDataset() {
  const teamByLogin = {}; // equipe de cada agente, do CSV de performance
  (raw.agentes || []).forEach((r) => {
    const lg = String(r['Nome do agente'] || '').trim().toUpperCase();
    const eq = normalizeEquipeLabel(r['Equipe']);
    if (lg && eq) teamByLogin[lg] = eq;
  });
  const teamOf = (lg) => teamByLogin[lg] || 'Sem equipe';

  const disc = (raw.discadoraDetalhe || [])
    .filter((r) => dayKey(r['Data']))
    .map((r) => {
      const op = String(r['Operador'] || '').trim().toUpperCase();
      return {
        d: dayKey(r['Data']),
        op,
        eq: teamOf(op),
        q: String(r['Qualificação'] || '').trim() || 'Chamada sem qualificação',
        ta: toSec(r['Duração do Atendimento']),
        camp: String(r['Campanha'] || '').trim(),
      };
    });

  const rec = (raw.receptivoDetalhe || [])
    .filter((r) => dayKey(r['Data']))
    .map((r) => {
      const op = String(r['Atendido por'] || '').trim().toUpperCase();
      const bot = /^\+?\d+$/.test(op); // atendido pelo número do WhatsApp/URA
      return {
        d: dayKey(r['Data']),
        op: bot ? 'Atendimento automático' : op || '—',
        eq: bot ? 'Sem equipe' : teamOf(op),
        q: String(r['Qualificação'] || '').trim() || 'Chamada sem qualificação',
        ta: toSec(r['Duração do Atendimento']),
      };
    });

  // Pausa já inclui Descanso/Refeição/Banheiro (são o detalhamento dela),
  // e o Total já é a soma de Chamada + Disponível + Pós + Pausa etc.
  const agentDays = (raw.agentes || [])
    .filter((r) => String(r['Nome do agente'] || '').trim() && dayKey(r['Data']))
    .map((r) => {
      const lg = String(r['Nome do agente']).trim().toUpperCase();
      return {
        lg,
        d: dayKey(r['Data']),
        eq: teamOf(lg),
        tot: toSec(r['Total']),
        pau: toSec(r['Pausa']),
        disp: toSec(r['Disponível']),
      };
    });

  // Resumo das campanhas vem em fatias de 5 min — consolida por dia.
  const campByDay = {};
  (raw.campanhas || []).forEach((r) => {
    const d = dayKey(r['Data']);
    if (!d) return;
    const x = (campByDay[d] = campByDay[d] || { d, tent: 0, comp: 0, naoAtende: 0, caixa: 0, naoExiste: 0, outros: 0, faltaAg: 0 });
    x.tent += parseNum(r['Tentativas']);
    x.comp += parseNum(r['Completadas']);
    x.naoAtende += parseNum(r['Não atende']);
    x.caixa += parseNum(r['Caixa postal']);
    x.naoExiste += parseNum(r['Não existe']);
    x.outros += parseNum(r['Outros']);
    x.faltaAg += parseNum(r['Falta de agentes']);
  });

  const recByDay = {};
  (raw.receptivo || []).forEach((r) => {
    const d = dayKey(r['Data']);
    if (!d) return;
    const x = (recByDay[d] = recByDay[d] || { d, receb: 0, atend: 0 });
    x.receb += parseNum(r['Recebidas']);
    x.atend += parseNum(r['Atendidas']);
  });

  // Completadas da EMPRESA por dia: denominador do rateio de tentativas por
  // equipe (a Callix não exporta tentativas por operador).
  const allComp = {};
  disc.forEach((c) => { allComp[c.d] = (allComp[c.d] || 0) + 1; });

  const teams = new Set(Object.values(teamByLogin).filter((t) => !isAdminTeam(t)));

  const allDays = [...disc, ...rec, ...agentDays].map((x) => x.d)
    .concat(Object.keys(campByDay), Object.keys(recByDay))
    .filter(Boolean).sort();
  const br = (k) => k.split('-').reverse().join('/');
  const dateMin = allDays[0] || '';
  const dateMax = allDays[allDays.length - 1] || '';

  return {
    disc,
    rec,
    agentDays,
    campDays: Object.values(campByDay),
    recDays: Object.values(recByDay),
    allCompDays: Object.keys(allComp).map((d) => ({ d, comp: allComp[d] })),
    teams: [...teams].sort(teamSort),
    fixedTeam: '',
    dateMin,
    dateMax,
    period: dateMin === dateMax ? br(dateMin) : `${br(dateMin)} – ${br(dateMax)}`,
  };
}

// Pacote de UMA equipe para mandar ao responsável: só as linhas dela.
// Vão junto apenas totais agregados da empresa por dia (tentativas e
// completadas), necessários para estimar as tentativas da equipe.
function datasetForTeam(full, team) {
  const mine = (x) => x.eq === team;
  return {
    ...full,
    disc: full.disc.filter(mine),
    rec: full.rec.filter(mine),
    agentDays: full.agentDays.filter(mine),
    campDays: full.campDays.map((c) => ({ d: c.d, tent: c.tent, comp: c.comp })),
    recDays: [],
    teams: [team],
    fixedTeam: team,
  };
}

/* =========================================================================
   PARTE 2 — MOTOR (roda no site E dentro do HTML exportado)
   Tudo que ele usa precisa estar AQUI DENTRO: a função é copiada como texto
   para o arquivo exportado.
   ========================================================================= */

function LopesReport(DATA, opts) {
  opts = opts || {};
  var mount = opts.mount;
  var single = !!DATA.fixedTeam;

  // Cores da marca Lopes: vermelho para destaque, preto para o principal,
  // secundárias (azul, amarelo, verde, celeste, laranja) só para diferenciar séries.
  var CRIMSON = '#eb194b';
  var GRAPHITE = '#000000';
  var FONT = "'Lopes Sans','Be Vietnam Pro',Arial,sans-serif";
  var MIN_CONTATOS_RANKING = 5;
  // Qualificações em que NÃO houve conversa com uma pessoa.
  var SEM_CONTATO = {
    'Chamada sem qualificação': 1,
    'Chamada caiu': 1,
    'Muda/Caixa postal': 1,
    'Tempo excedido': 1,
    'Chat finalizado por nova mensagem ativa': 1,
  };
  var QUAL_COLORS = {
    'Sem Interesse': '#555555',
    'Chamada sem qualificação': '#d4d4d4',
    'Chamada caiu': '#a3a3a3',
    'Engano': '#8a8a8a',
    'Muda/Caixa postal': '#ffbe55',
    'Já comprou imóvel': '#46dcaa',
    'Tempo excedido': '#91beff',
    'Chat finalizado por nova mensagem ativa': '#55e1e6',
    'Busca aluguel': '#ff9169',
    'Transferência': '#91beff',
  };

  var team = DATA.fixedTeam || 'Todas';
  var fStart = '';
  var fEnd = '';
  var sort = { key: 'comp', dir: -1 };
  var charts = {};

  /* ---------- utilitários ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function hms(sec) {
    sec = Math.round(sec || 0);
    var p = function (n) { return String(n).padStart(2, '0'); };
    return p(Math.floor(sec / 3600)) + ':' + p(Math.floor((sec % 3600) / 60)) + ':' + p(sec % 60);
  }
  function fmtInt(n) { return Math.round(n || 0).toLocaleString('pt-BR'); }
  function fmtPct(n) { return (n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'; }
  function pct(a, b) { return b ? (a / b) * 100 : 0; }
  function br(k) { return k ? k.split('-').reverse().join('/') : ''; }
  function isLead(q) { return /^LEAD/i.test(String(q || '').trim()); }
  function isContato(q) { return !SEM_CONTATO[q]; }
  function qualColor(q) {
    if (isLead(q)) return CRIMSON;
    if (/^BLOQUEAR/i.test(q)) return '#000000';
    return QUAL_COLORS[q] || '#d4d4d4';
  }
  function sum(list, f) { return list.reduce(function (s, x) { return s + (typeof f === 'function' ? f(x) : x[f] || 0); }, 0); }
  function inRange(d) {
    if (!d) return false;
    if (fStart && d < fStart) return false;
    if (fEnd && d > fEnd) return false;
    return true;
  }
  function byRange(list) { return list.filter(function (x) { return inRange(x.d); }); }
  function byTeam(list, t) { return byRange(list).filter(function (x) { return t === 'Todas' || x.eq === t; }); }
  function periodLabel() {
    if (!fStart && !fEnd) return DATA.period;
    var s = fStart || DATA.dateMin, e = fEnd || DATA.dateMax;
    return s === e ? br(s) : br(s) + ' – ' + br(e);
  }

  /* ---------- contas ---------- */
  function agents(t) {
    var map = {};
    function get(lg, eq) {
      if (!map[lg]) map[lg] = { login: lg, equipe: eq, comp: 0, contatos: 0, leads: 0, taSum: 0, totalSec: 0, pausaSec: 0, dispSec: 0 };
      return map[lg];
    }
    byTeam(DATA.agentDays, t).forEach(function (a) {
      var x = get(a.lg, a.eq);
      x.totalSec += a.tot || 0;
      x.pausaSec += a.pau || 0;
      x.dispSec += a.disp || 0;
    });
    byTeam(DATA.disc, t).forEach(function (c) {
      if (!c.op) return;
      var x = get(c.op, c.eq);
      x.comp += 1;
      x.taSum += c.ta || 0;
      if (isContato(c.q)) x.contatos += 1;
      if (isLead(c.q)) x.leads += 1;
    });
    return Object.keys(map).map(function (k) {
      var a = map[k];
      a.convPct = pct(a.leads, a.contatos);
      a.tmaSec = a.comp ? a.taSum / a.comp : 0;
      a.ativoSec = Math.max(0, a.totalSec - a.pausaSec);
      return a;
    });
  }

  function kpis(t) {
    var disc = byTeam(DATA.disc, t);
    var rec = byTeam(DATA.rec, t);
    var camp = byRange(DATA.campDays);
    var completadas = disc.length;

    var tentativas;
    if (t === 'Todas') {
      tentativas = sum(camp, 'tent');
    } else {
      // rateio dia a dia: tentativas do dia × (completadas da equipe ÷ completadas da empresa)
      var teamByDay = {}, allByDay = {};
      disc.forEach(function (c) { teamByDay[c.d] = (teamByDay[c.d] || 0) + 1; });
      byRange(DATA.allCompDays).forEach(function (c) { allByDay[c.d] = c.comp; });
      tentativas = Math.round(sum(camp, function (c) {
        return allByDay[c.d] ? c.tent * ((teamByDay[c.d] || 0) / allByDay[c.d]) : 0;
      }));
    }

    var contatos = disc.filter(function (c) { return isContato(c.q); }).length;
    var leadsDisc = disc.filter(function (c) { return isLead(c.q); }).length;
    var leadsRec = rec.filter(function (c) { return isLead(c.q); }).length;
    var recDays = t === 'Todas' ? byRange(DATA.recDays) : [];
    var recebidas = recDays.length ? sum(recDays, 'receb') : null;
    var atendResumo = sum(recDays, 'atend');
    var ag = agents(t);

    return {
      tentativas: tentativas,
      estimado: t !== 'Todas',
      completadas: completadas,
      taxaAtend: pct(completadas, tentativas),
      contatos: contatos,
      leadsDisc: leadsDisc,
      leadsRec: leadsRec,
      leadsTotal: leadsDisc + leadsRec,
      conv: pct(leadsDisc, contatos),
      tmaSec: completadas ? sum(disc, 'ta') / completadas : 0,
      recAtendidas: rec.length,
      recChat: rec.filter(function (c) { return c.q === 'Chat finalizado por nova mensagem ativa'; }).length,
      recRecebidas: recebidas,
      recPerdidas: recebidas != null ? Math.max(0, recebidas - atendResumo) : null,
      ativoSec: sum(ag, 'ativoSec'),
      dispSec: sum(ag, 'dispSec'),
      nAgentes: ag.filter(function (a) { return a.totalSec > 0 || a.comp > 0; }).length,
    };
  }

  /* ---------- estrutura da página ---------- */
  function shell() {
    var qualPanel = '<div class="panel"><h3>Qualificação das chamadas completadas (discadora)</h3><div id="qualList" class="qual-list"></div></div>';
    var qualRow = single
      ? qualPanel
      : '<div class="panels-row">' + qualPanel +
        '<div class="panel"><h3>Leads por equipe</h3><div class="chart-wrap"><canvas id="teamChart"></canvas></div></div></div>' +
        '<div class="panel"><div class="panel-head"><h3>Ranking de equipes</h3><span class="table-note" style="padding:0;">ordenado por % de conversão</span></div><div id="teamRankingList" class="ranking-list"></div></div>';

    return '' +
      '<div class="toolbar"><div class="team-tabs" id="teamTabs"></div><div class="toolbar-actions">' + (opts.actionsHtml || '') + '</div></div>' +
      '<h2 id="printTitle" class="print-only"></h2>' +
      '<div class="date-filter panel"><div class="panel-head"><div><h3>Filtro de período</h3>' +
      '<span class="table-note" style="padding:0;">Selecione um intervalo para comparar dias ou analisar uma data específica.</span></div>' +
      '<button id="clearDateFilterBtn" class="btn-ghost" type="button">Mostrar período completo</button></div>' +
      '<div class="date-filter-fields"><label>Data inicial<input type="date" id="startDateFilter"></label>' +
      '<label>Data final<input type="date" id="endDateFilter"></label><span id="dateFilterStatus" class="date-filter-status"></span></div></div>' +
      '<div class="kpi-grid" id="kpiGrid"></div>' +
      '<div class="panel"><h3>Tendência diária</h3><div class="chart-wrap"><canvas id="trendChart"></canvas></div></div>' +
      qualRow +
      '<div class="panel"><div class="panel-head"><h3 id="rankingTitle">Ranking de eficiência</h3>' +
      '<span class="table-note" style="padding:0;">mínimo ' + MIN_CONTATOS_RANKING + ' contatos reais · ordenado por % de conversão</span></div>' +
      '<div id="rankingList" class="ranking-list"></div></div>' +
      '<div class="panel"><div class="panel-head"><h3>Desempenho por agente</h3><input type="search" id="agentSearch" placeholder="Buscar agente..."></div>' +
      '<div class="table-scroll"><table id="agentTable"><thead><tr>' +
      '<th data-sort="login">Agente</th><th data-sort="equipe">Equipe</th><th data-sort="comp">Completadas</th>' +
      '<th data-sort="contatos">Contatos reais</th><th data-sort="leads">Leads</th><th data-sort="convPct">% Conversão</th>' +
      '<th data-sort="tmaSec">TMA</th><th data-sort="ativoSec">Tempo ativo</th><th data-sort="dispSec">Disponível</th>' +
      '</tr></thead><tbody></tbody></table></div>' +
      '<p class="table-note">Completadas, contatos, leads e TMA vêm das chamadas da discadora. Tempo ativo = tempo logado − pausa.</p></div>' +
      '<div class="panel how-to-read"><h3>Como ler os números</h3><ul>' +
      '<li><b>Contatos reais</b>: completadas em que alguém de fato conversou. Ficam de fora caixa postal/mudo, chamada sem qualificação, chamada que caiu, tempo excedido e encerramento de chat do WhatsApp.</li>' +
      '<li><b>Conversão</b>: leads da discadora ÷ contatos reais. Lead é qualquer qualificação que começa com “LEAD:”.</li>' +
      '<li><b>TMA</b>: média da duração do atendimento das chamadas completadas da discadora.</li>' +
      '<li><b>Tentativas por equipe</b> são estimadas: a Callix só exporta o total da empresa, então o total de cada dia é dividido pela participação da equipe nas completadas daquele dia.</li>' +
      (single ? '' : '<li><b>Receptivo não atendidas</b>: ligações recebidas − atendidas, pelo resumo do receptivo da Callix.</li>') +
      '</ul></div>';
  }

  /* ---------- desenho ---------- */
  function renderTabs() {
    var wrap = document.getElementById('teamTabs');
    wrap.innerHTML = '';
    if (single) return;
    ['Todas'].concat(DATA.teams).forEach(function (name) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'team-tab' + (name === team ? ' active' : '');
      b.textContent = name;
      b.onclick = function () { team = name; render(); };
      wrap.appendChild(b);
    });
  }

  function renderKpis() {
    var k = kpis(team);
    var cards = [
      { label: 'Tentativas' + (k.estimado ? ' (estimado)' : ''), value: fmtInt(k.tentativas) },
      { label: 'Completadas', value: fmtInt(k.completadas), sub: k.estimado ? '' : 'taxa de atendimento ' + fmtPct(k.taxaAtend), accent: true },
      { label: 'Contatos reais', value: fmtInt(k.contatos), sub: fmtPct(pct(k.contatos, k.completadas)) + ' das completadas' },
      { label: 'Leads totais', value: fmtInt(k.leadsTotal), sub: fmtInt(k.leadsDisc) + ' discadora · ' + fmtInt(k.leadsRec) + ' receptivo', accent: true },
      { label: 'Taxa de conversão', value: fmtPct(k.conv), sub: 'leads da discadora ÷ contatos reais' },
      { label: 'TMA médio', value: hms(k.tmaSec), sub: 'duração média do atendimento' },
      { label: 'Receptivo atendidas', value: fmtInt(k.recAtendidas), sub: k.recChat ? fmtInt(k.recChat) + (k.recChat === 1 ? ' era encerramento de chat' : ' eram encerramento de chat') : '' },
    ];
    if (k.recRecebidas != null) {
      cards.push({ label: 'Receptivo não atendidas', value: fmtInt(k.recPerdidas), sub: fmtPct(pct(k.recPerdidas, k.recRecebidas)) + ' de ' + fmtInt(k.recRecebidas) + ' recebidas', warn: k.recPerdidas > 0 });
    }
    cards.push({ label: 'Tempo ativo total', value: hms(k.ativoSec), sub: 'soma de ' + fmtInt(k.nAgentes) + ' agente(s) no período' });

    document.getElementById('kpiGrid').innerHTML = cards.map(function (c) {
      return '<div class="kpi-card' + (c.accent ? ' accent' : '') + (c.warn ? ' warn' : '') + '">' +
        '<div class="kpi-label">' + esc(c.label) + '</div><div class="kpi-value">' + esc(c.value) + '</div>' +
        (c.sub ? '<div class="kpi-sub">' + esc(c.sub) + '</div>' : '') + '</div>';
    }).join('');
  }

  function chartMissing(id) {
    if (typeof Chart !== 'undefined') return false;
    document.getElementById(id).parentElement.innerHTML = '<p class="empty-note">Não foi possível carregar a biblioteca de gráficos (verifique a conexão e recarregue a página).</p>';
    return true;
  }

  function drawChart(id, config) {
    if (chartMissing(id)) return;
    Chart.defaults.font.family = FONT;
    Chart.defaults.color = '#555555';
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(document.getElementById(id).getContext('2d'), config);
  }

  function renderTrend() {
    var byDay = {};
    function day(d) { return (byDay[d] = byDay[d] || { comp: 0, cont: 0, leads: 0 }); }
    byTeam(DATA.disc, team).forEach(function (c) {
      var x = day(c.d);
      x.comp += 1;
      if (isContato(c.q)) x.cont += 1;
      if (isLead(c.q)) x.leads += 1;
    });
    byTeam(DATA.rec, team).forEach(function (c) { if (isLead(c.q)) day(c.d).leads += 1; });
    var days = Object.keys(byDay).sort();
    function ds(label, key, color, fill) {
      return { label: label, data: days.map(function (d) { return byDay[d][key]; }), borderColor: color, backgroundColor: fill, pointBackgroundColor: color, fill: !!fill, tension: 0.25, pointRadius: 3 };
    }
    drawChart('trendChart', {
      type: 'line',
      data: {
        labels: days.map(function (d) { return d.slice(8, 10) + '/' + d.slice(5, 7); }),
        datasets: [
          ds('Completadas', 'comp', GRAPHITE, 'rgba(0,0,0,.05)'),
          ds('Contatos reais', 'cont', '#91beff', null),
          ds('Leads', 'leads', CRIMSON, 'rgba(235,25,75,.10)'),
        ],
      },
      options: {
        maintainAspectRatio: false,
        plugins: { legend: { position: 'top', labels: { boxWidth: 11, font: { size: 11 } } } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    });
  }

  function renderQual() {
    var disc = byTeam(DATA.disc, team);
    var counts = {};
    disc.forEach(function (c) { counts[c.q] = (counts[c.q] || 0) + 1; });
    var rows = Object.keys(counts).map(function (q) { return [q, counts[q]]; }).sort(function (a, b) { return b[1] - a[1]; });
    document.getElementById('qualList').innerHTML = rows.map(function (r) {
      var q = r[0], lead = isLead(q), color = qualColor(q);
      return '<div class="qual-row"><span class="qual-dot" style="background:' + color + '"></span>' +
        '<span class="qual-label' + (lead ? ' qual-label-lead' : '') + '"' + (lead ? ' style="color:' + color + '"' : '') + '>' +
        esc(q.replace(/^LEAD:\s*/, 'Lead · ')) + (isContato(q) ? '' : ' <span class="qual-tag">sem contato</span>') + '</span>' +
        '<span class="qual-count">' + fmtInt(r[1]) + '</span><span class="qual-pctnum">' + fmtPct(pct(r[1], disc.length)) + '</span></div>';
    }).join('') || '<p class="empty-note">Sem dados para exibir.</p>';
  }

  function renderTeamChart() {
    if (single) return;
    var data = DATA.teams.map(function (t) {
      return byTeam(DATA.disc, t).filter(function (c) { return isLead(c.q); }).length +
        byTeam(DATA.rec, t).filter(function (c) { return isLead(c.q); }).length;
    });
    drawChart('teamChart', {
      type: 'bar',
      data: {
        labels: DATA.teams.map(function (t) { return t.replace('Equipe ', ''); }),
        datasets: [{ label: 'Leads', data: data, backgroundColor: DATA.teams.map(function (t) { return t === team ? CRIMSON : GRAPHITE; }), borderRadius: 6, maxBarThickness: 46 }],
      },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } },
    });
  }

  function rankRow(pos, name, sideText, stats, conv, highlight) {
    return '<div class="rank-row' + (highlight ? ' rank-active' : '') + '" data-medal="' + (pos <= 3 ? pos : '') + '">' +
      '<span class="rank-pos">' + pos + '</span><span class="rank-name">' + esc(name) + '</span>' +
      '<span class="rank-team">' + esc(sideText) + '</span><span class="rank-stats">' + stats + '</span>' +
      '<span class="rank-conv">' + fmtPct(conv) + '</span></div>';
  }

  function renderTeamRanking() {
    if (single) return;
    var rows = DATA.teams.map(function (t) { var k = kpis(t); k.team = t; return k; })
      .sort(function (a, b) { return b.conv - a.conv || b.leadsTotal - a.leadsTotal; });
    document.getElementById('teamRankingList').innerHTML = rows.map(function (r, i) {
      return rankRow(i + 1, r.team, 'TMA ' + hms(r.tmaSec),
        '<span><b>' + fmtInt(r.contatos) + '</b> contatos</span><span><b>' + fmtInt(r.leadsTotal) + '</b> leads</span>', r.conv, r.team === team);
    }).join('') || '<p class="empty-note">Sem dados de equipe para exibir.</p>';
  }

  function renderRanking() {
    document.getElementById('rankingTitle').textContent = 'Ranking de eficiência — ' + team;
    var ranked = agents(team).filter(function (a) { return a.contatos >= MIN_CONTATOS_RANKING; })
      .sort(function (a, b) { return b.convPct - a.convPct || b.leads - a.leads || b.contatos - a.contatos; })
      .slice(0, 10);
    document.getElementById('rankingList').innerHTML = ranked.map(function (a, i) {
      return rankRow(i + 1, a.login, a.equipe,
        '<span><b>' + fmtInt(a.contatos) + '</b> contatos</span><span><b>' + fmtInt(a.leads) + '</b> leads</span>', a.convPct, false);
    }).join('') || '<p class="empty-note">Nenhum agente com pelo menos ' + MIN_CONTATOS_RANKING + ' contatos reais nesta seleção.</p>';
  }

  function renderAgentTable() {
    var q = (document.getElementById('agentSearch').value || '').trim().toLowerCase();
    var rows = agents(team).filter(function (a) { return !q || a.login.toLowerCase().indexOf(q) >= 0; });
    rows.sort(function (a, b) {
      var av = a[sort.key], bv = b[sort.key];
      if (typeof av === 'string') return av.localeCompare(bv, 'pt-BR') * sort.dir;
      return ((av || 0) - (bv || 0)) * sort.dir;
    });
    document.querySelector('#agentTable tbody').innerHTML = rows.map(function (a) {
      return '<tr><td>' + esc(a.login) + '</td><td>' + esc(a.equipe) + '</td><td>' + fmtInt(a.comp) + '</td><td>' + fmtInt(a.contatos) +
        '</td><td>' + fmtInt(a.leads) + '</td><td>' + fmtPct(a.convPct) + '</td><td>' + hms(a.tmaSec) + '</td><td>' + hms(a.ativoSec) +
        '</td><td>' + hms(a.dispSec) + '</td></tr>';
    }).join('') || '<tr><td colspan="9" class="empty-note">Nenhum agente encontrado para este período.</td></tr>';
  }

  function renderPeriod() {
    var label = periodLabel();
    var filtered = !!(fStart || fEnd);
    document.getElementById('dateFilterStatus').textContent = (filtered ? 'Analisando: ' : 'Período completo: ') + label;
    document.getElementById('printTitle').textContent = team + ' — ' + label;
    var tag = document.getElementById('periodTag');
    if (tag) { tag.hidden = false; tag.textContent = label + (single ? ' · ' + team : ''); }
  }

  function safe(fn, name) {
    try { fn(); } catch (err) { console.error('Falha ao desenhar "' + name + '":', err); }
  }

  function render() {
    safe(renderPeriod, 'período');
    safe(renderTabs, 'abas');
    safe(renderKpis, 'KPIs');
    safe(renderTrend, 'tendência');
    safe(renderQual, 'qualificações');
    safe(renderTeamChart, 'leads por equipe');
    safe(renderTeamRanking, 'ranking de equipes');
    safe(renderRanking, 'ranking de eficiência');
    safe(renderAgentTable, 'tabela de agentes');
    if (opts.onRender) opts.onRender();
  }

  /* ---------- texto do WhatsApp ---------- */
  function whatsAppText() {
    var g = kpis('Todas');
    var t = '📊 *Relatório Discadora & Receptivo — Lopes*\n';
    t += '🗓️ Período: ' + periodLabel() + '\n\n*Geral*\n';
    t += '▪️ Tentativas: ' + fmtInt(g.tentativas) + '\n';
    t += '▪️ Completadas: ' + fmtInt(g.completadas) + ' (taxa de atendimento ' + fmtPct(g.taxaAtend) + ')\n';
    t += '▪️ Contatos reais: ' + fmtInt(g.contatos) + '\n';
    t += '▪️ Leads: ' + fmtInt(g.leadsTotal) + ' (' + fmtInt(g.leadsDisc) + ' discadora + ' + fmtInt(g.leadsRec) + ' receptivo)\n';
    t += '▪️ Conversão: ' + fmtPct(g.conv) + ' (leads ÷ contatos reais)\n';
    t += '▪️ TMA: ' + hms(g.tmaSec) + '\n';
    if (g.recRecebidas != null) {
      t += '▪️ Receptivo: ' + fmtInt(g.recAtendidas) + ' atendidas de ' + fmtInt(g.recRecebidas) + ' recebidas (' + fmtInt(g.recPerdidas) + ' não atendidas)\n';
    }
    t += '▪️ Tempo ativo: ' + hms(g.ativoSec) + ' | Disponível p/ discadora: ' + hms(g.dispSec) + '\n\n*Por equipe*\n';
    DATA.teams.forEach(function (name) {
      var k = kpis(name);
      t += '\n🔹 *' + name + '*\n   Completadas: ' + fmtInt(k.completadas) + ' | Contatos: ' + fmtInt(k.contatos) +
        ' | Leads: ' + fmtInt(k.leadsTotal) + ' | Conversão: ' + fmtPct(k.conv) + ' | TMA: ' + hms(k.tmaSec) + '\n';
    });
    return t;
  }

  /* ---------- montagem ---------- */
  mount.innerHTML = shell();
  var startEl = document.getElementById('startDateFilter');
  var endEl = document.getElementById('endDateFilter');
  [startEl, endEl].forEach(function (el) { el.min = DATA.dateMin; el.max = DATA.dateMax; });

  function applyDates() {
    var s = startEl.value || '', e = endEl.value || '';
    if (s && e && s > e) {
      document.getElementById('dateFilterStatus').textContent = 'A data inicial não pode ser maior que a data final.';
      return;
    }
    fStart = s; fEnd = e; render();
  }
  startEl.addEventListener('change', applyDates);
  endEl.addEventListener('change', applyDates);
  document.getElementById('clearDateFilterBtn').addEventListener('click', function () {
    startEl.value = ''; endEl.value = ''; fStart = ''; fEnd = ''; render();
  });
  document.getElementById('agentSearch').addEventListener('input', renderAgentTable);
  mount.querySelectorAll('#agentTable thead th').forEach(function (th) {
    th.addEventListener('click', function () {
      var key = th.getAttribute('data-sort');
      sort = sort.key === key ? { key: key, dir: -sort.dir } : { key: key, dir: key === 'login' || key === 'equipe' ? 1 : -1 };
      renderAgentTable();
    });
  });

  render();
  // A fonte Lopes Sans vem embutida; quando terminar de carregar, redesenha os
  // gráficos (o canvas não troca a fonte sozinho).
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { safe(renderTrend, 'tendência'); safe(renderTeamChart, 'leads por equipe'); });
  }

  return {
    team: function () { return team; },
    periodLabel: periodLabel,
    whatsAppText: whatsAppText,
    kpis: kpis,
    agents: agents,
  };
}

/* =========================================================================
   EXPORTAÇÃO — HTML interativo com o mesmo motor
   ========================================================================= */

// brand.css (fonte Lopes Sans + logo, embutidas) + styles.css vão inteiros
// para dentro do HTML exportado: ele abre com a marca mesmo sem internet.
async function getCss() {
  try {
    const parts = await Promise.all(['brand.css', 'styles.css'].map(async (f) => {
      const res = await fetch(f, { cache: 'no-store' });
      if (!res.ok) throw new Error(f);
      return res.text();
    }));
    return parts.join('\n');
  } catch (e) { /* segue para o plano B */ }
  let css = '';
  for (const sheet of document.styleSheets) {
    try { for (const rule of sheet.cssRules) css += rule.cssText + '\n'; } catch (e) { /* folha de outro domínio */ }
  }
  return css;
}

// JSON seguro para colocar dentro de <script>
function safeJson(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

function buildExportHtml(data, cssText) {
  const title = data.fixedTeam ? `Relatório Lopes — ${data.fixedTeam}` : 'Relatório Lopes — Geral';
  const engine = LopesReport.toString().replace(/<\/script/gi, '<\\/script');
  const actions = '<button class="btn-ghost" type="button" onclick="window.print()">Imprimir / Salvar PDF</button>';
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title.replace(/</g, '&lt;')}</title>
<script src="${CHART_JS_URL}"><\/script>
<style>${cssText.replace(/<\/style/gi, '<\\/style')}</style></head><body>
<header class="topbar"><div class="brand"><span class="brand-logo" role="img" aria-label="Lopes"></span><div class="brand-text"><strong>Relatório da Discadora &amp; Receptivo</strong><span>Callix · Lopes ES</span></div></div><div class="period-tag" id="periodTag"></div></header>
<main><section id="app" class="report-screen"></section></main>
<script>
var DATA = ${safeJson(data)};
${engine}
LopesReport(DATA, { mount: document.getElementById('app'), actionsHtml: ${JSON.stringify(actions)} });
<\/script>
</body></html>`;
}

function downloadHtml(html, filename) {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Com uma equipe selecionada: arquivo só com os dados dela (sem abas e sem
// os painéis que comparam equipes). Com "Todas": arquivo geral com abas.
async function exportHtml() {
  const team = report.team();
  const data = team === 'Todas' ? FULL : datasetForTeam(FULL, team);
  const html = buildExportHtml(data, await getCss());
  const range = FULL.dateMin === FULL.dateMax ? FULL.dateMin : `${FULL.dateMin}_a_${FULL.dateMax}`;
  const who = team === 'Todas' ? 'geral' : team.replace(/\s+/g, '_').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  downloadHtml(html, `relatorio-discadora-${who}-${range}.html`);
  showToast('HTML exportado.');
}

/* =========================================================================
   LIGAÇÕES DA TELA
   ========================================================================= */

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(showToast._tm);
  showToast._tm = setTimeout(() => (t.hidden = true), 2400);
}

async function copyText(txt) {
  try {
    await navigator.clipboard.writeText(txt);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = txt;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  showToast('Texto copiado! Cole no WhatsApp.');
}

window.addEventListener('DOMContentLoaded', () => {
  const dropzone = document.getElementById('dropzone');
  const fileInput = document.getElementById('fileInput');

  dropzone.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (e) => handleFiles(e.target.files));
  ['dragenter', 'dragover'].forEach((evt) =>
    dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.add('dragover'); })
  );
  ['dragleave', 'drop'].forEach((evt) =>
    dropzone.addEventListener(evt, (e) => { e.preventDefault(); dropzone.classList.remove('dragover'); })
  );
  dropzone.addEventListener('drop', (e) => handleFiles(e.dataTransfer.files));

  document.getElementById('generateBtn').addEventListener('click', () => {
    FULL = buildFullDataset();
    if (!FULL.dateMin) {
      showError('Não encontrei datas válidas nos arquivos.');
      return;
    }
    document.getElementById('uploadScreen').hidden = true;
    document.getElementById('reportScreen').hidden = false;
    report = LopesReport(FULL, {
      mount: document.getElementById('reportScreen'),
      actionsHtml:
        '<button id="copyWhatsBtn" class="btn-ghost" type="button">Copiar texto p/ WhatsApp</button>' +
        '<button id="exportHtmlBtn" class="btn-ghost" type="button">Exportar HTML</button>' +
        '<button id="exportPdfBtn" class="btn-ghost" type="button">Exportar PDF</button>' +
        '<button id="newReportBtn" class="btn-ghost" type="button">Novo relatório</button>',
    });
    document.getElementById('copyWhatsBtn').addEventListener('click', () => copyText(report.whatsAppText()));
    document.getElementById('exportHtmlBtn').addEventListener('click', exportHtml);
    document.getElementById('exportPdfBtn').addEventListener('click', () => window.print());
    document.getElementById('newReportBtn').addEventListener('click', () => location.reload());
  });
});
