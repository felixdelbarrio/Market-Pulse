const MARKETS_FUNCTIONAL_ALIASES = 'FUNCTIONAL_EQUIVALENCES';
const MARKETS_FUNCTIONAL_ALIAS_HEADERS = ['id', 'aliases'];
const MARKETS_FUNCTIONAL_TRANSLATIONS = 'FUNCTIONAL_TRANSLATIONS';
const MARKETS_FUNCTIONAL_TRANSLATION_HEADERS = ['language', 'original', 'translated'];
const MARKETS_FUNCTIONAL_JOB = 'MARKETS_FUNCTIONAL_JOB';

function marketsBusinessAliases_(ss) {
  const sheet = ss.getSheetByName(MARKETS_FUNCTIONAL_ALIASES);
  if (!sheet || sheet.getLastRow() < 2) return {};
  requireCurrentSheetContract_(ss, MARKETS_FUNCTIONAL_ALIASES, MARKETS_FUNCTIONAL_ALIAS_HEADERS);
  return Object.fromEntries(sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getDisplayValues()
    .map(([id, value]) => [id, value.split('\n').filter(Boolean)]));
}

const MARKETS_FUNCTIONAL_MASTER = '1hsFp-ZiiSsSt_ka73oKAWFlHEySdmJM_IrkBmK6YfH8';
const MARKETS_FUNCTIONAL_TABS = ['Soluciones Funcionales', 'Capacidades canal (core y VD)'];
const MARKETS_REVIEW_PAYROLL = /\b(?:(?:pagos?|remesas?|transferencias) de (?:las? )?nominas?(?!\w| (?:en|a) mi cuenta)|(?:pago|pagar|procesar) (?:la )?nomina (?:de|a|para) (?:mis |nuestros )?empleados|(?:pagar|procesar) (?:las? )?nominas|payroll processing|paying (?:my |our )?employees|calisanlar\w* maas\w*|personel maas\w*|folha de pagamento)\b/u;
const MARKETS_REVIEW_BLOCK_EVIDENCE = {
  '02': /\b(?:mi cuenta|abrir (?:una |mi )?cuenta|cerrar (?:la |mi )?cuenta|cuentas? (?:de (?:la )?)?nominas?|cuenta sueldo|my (?:bank )?account|bank balance|hesabim|hesap bakiyesi|maas hesab\w*)\b/u,
  '03': /\b(?:transferencias?|bank transfer|wire transfer|para transfer\w*|havale\w*|eft|(?:hacer|enviar|recibir|aprobar) (?:un |los )?pagos?|(?:enviar|mandar) (?:dinero|un (?:spei|pix|bizum))|pagar por (?:spei|pix|bizum)|fast (?:odeme|transfer)\w*)\b/u,
  '04': MARKETS_REVIEW_PAYROLL,
  '05': /\b(?:(?:pagar|pago de) (?:mis |los )?impuestos|(?:pagar|pago de) (?:el )?iva|tax payments?|vergi ode\w*)\b/u,
  '06': /\b(?:pagar (?:el )?alquiler|pago (?:el )?alquiler|pagar (?:una |la )?factura|fatura ode\w*)\b/u,
  '08': /\b(?:prestamo|prestamos|linea de credito|business loan|ticari kredi)\b/u,
  '09': /\b(?:mi tarjeta|tarjetas? (?:de (?:credito|debito|empresa|estudiante)|corporativa)|my (?:debit |credit )?card|kartim\w*|(?:kredi|banka) kart\w*)\b/u,
  '12': /\b(?:deposito a plazo|fondos? de inversion|vadeli mevduat)\b/u,
  '14': /\b(?:mi seguro|seguro de (?:mi )?(?:hogar|comercio)|insurance premium|sigorta primi)\b/u,
  '11': /\b(?:datafono|terminal de pago|pos terminal|pos cihazi)\b/u,
  '16': /\b(?:iniciar sesion|inicio de sesion|log in|login|sign in|giris yapamiyorum|sifre)\b/u
};
const MARKETS_REVIEW_BLOCK_PATTERNS = Object.entries(MARKETS_REVIEW_BLOCK_EVIDENCE);
// Reglas del catálogo exportado de News Radar. Solo se aplican a IDs activos del maestro.
const MARKETS_REVIEW_RULES = {
  "01.01": [["posicion global", "financial dashboard", "dashboard", "home banking", "digital banking solution", "corporate banking platform", "app itau empresas", "banca digital empresarial"], ["dashboard", "posición global", "posicion global", "visión integral", "vision integral", "vista global", "posicion de productos", "posición de productos", "account overview", "financial overview", "product overview", "aggregate", "aggregated"], ["workforce dashboard", "stock market dashboard", "cloud cost dashboard"]],
  "02.01": [["dashboard de cuentas", "visión integral de cuentas", "aggregate accounts"], [], []],
  "02.02": [["movimientos de cuenta", "account transactions"], [], []],
  "02.03": [["estado de cuenta", "account statement"], [], []],
  "02.05": [["camt053", "camt.053", "cuaderno 43"], [], []],
  "02.06": [["multicash", "bai-2"], [], []],
  "02.09": [["cash pooling"], [], []],
  "02.11": [["agregacion de cuentas", "account aggregation", "multibank"], [], []],
  "02.14": [["segunda cuenta", "additional account"], [], []],
  "02.17": [["parking account", "parking accounts", "cuenta remunerada para empresas", "cuentas remuneradas para empresas", "b2b parking", "excedentes de tesoreria"], [], []],
  "03.01": [["dashboard de pagos", "visión integral de pagos", "aggregate payments"], [], []],
  "03.06": [["bulk transfers", "bulk payments"], [], []],
  "03.09": [["pagos vostro", "vostro payments", "cuentas vostro", "vostro accounts"], [], []],
  "03.13": [["transferencias internacionales", "cross-border payments", "international transfers", "international payments", "pagos internacionales", "cross border payments", "international remittances", "remesas internacionales", "cross-border real-time payments", "x-border real-time payments", "cross border real time payments", "stablecoin payments", "pagos con stablecoins", "cross-border stablecoin", "liquidacion blockchain", "blockchain settlement", "tokenized payments", "tokenised payments"], [], ["child meal", "food delivery"]],
  "03.14": [["international bulk payments", "bulk international transfers", "cross-border bulk payments"], [], []],
  "03.16": [["supplier payments"], [], []],
  "03.18": [["pagos programados", "scheduled payments", "recurring payments"], [], []],
  "03.21": [["transferencias en streaming"], [], []],
  "03.25": [["iniciacion de pagos", "payment initiation"], [], []],
  "03.27": [["swift gpi", "swift-gpi"], ["tracking", "trazabilidad", "seguimiento", "swift gpi", "swift-gpi", "payment trace", "track transfers"], []],
  "04.01": [["real-time payroll", "dashboard de nóminas en tiempo real", "visión integral de nóminas en tiempo real", "aggregate payroll"], [], []],
  "04.02": [["payroll tracking"], [], []],
  "05.01": [["datos fiscales", "tax information"], [], []],
  "05.08": [["customs duty", "customs tax", "customs payments", "impuestos aduanales", "pago de aduanas", "icegate"], [], []],
  "05.23": [["impuestos provinciales", "provincial tax", "state tax payments", "tributos provinciales", "impuestos estatales", "tasas provinciales"], [], []],
  "05.26": [["impuestos masivos", "bulk tax payments"], [], []],
  "06.01": [["pago de servicios", "pago factura", "bill payment", "utility payments", "dashboard de pagos individuales cie o servicios/recibos no domicilados", "visión integral de pagos individuales cie o servicios/recibos no domicilados", "aggregate payments"], [], []],
  "06.03": [["pse pagos"], [], []],
  "06.06": [["request-to-pay", "solicitud de pago"], ["request to pay", "request-to-pay", "solicitud de pago", "petición de pago", "payment request", "codi"], []],
  "06.09": [["sepa mandates"], [], []],
  "06.15": [["echeqs pago"], [], []],
  "07.01": [["dashboard de cobros", "visión integral de cobros", "aggregate collections"], [], []],
  "07.02": [["adeudos directos", "direct debit", "debito automatico"], [], []],
  "08.01": [["dashboard de financiación", "visión integral de financiación", "aggregate financing"], [], []],
  "08.02": [["virtual credit"], [], []],
  "08.06": [["fast cash"], [], []],
  "08.10": [["linea de credito digital", "digital credit line", "ocdl"], [], []],
  "08.11": [["cupo rotativo", "revolving credit"], [], []],
  "08.12": [["prestamo empresarial", "business loan", "credito simple"], [], ["syndicated loan", "bilateral facility"]],
  "08.16": [["anticipo confirming", "reverse factoring advances"], [], []],
  "08.19": [["descuento mercantil"], [], []],
  "08.24": [["simulador de credito"], [], []],
  "08.25": [["prestamo tpv", "merchant cash advance"], [], []],
  "08.28": [["prestamo online negocio", "online business loan"], [], []],
  "08.29": [["credito pyme digital"], [], []],
  "08.33": [["solicitud de aval", "digital bank guarantee"], [], []],
  "08.41": [["factoring digital", "invoice financing", "descuento de facturas"], [], []],
  "09.01": [["dashboard de tarjetas/ listado de tarjetas", "visión integral de tarjetas/ listado de tarjetas", "aggregate cards"], [], []],
  "09.02": [["extractos de tarjetas", "estados de cuenta de tarjetas", "card statements"], [], []],
  "09.03": [["alias de tarjeta", "card nickname"], [], []],
  "09.04": [["movimientos de tarjetas de credito", "credit card transactions"], [], []],
  "09.05": [["limites de tarjetas de credito", "limites de la tarjeta de credito", "credit card spending limits", "credit card payment controls"], [], []],
  "09.06": [["bloquear tarjeta de credito", "credit card freeze", "bloquear la tarjeta de credito", "congelar tarjeta de credito", "freeze credit card"], [], []],
  "09.07": [["contratar tarjeta de credito", "issue corporate credit cards"], [], []],
  "09.08": [["emision masiva de tarjetas de credito", "bulk credit card issuance"], [], []],
  "09.09": [["pago de la tarjeta de credito", "pago de tarjeta de credito", "pago del saldo de tarjeta", "credit card repayment", "credit card bill"], ["pago de tarjeta", "pago de la tarjeta", "pagar la tarjeta", "pagar tarjeta", "pago mínimo", "saldar", "deuda de tarjeta", "card bill", "credit card bill", "card repayment", "repay credit card"], []],
  "09.10": [["bloquear tarjeta de debito", "debit card freeze", "bloquear la tarjeta de debito", "congelar tarjeta de debito", "freeze debit card"], [], []],
  "09.11": [["movimientos de tarjetas de debito", "debit card transactions"], [], []],
  "09.12": [["contrato de tarjeta de debito", "debit card agreement"], [], []],
  "09.13": [["solicitar tarjeta de debito", "request a debit card"], [], []],
  "09.14": [["pagos con tarjeta de debito", "pagos contactless con tarjetas de debito", "debit card payments"], [], []],
  "09.15": [["contratar tarjeta de debito", "issue business debit cards"], [], []],
  "09.16": [["emision masiva de tarjetas de debito", "bulk debit card issuance"], [], []],
  "09.17": [["movimientos de tarjetas prepago", "prepaid card transactions"], [], []],
  "09.18": [["pagos con tarjetas prepago", "prepaid card payments"], [], []],
  "09.19": [["contrato de tarjeta de credito", "credit card agreement"], [], []],
  "09.20": [["dynamic cvv"], [], []],
  "09.21": [["contrato de tarjeta prepago", "prepaid card agreement"], [], []],
  "09.22": [["cancelar tarjeta de credito", "cancel credit card"], [], []],
  "09.23": [["cancelar tarjeta de debito", "cancel debit card"], [], []],
  "10.01": [["carta de credito de exportacion", "export letter of credit"], [], []],
  "10.02": [["carta de credito de importacion", "import letter of credit"], [], []],
  "10.04": [["financiacion de importaciones", "export finance"], [], []],
  "10.05": [["cambio de divisas", "foreign exchange", "currency exchange"], [], []],
  "10.07": [["digital trade finance", "trade finance platform"], [], []],
  "10.12": [["t-cambio"], [], []],
  "11.01": [["dashboard de tpvs (reportería tpvs)", "visión integral de tpvs (reportería tpvs)", "aggregate terminals"], [], []],
  "11.02": [["digital merchant onboarding", "payment gateway", "pasarela de pago", "pasarelas de pago", "stripe checkout", "merchant acquiring onboarding", "alta de comercio", "afiliación de comercios", "softpos", "tap to pay", "terminales pos", "merchant acquiring", "adquirencia", "terminal de pago", "pagos integrados en comercio"], ["alta de comercio", "afiliación", "afiliacion", "contratación", "contratacion", "merchant onboarding", "merchant registration", "merchant acquiring onboarding", "new payment terminal", "solicitar tpv", "solicitud tpv", "softpos", "tap to pay", "terminales pos", "merchant acquiring", "adquirencia"], ["child meal", "kids card", "teen card"]],
  "12.01": [["dashboard de inversión libre patrimonial", "visión integral de inversión libre patrimonial", "aggregate investments"], [], []],
  "12.04": [["term deposit", "time deposit"], [], []],
  "12.05": [["fondos de inversion", "investment funds"], [], []],
  "12.07": [["global markets", "mesa de tesoreria", "trading desk", "trading algoritmico", "trader algoritmico", "algorithmic trading"], [], []],
  "12.10": [["custodia de valores", "securities custody", "custody", "custodia"], [], []],
  "13.02": [["finanzas inteligentes", "factura empresarial"], [], []],
  "13.03": [["financial analysis"], [], []],
  "13.04": [["financial health"], [], []],
  "13.01": [["carbon footprint"], [], []],
  "14.01": [["dashboard de seguros", "visión integral de seguros", "aggregate insurance"], [], []],
  "14.02": [["ciberseguro", "ciber seguro", "cyber insurance"], [], []],
  "14.04": [["autoseguro pyme"], [], []],
  "15.01": [["beneficiary management"], [], []],
  "15.05": [["trust management"], [], []],
  "15.06": [["expediente digital", "gestion documental", "document management"], [], []],
  "15.11": [["archivos cifrados", "encrypted files"], [], []],
  "15.13": [["secure messaging"], [], []],
  "15.16": [["multiempresa", "multi-company"], [], []],
  "15.19": [["payment receipts"], ["descarga", "descargar", "download", "transaction receipt", "comprobante de operación", "comprobante de operacion", "comprobante de transferencia", "comprobante de pago", "payment receipt", "justificante bancario"], []],
  "16.01": [["login biometrico", "biometria", "biometricos", "biometric", "biometrics", "facial recognition", "problemas de acceso", "error al iniciar sesion", "no deja entrar", "unable to log in", "login outage", "fallo de autenticacion"], ["login", "log in", "log-in", "inicio de sesión", "iniciar sesión", "acceso al canal", "acceso a la app", "sign in", "sign-in", "signing in", "authentication", "autenticación", "passkey", "sesión biométrica"], ["border control", "police facial recognition"]],
  "16.03": [["recuperar contrasena", "password recovery"], [], []],
  "16.04": [["consent management"], [], []],
  "16.05": [["otp para aprobar pagos", "otp to approve payments", "odeme onay kodu", "firma electronica", "electronic signature", "e-signature", "autorizar operaciones", "autorización de pagos", "autorizacion de pagos", "payment authorization", "approve transactions", "transaction signing", "biometric payment authorization"], [], []],
  "16.06": [["pending approvals"], [], []],
  "16.08": [["softtoken", "softoken", "soft token"], [], []],
  "16.10": [["onboarding digital", "digital onboarding", "onboarding empresas", "kyb", "kyc", "onboarding"], ["empresa", "empresas", "pymes", "corporate", "enterprise", "sme", "smes", "business account", "business banking", "personas jurídicas", "persona jurídica", "sociedades"], ["employee onboarding", "onboarding de empleados"]],
  "16.13": [["out-of-band signing"], [], []],
  "17.01": [["preguntas frecuentes"], [], []],
  "17.04": [["notificaciones", "notifications"], [], []],
  "17.06": [["roles y permisos", "user permissions", "multiusuario", "multi-level approvals"], [], []],
  "17.09": [["mensajeria a beneficiarios"], [], []],
  "17.12": [["auditoria del canal", "channel audit"], [], []],
  "17.15": [["host to host", "host-to-host"], [], []],
  "17.16": [["api bancaria", "banking api", "open banking", "open finance", "api", "apis", "integracion erp", "erp integration", "mcp", "model context protocol", "embedded finance", "integracion contable", "accounting integration", "integren banca y contabilidad", "integracion banca y contabilidad", "integra banca y contabilidad", "banking apis", "apis bancarias", "treasury api", "api de tesoreria"], [], ["google cloud customers", "clientes de google cloud", "api tutorial"]],
  "18.01": [["helpdesk"], [], []],
  "18.03": [["monitor funcional"], [], []],
  "19.08": [["multilingual"], [], []],
  "19.10": [["demo mode"], [], []],
  "19.18": [["feature toggles"], [], []],
  "19.21": [["accessibility"], [], []],
  "20.02": [["retargeting"], [], []],
  "20.03": [["analitica de navegacion", "web analytics"], [], []],
  "20.04": [["analitica cualitativa"], [], ["quantum computing", "computación cuántica", "ordenador cuántico", "quantum computer"]],
  "20.05": [["deep link", "deep linking"], [], []],
  "20.07": [["campaign attribution"], [], []],
  "20.08": [["personalizacion", "personalization", "personalisation", "a/b testing"], [], []],
  "21.02": [["customer feedback"], [], []]
};
const MARKETS_FUNCTIONAL_HEADERS = ['id', 'block', 'function', 'description'];

function marketsReviewOriginalText_(row) {
  return [row[9], row[10]].filter(Boolean).join('\n');
}

function normalizeReviewEvidence_(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ı/g, 'i')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Adapted from News Radar taxonomy.js (1a81ada): smoothed IDF, logarithmic
// term frequency, description coverage and a margin for ambiguous candidates.
const MARKETS_REVIEW_RANK_STOP = new Set(('de del la el los las y para por con que en un una mi tu su al se no ' +
  'banco banca empresa negocio empresarial aplicacion app digital plataforma servicio operacion cuenta tarjeta pago ' +
  'transferencia usuario gestion sistema informacion proceso permite realizar solicitar cliente ' +
  'the and of to in for with a an on from my your our bank banking business company account payment ' +
  'card transfer service platform user ve bir bu icin ile banka bankacilik sirket isletme odeme hesap kart').split(' ').map(marketsReviewRankWord_));

function marketsReviewRankWord_(word) {
  return word.length > 4 ? word.replace(/s$/, '') : word;
}

function marketsReviewRankTerms_(words) {
  return words.map(marketsReviewRankWord_).filter(word => word.length > 2 && !MARKETS_REVIEW_RANK_STOP.has(word));
}

function compileReviewRules_(catalog, aliases = {}) {
  const literal = new Map(), semantic = new Map(), df = new Map();
  const entries = catalog.map(([id, , name, description]) => {
    const [terms, required, excluded] = MARKETS_REVIEW_RULES[id] || [[], [], []];
    const context = required.map(normalizeReviewEvidence_).filter(Boolean);
    const exclude = excluded.map(normalizeReviewEvidence_).filter(Boolean);
    const phrases = [...new Set([name, ...terms, ...(aliases[id] || [])].map(normalizeReviewEvidence_))]
      .filter(phrase => phrase && (phrase.includes(' ') || context.length));
    const descriptive = new Set(marketsReviewRankTerms_(normalizeReviewEvidence_(description).split(' ')));
    const words = new Set([...descriptive, ...marketsReviewRankTerms_(phrases.join(' ').split(' '))]);
    for (const word of words) df.set(word, (df.get(word) || 0) + 1);
    return { id, phrases, context, exclude, descriptive };
  });
  const idf = new Map([...df].map(([word, count]) => [word, 1 + Math.log((1 + entries.length) / (1 + count))]));
  const minimumIdf = Math.min(4.8, 1 + Math.log((1 + entries.length) / 2));
  function add(index, key, value) {
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(value);
  }
  for (const {id, phrases, context, exclude, descriptive} of entries) {
    for (const phrase of phrases) {
      const words = phrase.split(' ');
      const ranked = marketsReviewRankTerms_(words);
      const mean = ranked.length ? ranked.reduce((sum, word) => sum + idf.get(word), 0) / ranked.length : 1;
      add(literal, words[0], { id, phrase, context, exclude, weight: mean * (1 + Math.log(1 + words.length)) });
    }
    let norm = 0;
    for (const word of descriptive) norm += idf.get(word) ** 2;
    const row = { id, norm, context, exclude };
    for (const word of descriptive) {
      if (idf.get(word) >= minimumIdf) add(semantic, word, { row, weight: idf.get(word) ** 2 });
    }
  }
  return { literal, semantic };
}

function classifyReviewEvidence_(text, index) {
  return classifyNormalizedReviewEvidence_(normalizeReviewEvidence_(text), index);
}

function classifyNormalizedReviewEvidence_(normalized, index) {
  if (!normalized) return [];
  const padded = ' ' + normalized + ' ';
  const words = [...new Set(normalized.split(' '))];
  const candidates = new Map(), scoresById = new Map();
  const contains = phrase => padded.includes(' ' + phrase + ' ');
  const eligible = rule => (!rule.context.length || rule.context.some(contains)) && !rule.exclude.some(contains);
  for (const word of words) {
    for (const rule of index.literal.get(word) || []) {
      if (!contains(rule.phrase) || !eligible(rule)) continue;
      if (!candidates.has(rule.phrase)) candidates.set(rule.phrase, new Set());
      candidates.get(rule.phrase).add(rule.id);
      scoresById.set(rule.id, (scoresById.get(rule.id) || 0) + rule.weight);
    }
  }
  const matches = new Set();
  for (const ids of candidates.values()) {
    const [id] = ids;
    if (ids.size === 1) matches.add(id);
    else {
      const ranked = [...ids].sort((a, b) => scoresById.get(b) - scoresById.get(a));
      if (scoresById.get(ranked[1]) < scoresById.get(ranked[0]) * 0.85) matches.add(ranked[0]);
      else if (ranked.every(candidate => candidate.slice(0, 2) === id.slice(0, 2))) matches.add(id.slice(0, 2) + '.xx');
    }
  }
  const salaryReceived = MARKETS_REVIEW_AUDIENCE_RULES.salaryReceived.test(normalized) &&
    !/\b(?:empleados|proveedores)\b/.test(normalized);
  if (salaryReceived) for (const id of matches) if (id.startsWith('04.')) matches.delete(id);
  const matchedBlocks = new Set([...matches].map(id => id.slice(0, 2)));
  for (const [block, evidence] of MARKETS_REVIEW_BLOCK_PATTERNS) {
    if (!(salaryReceived && block === '04') && (!matchedBlocks.size || ['02', '03', '04', '05'].includes(block)) &&
        !matchedBlocks.has(block) && evidence.test(normalized)) matches.add(block + '.xx');
  }
  // Descriptions are fallback evidence. A literal/block match must not acquire
  // unrelated secondary labels from a weak semantic association.
  if (!matches.size && !candidates.size) {
    const terms = new Map();
    for (const word of marketsReviewRankTerms_(normalized.split(' '))) {
      if (index.semantic.has(word)) terms.set(word, (terms.get(word) || 0) + 1);
    }
    const scores = new Map();
    for (const [word, frequency] of terms) {
      const tf = 1 + Math.log(frequency);
      for (const { row, weight } of index.semantic.get(word) || []) {
        if (!scores.has(row)) scores.set(row, { terms: 0, coverage: 0, rank: 0 });
        const score = scores.get(row);
        score.terms++;
        score.coverage += weight;
        score.rank += tf * weight;
      }
    }
    let best, runner;
    for (const [row, score] of scores) {
      if (score.terms < 3 || score.coverage / row.norm < 0.25 || !eligible(row) ||
          (salaryReceived && row.id.startsWith('04.'))) continue;
      const candidate = { id: row.id, rank: score.rank / Math.sqrt(row.norm) };
      if (!best || candidate.rank > best.rank) { runner = best; best = candidate; }
      else if (!runner || candidate.rank > runner.rank) runner = candidate;
    }
    if (best && (!runner || runner.rank < best.rank * 0.85)) matches.add(best.id);
  }
  return [...matches].sort();
}

// Mantener sincronizada con la versión numerada del manifiesto.
const MARKETS_REVIEW_LIBRARY_VERSION = '5';

function syncMarketsFunctionalCatalog_() {
  const lock = LockService.getUserLock();
  if (!lock.tryLock(1000)) return { deferred: true };
  const properties = PropertiesService.getScriptProperties();
  const started = Date.now();
  const requested = properties.getProperty('MARKETS_FUNCTIONAL_SYNC_REQUEST');
  try {
    const ss = openMarketsSpreadsheet_(), master = SpreadsheetApp.openById(MARKETS_FUNCTIONAL_MASTER);
    const seen = new Set(), rows = [];
    for (const name of MARKETS_FUNCTIONAL_TABS) {
      const source = master.getSheetByName(name);
      if (!source || source.getLastRow() > 1500) throw new Error('Pestaña de catálogo ausente o fuera de límite: ' + name);
      const values = source.getRange(1, 1, source.getLastRow(), 6).getDisplayValues();
      const header = values.findIndex(row => row.includes('ID') && row.includes('Bloque funcional') &&
        row.includes('Funcionalidad/Sub Operativa'));
      if (header < 0) throw new Error('Cabecera de catálogo no válida: ' + name);
      const columns = ['ID', 'Bloque funcional', 'Funcionalidad/Sub Operativa', 'Descripción']
        .map(label => values[header].indexOf(label));
      for (const sourceRow of values.slice(header + 1)) {
        const [id, block, feature, description] = columns.map(column => String(sourceRow[column] || '').trim());
        if (!/^\d{2}\.\d{2}$/.test(id)) continue;
        if (!block || !feature || seen.has(id)) throw new Error('Funcionalidad incompleta o duplicada: ' + id);
        seen.add(id);
        rows.push([id, block, feature, description]);
      }
    }
    if (!rows.length) throw new Error('Catálogo funcional vacío.');
    rows.sort((a, b) => a[0].localeCompare(b[0]));
    const revision = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(rows)));
    const existing = ss.getSheetByName('FUNCTIONAL_CATALOG');
    const changed = !existing || properties.getProperty('MARKETS_FUNCTIONAL_REVISION') !== revision;
    if (changed) {
      const sheet = existing ? requireCurrentSheetContract_(ss, 'FUNCTIONAL_CATALOG', MARKETS_FUNCTIONAL_HEADERS) : ss.insertSheet('FUNCTIONAL_CATALOG');
      const previous = sheet.getLastRow();
      ensureSheetCapacity_(sheet, rows.length + 1, 4);
      sheet.getRange(1, 1, rows.length + 1, 4).setNumberFormat('@')
        .setValues([MARKETS_FUNCTIONAL_HEADERS, ...rows].map(row => row.map(marketsReviewLiteral_)));
      if (previous > rows.length + 1) sheet.getRange(rows.length + 2, 1, previous - rows.length - 1, 4).clearContent();
      sheet.setFrozenRows(1);
      SpreadsheetApp.flush();
      properties.setProperty('MARKETS_FUNCTIONAL_REVISION', revision);
    }
    properties.setProperties({ MARKETS_FUNCTIONAL_SYNCED: new Date().toISOString(),
      MARKETS_FUNCTIONAL_SYNC_STATUS: JSON.stringify({ status: 'Completado', durationMs: Date.now() - started, functions: rows.length, changed }) });
    if (requested && properties.getProperty('MARKETS_FUNCTIONAL_SYNC_REQUEST') === requested) {
      properties.deleteProperty('MARKETS_FUNCTIONAL_SYNC_REQUEST');
    }
    return { changed, functions: rows.length };
  } catch (error) {
    properties.setProperty('MARKETS_FUNCTIONAL_SYNC_STATUS', JSON.stringify({ status: 'Reintento pendiente',
      durationMs: Date.now() - started, error: errorToString_(error).slice(0, 180), retryAt: Date.now() + 3600000 }));
    throw error;
  } finally {
    lock.releaseLock();
  }
}

// Like News Radar: revision-bound checkpoint, reuse translations by original text,
// short quota-aware batches, and leave the original visible until its label is ready.
function advanceMarketsFunctionalCatalog_(allow = { sync: true, translate: true }) {
  const properties = PropertiesService.getScriptProperties();
  const today = Utilities.formatDate(new Date(), MARKETS_CONFIG.timeZone, 'yyyy-MM-dd');
  const sync = safeJsonParse_(properties.getProperty('MARKETS_FUNCTIONAL_SYNC_STATUS')) || {};
  const last = properties.getProperty('MARKETS_FUNCTIONAL_SYNCED');
  if ((properties.getProperty('MARKETS_FUNCTIONAL_SYNC_REQUEST') || !last ||
      Utilities.formatDate(new Date(last), MARKETS_CONFIG.timeZone, 'yyyy-MM-dd') !== today) &&
      !(sync.retryAt > Date.now())) {
    if (!allow.sync) return false;
    try { syncMarketsFunctionalCatalog_(); }
    catch (error) { console.warn('Catálogo funcional: ' + errorToString_(error)); }
    return true;
  }
  const revision = properties.getProperty('MARKETS_FUNCTIONAL_REVISION');
  const previous = safeJsonParse_(properties.getProperty(MARKETS_FUNCTIONAL_JOB));
  if (!allow.translate || !revision || (previous?.revision === revision && (previous.status === 'Completado' || previous.retryAt > Date.now())) ||
      Number(properties.getProperty(MARKETS_TRANSLATION_QUOTA_RETRY_KEY)) > Date.now()) return;
  const lock = LockService.getUserLock();
  if (!lock.tryLock(1000)) return;
  try {
    const started = Date.now();
    const current = safeJsonParse_(properties.getProperty(MARKETS_FUNCTIONAL_JOB));
    if ((current?.revision === revision && (current.status === 'Completado' || current.retryAt > started)) ||
        Number(properties.getProperty(MARKETS_TRANSLATION_QUOTA_RETRY_KEY)) > started ||
        properties.getProperty('MARKETS_FUNCTIONAL_REVISION') !== revision) {
      return false;
    }
    const job = current?.revision === revision ? current : { revision, done: 0, total: 0, day: current?.day, calls: current?.calls || 0 };
    try {
      const ss = openMarketsSpreadsheet_();
      const catalog = requireCurrentSheetContract_(ss, 'FUNCTIONAL_CATALOG', MARKETS_FUNCTIONAL_HEADERS);
      const sourceCount = catalog.getLastRow() - 1;
      const labels = sourceCount > 0 ? catalog.getRange(2, 2, sourceCount, 2).getDisplayValues().flat() : [];
      const originals = [...new Set(labels.filter(Boolean))].sort();
      const languages = ['en', 'tr'];
      job.total = originals.length * languages.length;
      if (job.day !== today) { job.day = today; job.calls = 0; }
      const existing = ss.getSheetByName(MARKETS_FUNCTIONAL_TRANSLATIONS);
      const sheet = existing ? requireCurrentSheetContract_(ss, MARKETS_FUNCTIONAL_TRANSLATIONS, MARKETS_FUNCTIONAL_TRANSLATION_HEADERS)
        : ss.insertSheet(MARKETS_FUNCTIONAL_TRANSLATIONS);
      if (!existing) sheet.getRange(1, 1, 1, 3).setValues([MARKETS_FUNCTIONAL_TRANSLATION_HEADERS]);
      const lastRow = sheet.getLastRow();
      const rows = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, 3).getDisplayValues() : [];
      const known = new Set(rows.map(([lang, original]) => JSON.stringify([lang, original])));
      const batch = [];
      let cursor = Math.max(0, Math.min(job.total, job.done || 0));
      job.done = cursor;
      job.startedAt = new Date(started).toISOString();
      job.runningUntil = started + 6 * 60 * 1000;
      properties.setProperty(MARKETS_FUNCTIONAL_JOB, JSON.stringify(job));
      let failure;
      try {
        while (cursor < job.total && batch.length < 20 && job.calls < 100 && Date.now() - started < 10000) {
          const original = originals[Math.floor(cursor / languages.length)], language = languages[cursor % languages.length];
          if (!known.has(JSON.stringify([language, original]))) {
            job.calls++;
            const translated = String(LanguageApp.translate(original, 'es', language) || '').trim();
            if (!translated) throw new Error('Traducción vacía.');
            batch.push([language, original, translated].map(marketsReviewLiteral_));
          }
          cursor++;
        }
      } catch (error) { failure = error; }
      if (batch.length) {
        ensureSheetCapacity_(sheet, lastRow + batch.length, 3);
        sheet.getRange(lastRow + 1, 1, batch.length, 3).setValues(batch);
        SpreadsheetApp.flush();
        properties.setProperty('MARKETS_FUNCTIONAL_TRANSLATIONS_REVISION', Utilities.getUuid());
      }
      job.done = cursor;
      job.status = cursor === job.total ? 'Completado' : job.calls >= 100 ? 'En pausa por límite diario' : 'Pendiente';
      job.error = '';
      job.retryAt = 0;
      if (failure) throw failure;
    } catch (error) {
      job.status = 'Reintento pendiente';
      job.error = errorToString_(error).slice(0, 180);
      job.retryAt = Date.now() + 3600000;
      if (/quota|cuota|too many times|limit exceeded/i.test(job.error)) {
        properties.setProperty(MARKETS_TRANSLATION_QUOTA_RETRY_KEY, String(job.retryAt));
      }
    } finally {
      delete job.runningUntil;
      job.updatedAt = new Date().toISOString();
      job.durationMs = Date.now() - started;
      properties.setProperty(MARKETS_FUNCTIONAL_JOB, JSON.stringify(job));
    }
  } finally {
    lock.releaseLock();
  }
  return true;
}

function marketsFunctionalJobStatus_() {
  const properties = PropertiesService.getScriptProperties();
  const synced = properties.getProperty('MARKETS_FUNCTIONAL_SYNCED');
  const sync = safeJsonParse_(properties.getProperty('MARKETS_FUNCTIONAL_SYNC_STATUS')) || {};
  const translation = safeJsonParse_(properties.getProperty(MARKETS_FUNCTIONAL_JOB)) || {};
  const requested = properties.getProperty('MARKETS_FUNCTIONAL_SYNC_REQUEST');
  const revision = properties.getProperty('MARKETS_FUNCTIONAL_REVISION');
  const awaitingSync = !revision || Boolean(requested);
  const pendingTranslation = translation.revision !== revision;
  const quotaRetryAt = Number(properties.getProperty(MARKETS_TRANSLATION_QUOTA_RETRY_KEY)) || 0;
  const waitingQuota = quotaRetryAt > Date.now() && translation.status !== 'Completado';
  return [
    { id: 'taxonomy', priority: 6, schedule: 'Comprobación diaria y tras cambios', name: 'Catálogo global de funcionalidades', status: sync.status || (synced ? 'Completado' : 'Sin ejecución registrada'),
      updatedAt: synced, done: sync.functions, total: sync.functions, changed: sync.changed, error: sync.error, retryAt: sync.retryAt, durationMs: sync.durationMs },
    { id: 'taxonomyTranslation', priority: 6, schedule: 'Tras sincronizar el catálogo',
      name: 'Traducción del catálogo funcional', status: awaitingSync ? 'Esperando catálogo' :
        !pendingTranslation && translation.runningUntil > Date.now() ? 'En curso' : waitingQuota ? 'Esperando cuota de traducción' : pendingTranslation ? 'Pendiente' : translation.status || 'Pendiente',
      startedAt: pendingTranslation ? undefined : translation.startedAt,
      updatedAt: pendingTranslation ? undefined : translation.updatedAt, error: pendingTranslation ? undefined : translation.error, retryAt: waitingQuota ? quotaRetryAt : translation.retryAt, durationMs: translation.durationMs,
      done: pendingTranslation ? undefined : translation.done, total: pendingTranslation ? undefined : translation.total }
  ];
}

function marketsFunctionalTranslations_(ss, language) {
  const sheet = language !== 'es' && ss.getSheetByName(MARKETS_FUNCTIONAL_TRANSLATIONS);
  if (!sheet || sheet.getLastRow() < 2) return new Map();
  requireCurrentSheetContract_(ss, MARKETS_FUNCTIONAL_TRANSLATIONS, MARKETS_FUNCTIONAL_TRANSLATION_HEADERS);
  return new Map(sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getDisplayValues()
    .filter(row => row[0] === language).map(([, original, translated]) => [original, translated]));
}

function localizeMarketsReviewTopics_(ss, data, language) {
  if (!Object.keys(data.topics || {}).length) return data;
  const names = marketsFunctionalTranslations_(ss, language || 'es');
  if (!names.size) return data;
  const topics = Object.fromEntries(Object.entries(data.topics).map(([id, name]) => [id, names.get(name) || name]));
  return { ...data, topics, ...(data.deltas ? { deltas: data.deltas.map(row => ({ ...row, label: topics[row.id] || row.label })) } : {}) };
}

function queueMarketsFunctionalCatalogEdit_(event) {
  const range = event?.range;
  if (!range || !MARKETS_FUNCTIONAL_TABS.includes(range.getSheet().getName()) || range.getColumn() > 6) return;
  PropertiesService.getScriptProperties().setProperty('MARKETS_FUNCTIONAL_SYNC_REQUEST', Utilities.getUuid());
}

function setupMarketsReviewInsights() {
  requireMarketsReviewOwner_();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return { deferred: true };
  try {
    const triggers = ScriptApp.getProjectTriggers();
    if (!triggers.some(trigger => trigger.getHandlerFunction() === 'queueMarketsFunctionalCatalogEdit_' &&
        trigger.getTriggerSourceId() === MARKETS_FUNCTIONAL_MASTER)) {
      ScriptApp.newTrigger('queueMarketsFunctionalCatalogEdit_').forSpreadsheet(MARKETS_FUNCTIONAL_MASTER).onEdit().create();
    }
    PropertiesService.getScriptProperties().setProperty('MARKETS_FUNCTIONAL_SYNC_REQUEST', Utilities.getUuid());
    return { queued: true };
  } finally {
    lock.releaseLock();
  }
}

function getMarketsReviewHeatmap(filters) {
  currentMarketsUserEmail_();
  const ss = openMarketsSpreadsheet_();
  const catalog = ss.getSheetByName('FUNCTIONAL_CATALOG');
  const active = marketsFunctionalEngine_(PropertiesService.getScriptProperties());
  if ((!catalog || catalog.getLastRow() < 2) && !active?.pins) return { configured: false, functions: [] };
  const period = /^\d{4}-\d{2}$/.test(filters?.period) ? filters.period : '';
  const country = /^(UNKNOWN|[A-Z]{2})$/.test(filters?.country) ? filters.country : '';
  const platform = ['Android', 'iOS'].includes(filters?.platform) ? filters.platform : '';
  const appName = String(filters?.app || '').slice(0, 150);
  const { audience } = normalizeMarketsReviewFilters_({ audience: filters?.audience });
  const scope = { audience, period, country: country || 'ALL', platform: platform || 'ALL', app: appName, maxRating: 3, includeTopics: true };
  return readMarketsReviewCache_(ss, 'heatmap', scope, {}, apps => {
    const count = (catalog?.getLastRow() || 0) - 1;
    const taxonomy = count > 0 ? catalog.getRange(2, 1, count, 4).getDisplayValues() : [];
    const topics = {};
    const groups = { entities: new Map(), markets: new Map() };
    for (const [id, block, name] of taxonomy) {
      topics[id] = name;
      topics[id.slice(0, 2)] = block;
      topics[id.slice(0, 2) + '.xx'] = block + ' · Sin suboperativa identificada';
    }
    if (active?.pins) {
      for (const [, id, blockId, blockName, name] of marketsFunctionalLabelRows_(ss, active.pins)) {
        if (topics[id] == null) topics[id] = name;
        if (topics[blockId] == null) topics[blockId] = blockName;
        if (topics[blockId + '.xx'] == null) topics[blockId + '.xx'] = blockName + ' · Sin suboperativa identificada';
      }
    }
    if (!Object.keys(topics).length) return { configured: false, functions: [] };
    const rows = queryMarketsReviews_(ss, scope, null, false, apps);
    let classified = 0;
    for (const row of rows) {
      const ids = row.topicIds.filter(id => topics[id]);
      if (ids.length) classified++;
      const categories = new Set(ids.flatMap(id => [id, id.slice(0, 2)]));
      for (const [axis, labels] of [['entities', row.entities], ['markets', row.countries]]) {
        for (const label of labels) {
          const group = groups[axis].get(label) || { label, total: 0, counts: {} };
          group.total++;
          for (const id of categories) group.counts[id] = (group.counts[id] || 0) + 1;
          groups[axis].set(label, group);
        }
      }
    }
    const complaints = rows.length;
    return { configured: true, complaints, classified, topics,
      groups: Object.fromEntries(Object.entries(groups).map(([axis, values]) => [axis, [...values.values()]
        .sort((a, b) => Number(b.label === 'BBVA Empresas') - Number(a.label === 'BBVA Empresas') ||
          b.total - a.total || a.label.localeCompare(b.label))])) };
  });
}

const MARKETS_REVIEW_ENTITY = 'BBVA Empresas';
const MARKETS_REVIEW_SNAPSHOT_SCHEMA = 15;
const MARKETS_REVIEW_SNAPSHOT_POINTER = 'MARKETS_REVIEW_SNAPSHOT_POINTER';
const MARKETS_REVIEW_HELPFUL_MIN = 5;
const MARKETS_REVIEW_PAGE_SIZE = 25;
// The analytical source is independent of UI filters.
const MARKETS_REVIEW_SOURCE_SCHEMA = 1;
const MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER = 'MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER';
const MARKETS_REVIEW_ANALYTICS_SOURCE_PREVIOUS = 'MARKETS_REVIEW_ANALYTICS_SOURCE_PREVIOUS';
const MARKETS_REVIEW_ANALYTICS_SOURCE_RETRY = 'MARKETS_REVIEW_ANALYTICS_SOURCE_RETRY';
const MARKETS_REVIEW_ANALYTICS_SOURCE_REPAIR = 'MARKETS_REVIEW_ANALYTICS_SOURCE_REPAIR';
const MARKETS_REVIEW_SOURCE_PART_CHARS = 4000000;
const MARKETS_REVIEW_SOURCE_READ_CHARS = 32000000;
const MARKETS_REVIEW_SOURCE_READ_PARTS = 24;
const MARKETS_REVIEW_DEFAULT_STALE_SECONDS = 172800; // 48 h, visible as historical data.
const MARKETS_REVIEW_MAX_STALE_SECONDS = 604800; // hard ceiling: 7 days.


function marketsReviewWindow_(filters = {}) {
  const today = Utilities.formatDate(new Date(), MARKETS_CONFIG.timeZone, 'yyyy-MM-dd');
  const earliest = shiftReviewDay_(today, -365);
  const start = filters.start && filters.start > earliest ? filters.start : earliest;
  const end = filters.end && filters.end < today ? filters.end : today;
  const recent = shiftReviewDay_(end, -29);
  return { start, recent: recent < start ? start : recent, end };
}

function marketsAnnualReviewWindow_(window) {
  const annual = marketsReviewWindow_({ end: window.end });
  const start = shiftReviewDay_(annual.end, -364);
  return { start: start > annual.start ? start : annual.start, end: annual.end };
}

function shiftReviewDay_(date, days) {
  return new Date(Date.parse(date + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
}

function marketsDefaultCommentStart_(end) {
  const [year, month] = end.split('-').map(Number);
  return shiftReviewDay_(end, 1 - new Date(Date.UTC(year, month, 0)).getUTCDate());
}

function marketsReviewDigest_(value) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(value)));
}

function marketsReviewCatalogVersion_(catalog) {
  const listings = catalog.filter(app => app.platform === 'Android' || app.platform === 'iOS')
    .map(app => JSON.stringify([app.appKey, app.platform, app.countryCode, app.packageName, app.appId, app.appName, app.isBbva]));
  return marketsReviewDigest_(listings.sort());
}

function marketsFunctionalEngine_(properties) {
  const pointer = typeof properties.getProperty === 'function'
    ? properties.getProperty(MARKETS_REVIEW_SNAPSHOT_POINTER) : properties[MARKETS_REVIEW_SNAPSHOT_POINTER];
  return safeJsonParse_(pointer || 'null')?.engine || null;
}

function marketsReviewVersions_(properties, catalogVersion, engine = marketsFunctionalEngine_(properties), audienceRevision = '') {
  const revisions = engine ? ['MARKETS_REVIEW_GEOGRAPHY_REVISION']
    : ['MARKETS_FUNCTIONAL_ALIASES_REVISION', 'MARKETS_REVIEW_GEOGRAPHY_REVISION', 'MARKETS_FUNCTIONAL_TRANSLATIONS_REVISION'];
  return [properties.MARKETS_REVIEWS_GENERATION || '', properties.MARKETS_FUNCTIONAL_REVISION || '', catalogVersion,
    ...revisions.flatMap(key =>
      properties[key] ? [[key, properties[key]]] : []), ...(engine ? [['MARKETS_FUNCTIONAL_ENGINE', JSON.stringify(engine)]] : []),
    ...(audienceRevision ? [[MARKETS_AUDIENCE_SHEET, audienceRevision]] : [])];
}

function marketsReviewVersionsWithoutAudience_(versions) {
  return versions.filter(value => !Array.isArray(value) || value[0] !== MARKETS_AUDIENCE_SHEET);
}

function marketsReviewSnapshotScope_(operation, filters, window) {
  if (filters.panel) { const { panel, ...scope } = filters; filters = scope; }
  const withoutInference = filters.inferGeography === 'NO';
  const comparesGeography = operation === 'analytics' && (filters.year || filters.analysisMonth);
  if ((withoutInference && !comparesGeography) ||
      filters.audience || filters.platform !== 'ALL' || filters.topic || filters.rating || filters.search || filters.reviewKey ||
      filters.period || filters.sort || Number(filters.page || 0) !== 0) return marketsReviewRequestedScope_(operation, filters, window);
  const language = ['es', 'en', 'tr'].includes(filters.language) ? filters.language : 'es';
  if (operation === 'page') {
    return !filters.year && !filters.analysisMonth && filters.app === 'BBVA Empresas' && !filters.segment && window.start === marketsDefaultCommentStart_(window.end)
      ? ['page', filters.country, language].join(':') : '';
  }
  if (operation !== 'analytics') return '';
  if (filters.year || filters.analysisMonth) {
    if ((filters.year && filters.analysisMonth) || filters.start || filters.end || filters.app ||
        (filters.entity && filters.entity !== MARKETS_REVIEW_ENTITY) ||
        (filters.segment !== 'DETRACTOR' && !(filters.analysisMonth && !filters.segment))) return marketsReviewRequestedScope_(operation, filters, window);
    const scope = ['analytics', filters.country, filters.year || filters.analysisMonth, window.start, window.end];
    if (!filters.segment) scope.push('all-stars');
    if (withoutInference) scope.push('NO');
    return scope.join(':');
  }
  return (!filters.entity || filters.entity === MARKETS_REVIEW_ENTITY) && !filters.app && filters.segment === 'DETRACTOR' && window.start === shiftReviewDay_(window.end, -365)
    ? ['analytics', filters.country].join(':') : '';
}

/** Solo filtros analíticos estructurados; nunca persistir búsquedas ni identidades. */
function marketsReviewRequestedScope_(operation, filters, window) {
  if (filters.panel) { const { panel, ...scope } = filters; filters = scope; }
  if (operation !== 'analytics' || !(filters.year || filters.analysisMonth) ||
      filters.year && filters.analysisMonth) return '';
  const allowed = new Set(['country', 'platform', 'year', 'analysisMonth', 'entity', 'segment', 'audience', 'inferGeography', 'page', 'strictFreshness']);
  if (Object.keys(filters).some(key => !allowed.has(key) && filters[key])) return '';
  const selected = Object.keys(filters).filter(key => filters[key] !== undefined && filters[key] !== '' && key !== 'page' && key !== 'strictFreshness')
    .sort().map(key => [key, filters[key]]);
  return [operation, filters.country, 'requested', marketsReviewDigest_([selected, window.start, window.end, window.recent])].join(':');
}

function marketsReviewRequestedScopes_(properties, now = Date.now()) {
  const raw = typeof properties.getProperty === 'function'
    ? properties.getProperty('MARKETS_REVIEW_REQUESTED_SCOPES') : properties.MARKETS_REVIEW_REQUESTED_SCOPES;
  const entries = safeJsonParse_(raw || '[]');
  return Array.isArray(entries) ? entries.filter(entry => entry.operation === 'analytics' && now - entry.requestedAt >= 0 && now - entry.requestedAt < 21600000).slice(-8) : [];
}

/** Raw source partitions retain their old geography contract. The legacy flag is
 * accepted on read only, so the existing source need not be rebuilt on deployment. */
function marketsReviewHasGeographyAttribution_(manifest) {
  return Boolean(manifest?.hasGeographyAttribution || manifest?.hasNpsAttribution);
}

function marketsReviewSnapshotCapabilitiesMatch_(manifest) {
  return Boolean(manifest?.hasMonthlyBlockCounts && manifest.hasFeaturedReviews &&
    manifest.hasMonthlyReviewMix && (!manifest.files || Boolean(manifest.files.MIX)) && marketsReviewHasGeographyAttribution_(manifest));
}

/** Keep large review payloads outside ScriptProperties. Only their manifest is published there. */
function writeMarketsReviewSnapshot_(properties, manifest, values, isCurrent,
    previousPointer = properties.getProperty(MARKETS_REVIEW_SNAPSHOT_POINTER)) {
  const files = {};
  const shards = new Map();
  for (const [scope, value] of Object.entries(values)) {
    const country = scope.split(':')[1];
    if (!shards.has(country)) shards.set(country, {});
    shards.get(country)[scope] = value;
  }
  let published = false, serializedCharacters = 0, uploadMs = 0, readbackMs = 0;
  const lock = LockService.getUserLock();
  let locked = false;
  try {
    for (const [country, shard] of shards) {
      const text = JSON.stringify(shard);
      serializedCharacters += text.length;
      const blob = Utilities.newBlob(text, 'application/json');
      const filename = 'market-pulse-review-snapshot-' + manifest.end + '-' + country + '.json.gz';
      const uploadStarted = Date.now();
      files[country] = DriveApp.createFile(Utilities.gzip(blob, filename)).getId();
      uploadMs += Date.now() - uploadStarted;
      const readbackStarted = Date.now();
      const readback = readMarketsReviewSnapshotShard_({ files }, country);
      const verified = readback && JSON.stringify(readback) === text;
      readbackMs += Date.now() - readbackStarted;
      if (!verified) {
        throw new Error('No se pudo validar el shard publicado: ' + country);
      }
    }
    locked = lock.tryLock(1000);
    if (!locked) {
      console.log(JSON.stringify({ operation: 'review-publish', reason: 'lock' }));
      return false;
    }
    if (!isCurrent()) {
      console.log(JSON.stringify({ operation: 'review-publish', reason: 'versions-before-commit' }));
      return false;
    }
    // CAS del puntero bajo el mismo lock usado por las escrituras de reseñas.
    if (properties.getProperty(MARKETS_REVIEW_SNAPSHOT_POINTER) !== previousPointer) {
      console.log(JSON.stringify({ operation: 'review-publish', reason: 'pointer-cas' }));
      return false;
    }
    const publishedAt = new Date().toISOString();
    if (previousPointer && !properties.getProperty('MARKETS_REVIEW_SNAPSHOT_REPAIR')) {
      properties.setProperty('MARKETS_REVIEW_SNAPSHOT_PREVIOUS', previousPointer);
    }
    properties.setProperty(MARKETS_REVIEW_SNAPSHOT_POINTER, JSON.stringify({ ...manifest, files, publishedAt }));
    published = true;
    return true;
  } finally {
    if (locked) lock.releaseLock();
    console.log(JSON.stringify({ operation: 'review-publish-drive', published, shards: shards.size,
      serializedCharacters, uploadMs, readbackMs }));
    if (published) {
      try { cleanupMarketsReviewSnapshots_(properties); }
      catch (error) { console.warn('Limpieza diferida de snapshots: ' + errorToString_(error)); }
    }
    // El snapshot anterior sigue disponible para lectores en curso y rollback.
    for (const id of Object.values(published ? {} : files)) {
      try { DriveApp.getFileById(id).setTrashed(true); }
      catch (error) { console.warn('No se pudo retirar una vista anterior de reseñas: ' + errorToString_(error)); }
    }
  }
}

/** GC acotado; 24 horas de gracia protegen builds y lectores en curso. */
function cleanupMarketsReviewSnapshots_(properties, now = Date.now()) {
  const keep = new Set();
  for (const key of [MARKETS_REVIEW_SNAPSHOT_POINTER, 'MARKETS_REVIEW_SNAPSHOT_PREVIOUS',
    MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER, MARKETS_REVIEW_ANALYTICS_SOURCE_PREVIOUS]) {
    const manifest = safeJsonParse_(properties.getProperty(key) || 'null');
    for (const id of Object.values(manifest?.files || {})) keep.add(id);
  }
  for (const key of ['MARKETS_FUNCTIONAL_MIGRATION', MARKETS_FUNCTIONAL_MIGRATION_PREVIOUS]) {
    const migration = safeJsonParse_(properties.getProperty(key) || 'null');
    const rollback = safeJsonParse_(migration?.previousSnapshot || 'null');
    for (const id of Object.values(rollback?.files || {})) keep.add(id);
  }
  const before = new Date(now - 86400000).toISOString();
  const files = DriveApp.searchFiles("trashed = false and title contains 'market-pulse-review-snapshot-' and createdDate < '" + before + "'");
  let visited = 0, removed = 0;
  while (visited++ < 100 && removed < 20 && files.hasNext()) {
    const file = files.next();
    if (/^market-pulse-review-snapshot-\d{4}-\d{2}-\d{2}-(?:ALL|UNKNOWN|MIX|[A-Z]{2}|source-(?:UNKNOWN|[A-Z]{2})-\d{4}-\d+)\.json\.gz$/.test(file.getName()) && !keep.has(file.getId())) {
      file.setTrashed(true); removed++;
    }
  }
}

function readMarketsReviewSnapshotShard_(manifest, country) {
  const id = manifest?.files?.[country];
  if (!id) return null;
  try { return JSON.parse(Utilities.ungzip(DriveApp.getFileById(id).getBlob()).getDataAsString('UTF-8')); }
  catch (error) {
    console.warn('No se pudo leer la vista publicada de reseñas: ' + errorToString_(error));
    return null;
  }
}

/** Ejecución administrativa desde el editor, con auditoría y reintento existentes. */
function publishMarketsReviewSnapshot() {
  requireMarketsReviewOwner_();
  const properties = PropertiesService.getScriptProperties();
  const complete = runMarketsAuxiliaryTask_(properties, { id: 'publish', run: () => publishMarketsReviewSnapshot_().complete,
    request: properties.getProperty('MARKETS_REVIEW_MANUAL:publish'),
    retry: safeJsonParse_(properties.getProperty('MARKETS_REVIEW_AUX_RETRY:publish') || 'null') });
  const manifest = safeJsonParse_(properties.getProperty(MARKETS_REVIEW_SNAPSHOT_POINTER) || 'null');
  const result = { complete, publishedAt: manifest?.publishedAt, count: manifest?.count,
    engine: manifest?.engine?.engine || 'local', status: safeJsonParse_(properties.getProperty('MARKETS_REVIEW_PUBLISH_STATUS') || 'null') };
  console.log(JSON.stringify(result));
  return result;
}

function publishMarketsReviewSnapshot_(force = false) {
  const publicationStarted = Date.now();
  const ss = openMarketsSpreadsheet_();
  const properties = PropertiesService.getScriptProperties();
  const catalog = readAppCatalog_(ss), catalogVersion = marketsReviewCatalogVersion_(catalog);
  const current = properties.getProperties();
  const migration = safeJsonParse_(current.MARKETS_FUNCTIONAL_MIGRATION || 'null');
  const activeEngine = marketsFunctionalEngine_(current);
  const pending = migration?.ready && !migration.complete && activeEngine?.sheet !== migration.sheet ? migration : null;
  const engine = pending ? { engine: 'EDCCatalogClassifier', libraryVersion: pending.libraryVersion || '1', pins: pending.pins, sheet: pending.sheet,
    ...(pending.indexSpreadsheetId ? { indexSpreadsheetId: pending.indexSpreadsheetId } : {}) } : activeEngine;
  const audienceCatalog = marketsAudienceCatalog_(ss);
  const inputVersions = marketsReviewVersions_(current, catalogVersion, activeEngine, audienceCatalog.revision);
  const versions = marketsReviewVersions_(current, catalogVersion, engine, audienceCatalog.revision);
  const stillCurrent = (currentCatalog = catalogVersion) => {
    const latest = properties.getProperties();
    const revision = marketsAudienceCatalog_(ss, true).revision;
    return JSON.stringify(marketsReviewVersions_(latest, currentCatalog, undefined, revision)) === JSON.stringify(inputVersions);
  };
  const deferred = reason => {
    console.log(JSON.stringify({ operation: 'review-publish', reason }));
    return { complete: false, published: 0 };
  };
  if (engine?.libraryVersion && engine.libraryVersion !== MARKETS_REVIEW_LIBRARY_VERSION) return deferred('migration-library');
  if (pending && pending.sourceGeneration !== (current.MARKETS_REVIEW_SOURCE_GENERATION || '')) return deferred('migration-source');
  const requestedScopes = marketsReviewRequestedScopes_(current, Date.now());
  const { end } = marketsReviewWindow_();
  const previousPointer = current[MARKETS_REVIEW_SNAPSHOT_POINTER] ?? null;
  const previous = safeJsonParse_(previousPointer || 'null');
  const baseViewCurrent = !force && !current.MARKETS_REVIEW_SNAPSHOT_REPAIR && previous?.schema === MARKETS_REVIEW_SNAPSHOT_SCHEMA &&
    previous.analyticsSourceVersion === MARKETS_REVIEW_SOURCE_SCHEMA && marketsReviewSnapshotCapabilitiesMatch_(previous) &&
    previous.audienceVersion === MARKETS_REVIEW_AUDIENCE_VERSION && previous.end === end && JSON.stringify(previous.versions) === JSON.stringify(versions);
  const existingSource = safeJsonParse_(current[MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER] || 'null');
  let sourceRepair = current[MARKETS_REVIEW_ANALYTICS_SOURCE_REPAIR];
  const sourceCovers = (source, entry) => (!sourceRepair || source?.publishedAt !== sourceRepair) &&
    marketsReviewSourceCoversRequest_(source, entry, end, versions);
  const needsExact = (entry, source) => !previous?.requestedScopes?.includes(entry.id) && !sourceCovers(source, entry);
  const viewCurrent = baseViewCurrent && !requestedScopes.some(entry => needsExact(entry, existingSource));
  const sourceStart = marketsReviewSourceTargetStart_(existingSource, end, requestedScopes);
  const sourceDue = marketsReviewSourceRefreshDue_(properties, Date.now(), end, versions);
  if (viewCurrent && !sourceDue) return { complete: true, published: previous.count };
  const analyticsWindow = marketsReviewWindow_();
  const annualWindow = marketsAnnualReviewWindow_(analyticsWindow);
  const commentWindow = marketsReviewWindow_({ start: marketsDefaultCommentStart_(end) });
  const topics = marketsReviewTopics_(ss, engine);
  const year = end.slice(0, 4), analysisMonth = end.slice(0, 7);
  const previousMonth = shiftReviewDay_(analysisMonth + '-01', -1).slice(0, 7);
  const previousWindow = marketsReviewAnalyticsWindow_({ analysisMonth: previousMonth }, end);
  const monthWindow = marketsReviewAnalyticsWindow_({ analysisMonth }, end);
  const earliest = [sourceStart, analyticsWindow.start, annualWindow.start, (Number(year) - 1) + '-01-01',
    marketsReviewAnalyticsInputStart_({ analysisMonth }, monthWindow),
    marketsReviewAnalyticsInputStart_({ analysisMonth: previousMonth }, previousWindow),
    ...requestedScopes.map(entry => entry.operation === 'analytics'
      ? (entry.filters.analysisMonth ? entry.window.start : marketsReviewAnalyticsInputStart_(entry.filters, entry.window)) : entry.window.start)].sort()[0];
  const classification = pending ? { library: engine, knownBlocks: new Set([
    ...marketsReviewClassification_(ss).knownBlocks, ...marketsFunctionalLabelRows_(ss, engine.pins).map(row => row[2])
  ]),
    version: marketsReviewDigest_([MARKETS_REVIEW_CLASSIFIER_SCHEMA, MARKETS_REVIEW_AUDIENCE_VERSION, engine.pins]) } : null;
  const queryStarted = Date.now();
  let allRows;
  try {
    allRows = queryMarketsReviews_(ss, { country: 'ALL', platform: 'ALL', includeAudience: true, audienceCatalog,
      ...(pending ? { classificationOverride: classification, migrationIndex: engine } : {}) },
      { ...analyticsWindow, start: earliest }, true, catalog);
  } catch (error) {
    // El estado completado es un cursor, no una prueba de vigencia de cada fila.
    // Si una publicación descubre huecos reales, devolverlos al worker existente.
    // Nunca modificar el cursor del índice activo durante una migración pendiente.
    if (!pending && error.code === 'REVIEW_INDEX_PENDING' && Number.isInteger(error.firstMissingRow) &&
        typeof invalidateMarketsReviewIndexFrom_ === 'function') {
      const lock = LockService.getUserLock();
      if (lock.tryLock(1000)) {
        try {
          if ((properties.getProperty('MARKETS_REVIEW_SOURCE_GENERATION') || '') === (current.MARKETS_REVIEW_SOURCE_GENERATION || '') &&
              JSON.stringify(marketsFunctionalEngine_(properties)) === JSON.stringify(activeEngine)) {
            invalidateMarketsReviewIndexFrom_(properties, error.firstMissingRow);
          }
        } finally { lock.releaseLock(); }
      }
    }
    throw error;
  }
  const queryMs = Date.now() - queryStarted;
  const sourceStillCurrent = () => {
    const latest = properties.getProperties(), revision = marketsAudienceCatalog_(ss, true).revision;
    return end === marketsReviewWindow_().end && JSON.stringify(marketsReviewVersions_(latest,
      marketsReviewCatalogVersion_(readAppCatalog_(ss)), undefined, revision)) === JSON.stringify(versions);
  };
  const publishSource = deadline => {
    if (typeof DriveApp !== 'object' || (!sourceDue && !force)) return false;
    try {
      return advanceMarketsReviewSources_(properties, allRows, topics, sourceStart, end, versions,
        deadline, sourceStillCurrent);
    } catch (error) { console.warn('Fuente analítica diferida: ' + String(error?.message || error)); return false; }
  };
  // Existing views already serve users: resume the independent source checkpoint
  // without recomputing every prebuilt scope. On a cold start, make a bounded
  // attempt before building views so analytics can become available independently.
  if (viewCurrent) {
    publishSource(publicationStarted + 250000);
    return { complete: true, published: previous.count };
  }
  const oldSource = safeJsonParse_(current[MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER] || 'null');
  if (!pending && (!Array.isArray(oldSource?.versions) || JSON.stringify(oldSource.versions.slice(1)) !== JSON.stringify(versions.slice(1)) ||
      !Number.isFinite(Date.parse(oldSource.publishedAt)) || Date.now() - Date.parse(oldSource.publishedAt) > 3600000 * 24 ||
      (sourceDue && requestedScopes.length && (baseViewCurrent || !oldSource.analyticsSources?.complete)))) {
    publishSource(Math.min(publicationStarted + 250000, Date.now() + 45000));
  }
  // A source checkpoint may have satisfied all demanded scopes without rebuilding
  // the already current view. Oversized/older selections still use exact materialization.
  const latestSource = safeJsonParse_(properties.getProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER) || 'null');
  sourceRepair = properties.getProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_REPAIR);
  if (baseViewCurrent && !requestedScopes.some(entry => needsExact(entry, latestSource))) {
    return { complete: true, published: previous.count };
  }
  const viewBuildStarted = Date.now();
  const rows = allRows.filter(row => row.date >= analyticsWindow.start);
  const byCountry = new Map(), commentRows = new Map(), counts = Object.create(null), reassigned = [];
  for (const row of allRows) {
    if (row.countries.length !== 1) continue;
    const [country] = row.countries;
    if (marketsReviewHasAssignedGeography_(row)) reassigned.push(marketsReviewWithoutAssignedGeography_(row));
    if (!byCountry.has(country)) byCountry.set(country, []);
    byCountry.get(country).push(row);
    if (row.date < commentWindow.start || !row.entities.includes(MARKETS_REVIEW_ENTITY)) continue;
    counts[country] = (counts[country] || 0) + 1;
    if (!commentRows.has(country)) commentRows.set(country, []);
    const firstPage = commentRows.get(country);
    if (firstPage.length < MARKETS_REVIEW_PAGE_SIZE) firstPage.push(row);
  }
  const values = {};
  for (const country of ['ALL', ...MARKETS_WEB.countryCodes, 'UNKNOWN']) {
    const history = country === 'ALL' ? allRows : byCountry.get(country) || [];
    const scoped = country === 'ALL' ? rows : history.filter(row => row.date >= analyticsWindow.start);
    if (country !== 'ALL') {
      for (const period of [analysisMonth, previousMonth, 'history']) {
        values['featured:' + country + ':' + period] = ['Android', 'iOS'].flatMap(platform => history.filter(row =>
          row.platform === platform && row.entities.includes(MARKETS_REVIEW_ENTITY) &&
          Number.isInteger(row.helpful) && row.helpful > 0 && (period === 'history' || row.date.startsWith(period + '-')))
          .sort(compareMarketsHelpfulReviews_).slice(0, 3));
      }
    }
    const analytics = summarizeMarketsReviewAnalytics_(scoped, topics, { segment: 'DETRACTOR', entity: MARKETS_REVIEW_ENTITY }, analyticsWindow, annualWindow);
    values['analytics:' + country] = analytics;
    if (country === 'ALL') continue;
    for (const language of ['es', 'en', 'tr']) {
      const page = { page: 0, size: MARKETS_REVIEW_PAGE_SIZE, total: counts[country] || 0, counts, topics, window: commentWindow };
      page.rows = (commentRows.get(country) || []).map(({ translations, replyTranslations, relevance, ...row }) => {
        const translated = translations[language];
        return { ...row, reply: replyTranslations?.[language] || row.reply, text: translated || row.original, translated: Boolean(translated && translated !== row.original) };
      });
      values['page:' + country + ':' + language] = page;
    }
  }
  for (const period of [analysisMonth, previousMonth, 'history']) {
    values['featured:ALL:' + period] = MARKETS_WEB.countryCodes.flatMap(country => values['featured:' + country + ':' + period]);
  }
  if (!stillCurrent()) return deferred('versions-during-build');

  // Materializa los scopes esenciales en Drive. L1 se llena al leer el snapshot;
  // su precalentamiento nunca debe retrasar ni cancelar la publicación.
  for (const country of ['ALL', ...MARKETS_WEB.countryCodes, 'UNKNOWN']) {
    const scoped = country === 'ALL' ? allRows : byCountry.get(country) || [];
    const hasAssigned = country === 'UNKNOWN' ? reassigned.length !== 0 : scoped.some(marketsReviewHasAssignedGeography_);
    const direct = !hasAssigned ? scoped : country === 'ALL' ? scoped.map(marketsReviewWithoutAssignedGeography_)
      : country === 'UNKNOWN' ? scoped.concat(reassigned).sort(compareMarketsReviewRows_)
      : scoped.filter(row => !marketsReviewHasAssignedGeography_(row));
    for (const dateFilter of [{ year }, { analysisMonth }, { analysisMonth: previousMonth }]) {
      const filters = normalizeMarketsReviewFilters_({ country, ...dateFilter, segment: 'DETRACTOR', entity: MARKETS_REVIEW_ENTITY });
      const window = marketsReviewAnalyticsWindow_(filters, end);
      const sourceStart = marketsReviewAnalyticsInputStart_(filters, window);
      const inRange = row => row.date >= sourceStart && row.date <= window.end;
      const compact = rows => filters.year ? compactMarketsReviewAnalyticsRows_(rows, window.end) : rows;
      const rowsForView = compact(scoped.filter(inRange));
      const directRows = hasAssigned ? compact(direct.filter(inRange)) : rowsForView;
      const variants = [filters];
      if (filters.analysisMonth) {
        const { segment, ...allStars } = filters;
        variants.push(allStars);
      }
      for (const selection of variants) {
        const data = buildMarketsReviewAnalytics_(rowsForView, topics, selection, window, true);
        values[marketsReviewSnapshotScope_('analytics', selection, window)] = data;
        const directFilters = { ...selection, inferGeography: 'NO' };
        const directData = hasAssigned ? buildMarketsReviewAnalytics_(directRows, topics, directFilters, window, true) : data;
        values[marketsReviewSnapshotScope_('analytics', directFilters, window)] = directData;
      }
    }
  }
  if (!stillCurrent()) return deferred('versions-during-build');
  for (const entry of requestedScopes) {
    if (Object.hasOwn(values, entry.scope) || sourceCovers(latestSource, entry)) continue;
    const filters = entry.filters, window = entry.window;
    const scoped = (filters.inferGeography === 'NO' ? allRows.map(marketsReviewWithoutAssignedGeography_) : allRows)
      .filter(row => (filters.country === 'ALL' || row.countries[0] === filters.country) &&
        (filters.platform === 'ALL' || row.platform === filters.platform) &&
        (!filters.audience || matchesMarketsReviewAudience_(filters.audience, { relevance: row.relevance })));
    const start = marketsReviewAnalyticsInputStart_(filters, window);
    const input = scoped.filter(row => row.date >= start && row.date <= window.end);
    values[entry.scope] = buildMarketsReviewAnalytics_(filters.year ? compactMarketsReviewAnalyticsRows_(input, window.end) : input,
      topics, filters, window, true);
  }
  // One compact, PII-free shard, from the same verified generation and query.
  values['voice:MIX'] = buildMarketsMonthlyReviewMix_(allRows, earliest, end);
  const count = Object.keys(values).length;
  const buildMs = Date.now() - viewBuildStarted;
  const publishStarted = Date.now();
  const complete = writeMarketsReviewSnapshot_(properties, { end, versions, count, ...(engine ? { engine } : {}),
    audienceVersion: MARKETS_REVIEW_AUDIENCE_VERSION,
    ...(audienceCatalog.revision ? { audienceRevision: audienceCatalog.revision } : {}), requestedScopes: requestedScopes.filter(entry => Object.hasOwn(values, entry.scope)).map(entry => entry.id),
    analyticsSourceVersion: MARKETS_REVIEW_SOURCE_SCHEMA, hasMonthlyBlockCounts: true, hasFeaturedReviews: true,
    hasGeographyAttribution: true, hasMonthlyReviewMix: true, schema: MARKETS_REVIEW_SNAPSHOT_SCHEMA }, values,
    () => end === marketsReviewWindow_().end && stillCurrent(marketsReviewCatalogVersion_(readAppCatalog_(ss))), previousPointer);
  if (complete && current.MARKETS_REVIEW_SNAPSHOT_REPAIR) properties.deleteProperty('MARKETS_REVIEW_SNAPSHOT_REPAIR');
  // The two pointers commit separately. Source failure cannot invalidate a view,
  // and a view failure cannot invalidate a compatible published analytical source.
  if (complete) publishSource(publicationStarted + 250000);
  console.log(JSON.stringify({ operation: 'review-publish', complete, count, end, queryMs, buildMs,
    publishMs: Date.now() - publishStarted }));
  return { complete, published: complete ? count : 0 };
}

function getMarketsReviewPage(filters, snapshotOnly = false) {
  const requestStarted = Date.now();
  currentMarketsUserEmail_();
  filters = normalizeMarketsReviewFilters_(filters);
  if (filters.country === 'ALL') throw new Error('Selecciona una geografía para consultar los comentarios.');
  const ss = openMarketsSpreadsheet_();
  if (!filters.start && !filters.period) {
    const { end } = marketsReviewWindow_(filters);
    filters.start = marketsDefaultCommentStart_(end);
  }
  const window = marketsReviewWindow_(filters);
  if (filters.start && filters.start < window.start) window.start = filters.start;
  const timing = {};
  const page = readMarketsReviewCache_(ss, 'page', filters, window, catalog => {
    // Audience and search use the original text, not the functional classifier.
    // Only a block filter requires verified functional classifications for every match.
    const deferBlocks = !filters.topic;
    const country = filters.audience || filters.topic || filters.search ? filters.country : 'ALL';
    const query = { ...filters, country, deferBlocks, deferFunctional: deferBlocks,
      decoratePage: deferBlocks, interactive: true, deadline: requestStarted + 45000, timing };
    let topics;
    try { topics = marketsReviewTopics_(ss); }
    catch (error) { if (!deferBlocks) throw error; topics = {}; }
    const paging = { ...filters, topics };
    const page = queryMarketsReviews_(ss, query, window, false, catalog, paging);
    if (country !== 'ALL') page.counts[filters.country] = page.total;
    return page;
  }, timing, snapshotOnly === true, true);
  if (!page) return null;
  if (page.reviewPending) return page;
  let localized = page;
  try { localized = localizeMarketsReviewTopics_(ss, page, filters.language); }
  catch (error) { if (filters.topic) throw error; console.warn('Etiquetas localizadas no disponibles: ' + String(error?.message || error)); }
  return { ...localized, timing: { ...timing, durationMs: Date.now() - requestStarted } };
}

/** Descarga la selección completa con los mismos filtros y permisos que Comentarios. */
function getMarketsReviewExport(filters) {
  currentMarketsUserEmail_();
  filters = normalizeMarketsReviewFilters_(filters);
  if (filters.country === 'ALL') throw new Error('Selecciona una geografía para descargar los comentarios.');
  const ss = openMarketsSpreadsheet_();
  const window = marketsReviewWindow_(filters);
  if (filters.start && filters.start < window.start) window.start = filters.start;
  const rows = queryMarketsReviews_(ss, filters, window);
  return localizeMarketsReviewTopics_(ss, { rows, topics: marketsReviewTopics_(ss), window }, filters.language);
}

function normalizeMarketsReviewFilters_(filters) {
  filters = filters || {};
  const country = filters.country || 'ALL', platform = filters.platform || 'ALL';
  if (!/^(ALL|UNKNOWN|[A-Z]{2})$/.test(country) || !['ALL', 'iOS', 'Android', 'Huawei'].includes(platform)) {
    throw new Error('Geografía o plataforma no válidas.');
  }
  for (const value of [filters.start, filters.end]) {
    if (value && (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)) {
      throw new Error('Fecha no válida.');
    }
  }
  if (filters.start && filters.end && filters.start > filters.end) throw new Error('Intervalo no válido.');
  if (filters.year && !/^(?:19|20)\d{2}$/.test(filters.year)) throw new Error('Año no válido.');
  if (filters.analysisMonth && !/^(?:19|20)\d{2}-(0[1-9]|1[0-2])$/.test(filters.analysisMonth)) throw new Error('Mes no válido.');
  if (filters.period && !/^\d{4}-(0[1-9]|1[0-2])$/.test(filters.period)) throw new Error('Mes no válido.');
  if (filters.topic && !/^(general|\d{2})$/.test(filters.topic)) throw new Error('Bloque no válido.');
  if (filters.rating !== undefined && filters.rating !== '' && !/^[1-5]$/.test(filters.rating)) {
    throw new Error('Número de estrellas no válido.');
  }
  if (filters.inferGeography && !['YES', 'NO'].includes(filters.inferGeography)) {
    throw new Error('Inferencia geográfica no válida.');
  }
  if (filters.audience && !['ALL', 'BEI', 'BEI_ONLY', 'BEI_EXTENDED'].includes(filters.audience)) {
    throw new Error('Audiencia no válida.');
  }
  if (filters.sort && !['RECENT', 'HELPFUL'].includes(filters.sort)) throw new Error('Orden no válido.');
  const normalized = { country, platform, page: Math.min(10000, Math.max(0, Math.floor(Number(filters.page) || 0))) };
  for (const key of ['start', 'end', 'year', 'analysisMonth', 'period', 'topic', 'segment', 'app', 'entity', 'reviewKey', 'search']) {
    if (typeof filters[key] === 'string' && filters[key]) normalized[key] = filters[key].slice(0, 200);
  }
  if (filters.inferGeography === 'NO') normalized.inferGeography = 'NO';
  if (filters.audience && filters.audience !== 'ALL') normalized.audience = 'BEI';
  if (filters.rating) normalized.rating = String(filters.rating);
  if (filters.sort === 'HELPFUL') normalized.sort = 'HELPFUL';
  if (filters.strictFreshness === true) normalized.strictFreshness = true;
  if (['es', 'en', 'tr'].includes(filters.language)) normalized.language = filters.language;
  return normalized;
}

function paginateMarketsReviews_(rows, filters, window) {
  const counts = Object.create(null);
  const matching = [];
  for (const row of rows) {
    if (row.countries.length !== 1) continue;
    const [country] = row.countries;
    counts[country] = (counts[country] || 0) + 1;
    if (country === filters.country) matching.push(row);
  }
  const size = MARKETS_REVIEW_PAGE_SIZE;
  const page = Math.min(Math.max(0, Math.ceil(matching.length / size) - 1),
    Math.max(0, Math.trunc(Number(filters.page) || 0)));
  return { page, size, total: matching.length, rows: matching.slice(page * size, (page + 1) * size),
    counts, topics: filters.topics, window };
}

/** Authenticated review analytics. The voice panel is an independent, published-count read. */
function getMarketsReviewAnalytics(filters, snapshotOnly = false) {
  const requestStarted = Date.now();
  currentMarketsUserEmail_();
  const ss = openMarketsSpreadsheet_();
  const panel = filters?.panel;
  filters = normalizeMarketsReviewFilters_(filters);
  if (panel !== undefined) {
    if (!['heatmap', 'indicators', 'monthly', 'voice'].includes(panel) ||
        (['monthly', 'voice'].includes(panel) ? !filters.analysisMonth || filters.year : !filters.year || filters.analysisMonth)) {
      throw new Error('Panel de reseñas no válido.');
    }
    filters.panel = panel;
  }
  const window = marketsReviewAnalyticsWindow_(filters, marketsReviewWindow_().end);
  filters.entity = filters.entity || MARKETS_REVIEW_ENTITY;
  const language = filters.language || 'es';
  delete filters.language;
  const timing = {};
  const timingPanel = filters.panel;
  if (timingPanel) timing.panel = timingPanel;
  if (panel === 'voice') {
    const allowed = new Set(['country', 'platform', 'page', 'analysisMonth', 'entity', 'audience', 'inferGeography', 'strictFreshness', 'panel']);
    if (Object.keys(filters).some(key => !allowed.has(key)) || filters.page || filters.entity === 'ALL' ||
        (filters.country !== 'ALL' && !MARKETS_WEB.countryCodes.includes(filters.country)) || window.recent > window.end) {
      throw new Error('Filtros de distribución de reseñas no válidos.');
    }
    return getMarketsMonthlyReviewMixPanel_(ss, filters, window, timing, snapshotOnly === true);
  }
  // The unpanelled legacy analytics response may still carry the compact mix.
  // Interactive monthly blocks no longer wait for it (or read it twice).
  const legacyMix = Boolean(filters.analysisMonth && !panel);
  const readContext = legacyMix ? {} : null;
  let data = readMarketsReviewCache_(ss, 'analytics', filters, window, (catalog, versions) => {
    const start = marketsReviewAnalyticsInputStart_(filters, window);
    const sourceStart = start;
    const range = { start: sourceStart, end: window.end };
    const query = { country: filters.country, platform: filters.platform, start: sourceStart };
    if (filters.end && filters.end < range.end) query.end = filters.end;
    for (const field of ['period', 'rating', 'topic', 'reviewKey', 'search', 'audience', 'inferGeography']) {
      if (filters[field]) query[field] = filters[field];
    }
    let rows, topics;
    if (filters.panel) {
      timing.source = 'sheet';
      // This fallback is scoped to one panel; it never caches the full corpus.
      // Annual indicators need metadata, not functional classifications.
      const indicators = filters.panel === 'indicators', heatmap = filters.panel === 'heatmap';
      if (heatmap && filters.segment) query.segment = filters.segment;
      rows = queryMarketsReviews_(ss, { ...query, interactive: true, panelLive: true,
        deadline: requestStarted + 45000, ...(indicators ? { deferBlocks: true, deferFunctional: true,
          indicatorStart: window.start } : {}), ...(heatmap ? { blockSummaryOnly: true } : {}), timing }, range, !heatmap, catalog);
      topics = indicators ? {} : marketsReviewTopics_(ss);
    } else {
      const key = marketsReviewAnalyticsSourceKey_(ss, query, range, versions);
      ({ rows, topics } = readMarketsWebCache_(key, () => {
        timing.source = 'sheet';
        const rows = queryMarketsReviews_(ss, { ...query, interactive: true, timing }, range, true, catalog);
        return { rows: filters.analysisMonth ? rows : compactMarketsReviewAnalyticsRows_(rows, range.end), topics: marketsReviewTopics_(ss) };
      }, 12));
    }
    timing.source = timing.source || 'cache';
    const aggregateStarted = Date.now();
    const result = buildMarketsReviewAnalytics_(rows.filter(row => row.date >= start), topics, filters, window, true);
    timing.aggregateMs = Date.now() - aggregateStarted;
    timing.input = rows.length;
    return result;
  }, timing, snapshotOnly === true, true, readContext);
  if (!data) return null;
  const reviewMix = legacyMix ? readMarketsMonthlyReviewMix_(ss, filters, window, timing, snapshotOnly === true, readContext.properties) : null;
  if (data.reviewPending) return legacyMix ? { ...data, reviewMix } : data;
  // The exact published view can still be reused, but do not send unrelated panels.
  if (panel === 'heatmap') data = { window: data.window, topics: data.topics, entities: data.entities,
    total: data.total, leadingBlock: data.leadingBlock, entityOptions: data.entityOptions, examples: [], annual: null };
  if (panel === 'indicators') data = { window: data.window, topics: data.topics, annual: data.annual,
    entityOptions: data.entityOptions, examples: [] };
  // Project only current count fields from a compatible historical view. This
  // also prevents removed balance metrics from leaking through older snapshots.
  const fields = ['window', 'topics', 'entities', 'total', 'leadingBlock', 'entityOptions', 'examples', 'annual', 'deltas', 'recentTotal', 'observedReviewCountByVolumeKey'];
  data = Object.fromEntries(fields.filter(key => Object.hasOwn(data, key)).map(key => [key, data[key]]));
  if (Array.isArray(data.deltas)) data.deltas = data.deltas.map(row => ({ id: row.id, label: row.label,
    total: row.total, promoters: row.promoters, detractors: row.detractors, neutral: row.total - row.promoters - row.detractors,
    weight: row.weight, ...(row.assignedGeography === undefined ? {} : { assignedGeography: row.assignedGeography })
  })).sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
  function localizeReview({ translations, replyTranslations, relevance, ...review }) {
    const translated = translations?.[language];
    return { ...review, reply: replyTranslations?.[language] || review.reply, text: translated || review.original, translated: Boolean(translated && translated !== review.original) };
  }
  return {
    ...localizeMarketsReviewTopics_(ss, data, language),
    ...(legacyMix ? { reviewMix } : {}),
    timing: { ...timing, durationMs: Date.now() - requestStarted },
    examples: data.examples.map(({ block, review }) => ({ block, review: localizeReview(review) })),
    annual: data.annual ? { ...data.annual, topHelpful: data.annual.topHelpful.map(localizeReview),
      topAuthors: data.annual.topAuthors.map(({ reviews, ...author }) => ({ ...author, reviews: (reviews || []).map(localizeReview) })) } : null
  };
}

function marketsReviewAnalyticsWindow_(filters, today) {
  const window = marketsReviewWindow_(filters);
  if (filters.year) {
    window.start = filters.year + '-01-01';
    window.end = [today, filters.year + '-12-31'].sort()[0];
    window.recent = window.start;
  }
  if (filters.analysisMonth) {
    const start = filters.analysisMonth + '-01';
    const [year, month] = filters.analysisMonth.split('-').map(Number);
    window.recent = start;
    window.end = [today, shiftReviewDay_(new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10), -1)].sort()[0];
    window.start = new Date(Date.UTC(year, month - 6, 1)).toISOString().slice(0, 10);
  }
  return window;
}

function marketsReviewAnalyticsInputStart_(filters, window) {
  if (filters.panel === 'heatmap') return window.start;
  if (filters.year) return (Number(filters.year) - 1) + '-01-01';
  if (filters.analysisMonth) return window.recent;
  return [marketsAnnualReviewWindow_(window).start, window.start].sort()[0];
}

function buildMarketsReviewAnalytics_(rows, topics, filters, window, viewOnly = false) {
  const annual = filters.year ? { start: window.start, end: window.end } : marketsAnnualReviewWindow_(window);
  if (filters.panel === 'indicators') {
    const entity = filters.entity || MARKETS_REVIEW_ENTITY;
    const summary = summarizeAnnualMarketsReviews_(rows, entity, annual, true);
    const prior = rows.filter(row => row.date.startsWith(String(Number(filters.year) - 1) + '-'));
    summary.previousTotal = prior.length ? prior.filter(row => entity === 'ALL' || row.entities.includes(entity)).length : null;
    return { window, topics, annual: summary, examples: [], entityOptions: [...new Set(rows
      .filter(row => row.date >= window.start && row.date <= window.end).flatMap(row => row.entities))].sort() };
  }
  if (filters.panel === 'heatmap') {
    // No annual metadata or example selection is needed for the matrix.
    return summarizeMarketsReviewAnalytics_(rows, topics, filters, window, annual, true);
  }
  const monthlyOnly = viewOnly && Boolean(filters.analysisMonth);
  const input = monthlyOnly ? rows.filter(row => row.date >= window.recent) : rows;
  const result = summarizeMarketsReviewAnalytics_(input, topics, filters, window, annual, monthlyOnly);
  if (filters.analysisMonth && filters.country !== 'ALL' && filters.country !== 'UNKNOWN') {
    // Captured comments after query filters, never a denominator for total store ratings.
    result.observedReviewCountByVolumeKey = {};
    for (const row of rows) {
      if (row.platform !== 'Android' || row.countries?.[0] !== filters.country ||
          row.date.slice(0, 7) !== filters.analysisMonth || !row.volumeKey ||
          (filters.entity !== 'ALL' && !row.entities.includes(filters.entity))) continue;
      const counts = result.observedReviewCountByVolumeKey;
      counts[row.volumeKey] = (counts[row.volumeKey] || 0) + 1;
    }
  }
  if (filters.year) {
    const previousYear = String(Number(filters.year) - 1);
    const priorRows = rows.filter(row => row.date.startsWith(previousYear + '-'));
    result.annual.previousTotal = priorRows.length ? priorRows.filter(row => filters.entity === 'ALL' || row.entities.includes(filters.entity)).length : null;
  }
  return result;
}

/** Keep full records for examples, helpful reviews and recent cards of leading authors. */
function compactMarketsReviewAnalyticsRows_(rows, end) {
  const examplesStart = shiftReviewDay_(end, -30);
  const authorGroups = new Map();
  for (const row of rows) {
    if (!row.author?.trim()) continue;
    for (const entity of ['ALL', ...row.entities]) {
      const key = JSON.stringify([row.date.slice(0, 4), entity]);
      if (!authorGroups.has(key)) authorGroups.set(key, new Map());
      countMarketsReviewAuthor_(authorGroups.get(key), row);
    }
  }
  const authorSamples = new Set();
  for (const authors of authorGroups.values()) {
    for (const { reviews } of topMarketsReviewAuthors_(authors)) {
      for (const review of reviews) authorSamples.add(review);
    }
  }
  return rows.map(row => {
    if (authorSamples.has(row) || row.date >= examplesStart || (Number.isInteger(row.helpful) && row.helpful >= MARKETS_REVIEW_HELPFUL_MIN)) return row;
    return { date: row.date, rating: row.rating, entities: row.entities, blocks: row.blocks,
      author: row.author, reply: row.reply?.trim() ? '1' : '', countries: row.countries,
      ...(marketsReviewHasAssignedGeography_(row) ? { attributionMethod: row.attributionMethod } : {}),
      ...(row.platform === 'Android' && row.volumeKey ? { volumeKey: row.volumeKey, platform: row.platform } : {}) };
  });
}

function marketsReviewAnalyticsSourceKey_(ss, query, range, versions) {
  return marketsReviewCacheKey_(ss, 'analytics-source-compact', query, range, versions);
}

function marketsReviewCacheKey_(ss, operation, filters, window, versions) {
  const scope = Object.keys(filters).sort().map(key => [key, filters[key]]);
  const hasAttribution = operation === 'analytics-source-compact' || (operation === 'analytics' && filters.analysisMonth);
  const parts = ['review', MARKETS_REVIEW_SNAPSHOT_SCHEMA, MARKETS_REVIEW_AUDIENCE_VERSION, operation,
    ss.getId(), window.start, window.end, versions, scope];
  if (hasAttribution) parts.push('geography-attribution-v1');
  if (operation === 'analytics' || operation === 'analytics-source-v1') parts.push('block-counts-v2');
  if (operation === 'page') parts.push('scoped-evidence-v3');
  return 'market-review:' + marketsReviewDigest_(parts);
}

/** Never substitute a different selected calendar month/year. Explicit strict queries stay exact. */
function marketsReviewEffectiveWindow_(snapshot, operation, filters, window) {
  if (filters.strictFreshness || !snapshot?.end || !window.end || snapshot.end >= window.end) return window;
  const period = filters.analysisMonth || filters.year;
  if (!period || operation !== 'analytics' || !snapshot.end.startsWith(period) ||
      snapshot.end < (window.recent || window.start)) return window;
  return { ...window, end: snapshot.end };
}

function marketsReviewStaleMaxSeconds_(value) {
  const configured = value == null || value === '' ? NaN : Number(value);
  return Number.isFinite(configured) && configured >= 0
    ? Math.min(configured, MARKETS_REVIEW_MAX_STALE_SECONDS) : MARKETS_REVIEW_DEFAULT_STALE_SECONDS;
}

function marketsReviewSourceCurrent_(manifest, end, versions, start) {
  return manifest?.schema === MARKETS_REVIEW_SNAPSHOT_SCHEMA && manifest.analyticsSources?.schema === MARKETS_REVIEW_SOURCE_SCHEMA &&
    manifest.analyticsSources.complete === true && manifest.end === end && manifest.analyticsSources.start <= start &&
    JSON.stringify(manifest.versions) === JSON.stringify(versions);
}

/** Keep the standard two calendar years, expand to three only on demand,
 * and retain already published historical coverage inside that hard horizon. */
function marketsReviewSourceTargetStart_(source, end, requests) {
  const year = Number(end.slice(0, 4)), minimum = (year - 2) + '-01-01';
  const starts = [(year - 1) + '-01-01'];
  const existing = source?.analyticsSources?.start;
  if (/^\d{4}-\d{2}-\d{2}$/.test(existing || '') && existing <= end && source.end >= minimum) {
    starts.push([existing.slice(0, 4) + '-01-01', minimum].sort().at(-1));
  }
  for (const entry of requests) {
    if (!entry.filters || !entry.window) continue;
    const start = entry.operation === 'analytics' ? marketsReviewAnalyticsInputStart_(entry.filters, entry.window) : entry.window.start;
    if (start && start >= minimum && start <= end && entry.window.end <= end) starts.push(start.slice(0, 4) + '-01-01');
  }
  return starts.sort()[0];
}

function marketsReviewSourceRefreshDue_(properties, now, end, versions) {
  const source = safeJsonParse_(properties.getProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER) || 'null');
  const retry = safeJsonParse_(properties.getProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_RETRY) || 'null');
  const start = marketsReviewSourceTargetStart_(source, end, marketsReviewRequestedScopes_(properties, now));
  const repair = source?.publishedAt && properties.getProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_REPAIR) === source.publishedAt;
  return (repair || !marketsReviewSourceCurrent_(source, end, versions, start)) &&
    (!retry || retry.end !== end || retry.start !== start || retry.revisions !== JSON.stringify(versions) || retry.next <= now);
}

function advanceMarketsReviewSources_(properties, rows, topics, start, end, versions, deadline, isCurrent) {
  const before = safeJsonParse_(properties.getProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER) || 'null');
  const previousRetry = safeJsonParse_(properties.getProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_RETRY) || 'null');
  const diagnostic = {};
  const complete = publishMarketsReviewSources_(properties, rows, topics, start, end, versions, deadline, isCurrent, diagnostic);
  if (complete) properties.deleteProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_RETRY);
  else {
    const after = safeJsonParse_(properties.getProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER) || 'null');
    const progress = Boolean(after && before?.publishedAt !== after.publishedAt) || JSON.stringify(before?.versions) !== JSON.stringify(after?.versions) ||
      Object.keys(after?.analyticsSources?.partitions || {}).length > Object.keys(before?.analyticsSources?.partitions || {}).length;
    const sameRetry = previousRetry?.end === end && previousRetry?.start === start && previousRetry?.revisions === JSON.stringify(versions);
    const failures = progress ? 0 : (sameRetry ? previousRetry.failures || 0 : 0) + 1;
    properties.setProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_RETRY, JSON.stringify({ start, end, generation: versions[0], revisions: JSON.stringify(versions), failures,
      next: Date.now() + (progress ? 1 : failures >= 3 ? 360 : 15) * 60000,
      attemptedAt: new Date().toISOString(), lastProgressAt: progress ? new Date().toISOString() : sameRetry ? previousRetry?.lastProgressAt || null : null,
      reason: diagnostic.reason || (progress ? 'partial' : 'no-progress'), failedPartitions: diagnostic.failedPartitions || 0 }));
  }
  return complete;
}

/** An independent, resumable read model. No mixing of generations inside a query.
 *  Every nonempty partition is verified in Drive before publication; [] proves
 *  an empty partition. A deadline, CAS and a separate last-complete pointer
 *  protect both the existing views and previous reusable sources.
 */
function publishMarketsReviewSources_(properties, rows, topics, start, end, versions, deadline, isCurrent, diagnostic = {}) {
  const pointer = properties.getProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER);
  const previous = safeJsonParse_(pointer || 'null');
  const countries = [...MARKETS_WEB.countryCodes, 'UNKNOWN'];
  const groups = new Map();
  // Keep at most three calendar years in the reusable model. Older periods
  // use the existing exact, background materialization path.
  const lastYear = Number(end.slice(0, 4)), firstYear = Math.max(lastYear - 2, Number(start.slice(0, 4)));
  start = [start, firstYear + '-01-01'].sort().at(-1);
  const repair = previous?.publishedAt && properties.getProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_REPAIR) === previous.publishedAt;
  if (!repair && marketsReviewSourceCurrent_(previous, end, versions, start)) return true;
  if (Date.now() >= deadline || !isCurrent()) { diagnostic.reason = "deadline-or-revision"; return false; }
  const resume = !repair && previous?.analyticsSources?.schema === MARKETS_REVIEW_SOURCE_SCHEMA && previous.end === end &&
    previous.analyticsSources.start === start && JSON.stringify(previous.versions) === JSON.stringify(versions);
  const manifest = { schema: MARKETS_REVIEW_SNAPSHOT_SCHEMA, end, versions, audienceVersion: MARKETS_REVIEW_AUDIENCE_VERSION,
    hasGeographyAttribution: true,
    publishedAt: resume ? previous.publishedAt : new Date().toISOString() };
  for (const country of countries) for (let year = lastYear; year >= firstYear; year--) groups.set(country + ':' + year, []);
  for (const row of rows) {
    const group = groups.get(row.countries?.[0] + ':' + row.date.slice(0, 4));
    if (group) group.push(row);
  }
  const files = resume ? { ...previous.files } : {};
  const partitions = resume ? { ...previous.analyticsSources.partitions } : {};
  const initialPartitions = Object.keys(partitions).length, created = new Set();
  const sourceStarted = Date.now();
  let committed = false, written = 0, reused = 0, characters = 0;
  const reusable = !repair && previous?.analyticsSources?.schema === MARKETS_REVIEW_SOURCE_SCHEMA &&
    Array.isArray(previous.versions) && JSON.stringify(previous.versions.slice(1)) === JSON.stringify(versions.slice(1));
  const discard = id => { try { DriveApp.getFileById(id).setTrashed(true); } catch (_) {} };
  try {
    // Prioritize complete coverage for the oldest pending structured selections, then current-year coverage.
    // A country/year partition is reusable across entities, sentiments and audiences; do not materialize every combination.
    const priority = new Map();
    for (const entry of marketsReviewRequestedScopes_(properties, Date.now())) {
      if (!entry.filters || !entry.window) continue;
      const from = entry.operation === 'analytics' ? marketsReviewAnalyticsInputStart_(entry.filters, entry.window) : entry.window.start;
      if (!from || from < start || entry.window.end > end) continue;
      const selected = entry.filters.country === 'ALL' || (entry.filters.country === 'UNKNOWN' && entry.filters.inferGeography === 'NO')
        ? countries : [entry.filters.country];
      for (const country of selected) for (let year = Math.max(firstYear, Number(from?.slice(0, 4))); year <= Math.min(lastYear, Number(entry.window.end?.slice(0, 4))); year++) {
        const key = country + ':' + year;
        if (groups.has(key) && !priority.has(key)) priority.set(key, entry.requestedAt);
      }
    }
    const ordered = [...groups].sort(([a], [b]) => (priority.get(a) ?? Infinity) - (priority.get(b) ?? Infinity) || b.slice(-4).localeCompare(a.slice(-4)) || a.localeCompare(b));
    for (const [partition, group] of ordered) {
      if (Date.now() >= deadline) break;
      if (Object.hasOwn(partitions, partition)) continue;
      const [country, year] = partition.split(':');
      const names = [], bounds = [];
      let part = [], size = 2, first = '', last = '', totalChars = 0;
      const flush = () => {
        if (!part.length) return;
        const payload = '[' + part.join(',') + ']';
        if (Date.now() >= deadline || payload.length > MARKETS_REVIEW_SOURCE_PART_CHARS + 100 ||
            bounds.length >= MARKETS_REVIEW_SOURCE_READ_PARTS || Object.keys(files).length >= 60) throw new Error('presupuesto de publicación');
        const key = 'source-' + country + '-' + year + '-' + bounds.length;
        const descriptor = [first, last, payload.length, part.length];
        // Closed years can receive late edits, translations or backfills. Reuse
        // only a byte-for-byte verified payload, never the year alone.
        const oldId = previous?.files?.[key];
        const oldBounds = previous?.analyticsSources?.partitions?.[partition]?.[bounds.length];
        const eligible = reusable && oldId && (Number(year) < lastYear || previous.end === end) &&
          JSON.stringify(oldBounds) === JSON.stringify(descriptor);
        const identical = eligible && JSON.stringify(readMarketsReviewSnapshotShard_(previous, key)) === payload;
        let id;
        if (identical) { id = oldId; reused++; }
        else {
          if (Date.now() >= deadline) throw new Error('presupuesto de publicación');
          const name = 'market-pulse-review-snapshot-' + end + '-' + key + '.json.gz';
          id = DriveApp.createFile(Utilities.gzip(Utilities.newBlob(payload, 'application/json'), name)).getId();
          created.add(id); written++;
        }
        files[key] = id; names.push(key);
        if (!identical) {
          const readback = readMarketsReviewSnapshotShard_({ files }, key);
          if (!Array.isArray(readback) || JSON.stringify(readback) !== payload) throw new Error('verificación de fuente');
        }
        bounds.push(descriptor);
        totalChars += payload.length;
        part = []; size = 2; first = ''; last = '';
      };
      try {
        // Ordered chunks permit one-month queries to avoid unrelated data.
        group.sort(compareMarketsReviewRows_);
        for (const row of group) {
          // text/translated are reconstructed by the localized RPC. Keep
          // original evidence and only genuinely different translations.
          const { text, translated, translations, replyTranslations, ...record } = row;
          if (translations) record.translations = Object.fromEntries(Object.entries(translations)
            .filter(([, value]) => value && value !== row.original));
          if (replyTranslations) record.replyTranslations = Object.fromEntries(Object.entries(replyTranslations)
            .filter(([, value]) => value && value !== row.reply));
          const raw = JSON.stringify(record);
          if (part.length && size + raw.length + 1 > MARKETS_REVIEW_SOURCE_PART_CHARS) flush();
          if (!last) last = row.date;
          first = row.date;
          part.push(raw); size += raw.length + 1;
        }
        flush();
        partitions[partition] = bounds;
        const candidate = JSON.stringify({ ...manifest, files, analyticsSources: {
          schema: MARKETS_REVIEW_SOURCE_SCHEMA, start, end, countries, partitions, topics, complete: false } });
        if (Utilities.newBlob(candidate).getBytes().length > 8500) throw new Error('presupuesto de manifiesto');
        characters += totalChars;
      } catch (error) {
        delete partitions[partition];
        for (const key of names) {
          if (created.has(files[key])) { discard(files[key]); created.delete(files[key]); }
          delete files[key];
        }
        diagnostic.failedPartitions = (diagnostic.failedPartitions || 0) + 1;
        diagnostic.reason = /presupuesto de manifiesto/.test(String(error?.message)) ? 'manifest-budget' :
          /presupuesto de publicación/.test(String(error?.message)) ? (Date.now() >= deadline ? 'deadline' : 'partition-budget') : 'drive-or-verification';
        console.warn('Partición analítica diferida ' + partition + ': ' + String(error?.message || error));
      }
    }
    const completed = Object.keys(partitions).length === groups.size;
    if (Object.keys(partitions).length === initialPartitions) {
      if (!diagnostic.reason) diagnostic.reason = 'no-progress';
      return false;
    }
    const next = JSON.stringify({ ...manifest, files,
      analyticsSources: { schema: MARKETS_REVIEW_SOURCE_SCHEMA, start, end, countries, partitions, topics, complete: completed } });
    // Independent ScriptProperties value: no extra bytes in the legacy pointer
    // or in the classifier migration/rollback metadata.
    if (Utilities.newBlob(next).getBytes().length > 8500) { diagnostic.reason = 'manifest-budget'; return false; }
    const lock = LockService.getUserLock();
    if (!lock.tryLock(1000)) { diagnostic.reason = 'commit-lock'; return false; }
    try {
      if (properties.getProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER) !== pointer || !isCurrent()) { diagnostic.reason = 'revision-or-pointer'; return false; }
      if (!resume && pointer && ((!repair && previous?.analyticsSources?.complete) || !properties.getProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_PREVIOUS))) {
        properties.setProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_PREVIOUS, pointer);
      }
      properties.setProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER, next);
      committed = true;
      if (repair && properties.getProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_REPAIR) === previous.publishedAt) {
        properties.deleteProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_REPAIR);
      }
    } finally { lock.releaseLock(); }
    return completed;
  } finally {
    if (!committed) for (const id of created) discard(id);
    console.log(JSON.stringify({ operation: 'review-source-publish', committed, partitions: Object.keys(partitions).length,
      parts: written, reusedParts: reused, characters, durationMs: Date.now() - sourceStarted }));
  }
}

/** Resolve only fully covered partitions. Missing/corrupt data is never an empty sample. */
function marketsReviewSourcePlan_(snapshot, operation, filters, window) {
  const source = snapshot?.analyticsSources;
  if (source?.schema !== MARKETS_REVIEW_SOURCE_SCHEMA || !source.partitions || !Array.isArray(source.countries) ||
      !source.topics || source.end !== snapshot.end) return null;
  const start = operation === 'analytics' ? marketsReviewAnalyticsInputStart_(filters, window) : window.start;
  if (!start || !window.end || start < source.start || window.end > source.end || start > window.end) return null;
  const countries = filters.country === 'ALL' || (filters.country === 'UNKNOWN' && filters.inferGeography === 'NO')
    ? source.countries : [filters.country];
  const parts = [];
  let size = 0;
  for (const country of countries) {
    if (!source.countries.includes(country)) return null;
    for (let year = Number(start.slice(0, 4)); year <= Number(window.end.slice(0, 4)); year++) {
      const info = source.partitions[country + ':' + year];
      if (!Array.isArray(info)) return null; // [] is a verified empty partition.
      for (const [index, bounds] of info.entries()) {
        if (!Array.isArray(bounds) || bounds.length !== 4) return null;
        const [first, last, chars, count] = bounds;
        if (typeof first !== 'string' || typeof last !== 'string' || !first.startsWith(year + '-') || !last.startsWith(year + '-') ||
            first > last || !Number.isInteger(chars) || chars < 2 || chars > MARKETS_REVIEW_SOURCE_PART_CHARS + 100 ||
            !Number.isInteger(count) || count < 1) return null;
        if (last < start || first > window.end) continue;
        size += chars;
        if (size > MARKETS_REVIEW_SOURCE_READ_CHARS || parts.length >= MARKETS_REVIEW_SOURCE_READ_PARTS) return null;
        const key = 'source-' + country + '-' + year + '-' + index;
        if (!snapshot.files?.[key]) return null;
        parts.push({ key, country, first, last, count });
      }
    }
  }
  return { start, parts, size };
}

/** A current verified source is sufficient; do not materialize every UI combination. */
function marketsReviewSourceCoversRequest_(source, entry, end, versions) {
  return Boolean(source?.schema === MARKETS_REVIEW_SNAPSHOT_SCHEMA && source.end === end &&
    source.audienceVersion === MARKETS_REVIEW_AUDIENCE_VERSION && marketsReviewHasGeographyAttribution_(source) &&
    JSON.stringify(source.versions) === JSON.stringify(versions) && entry?.filters && entry?.window &&
    marketsReviewSourcePlan_(source, entry.operation, entry.filters, entry.window));
}

function queueMarketsReviewSourceRepair_(snapshot, fileKey) {
  const properties = PropertiesService.getScriptProperties(), lock = LockService.getScriptLock();
  if (!lock.tryLock(100)) return false;
  try {
    const live = safeJsonParse_(properties.getProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER) || 'null');
    if (!live || live.publishedAt !== snapshot.publishedAt || live.files?.[fileKey] !== snapshot.files?.[fileKey]) return false;
    if (properties.getProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_REPAIR) !== live.publishedAt) {
      properties.setProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_REPAIR, live.publishedAt);
      properties.deleteProperty(MARKETS_REVIEW_ANALYTICS_SOURCE_RETRY);
    }
    if (!properties.getProperty('MARKETS_REVIEW_MANUAL:publish')) properties.setProperty('MARKETS_REVIEW_MANUAL:publish', String(Date.now()));
    return true;
  } finally { lock.releaseLock(); }
}

function marketsReviewPageCanUseSource_(filters) {
  return Boolean(filters.audience && filters.country !== 'ALL' && filters.country !== 'UNKNOWN' &&
    !filters.topic && !filters.search && !filters.reviewKey && !filters.year && !filters.analysisMonth);
}

function readMarketsReviewSources_(ss, operation, filters, window, properties, versions, timing, attempts, pointers, cacheOnly, freshOnly = false) {
  // Only structured scopes are supported; never persist or approximate free text.
  const pageSource = operation === 'page' && marketsReviewPageCanUseSource_(filters);
  if (!pageSource && !marketsReviewRequestedScope_(operation, filters, window)) return undefined;
  for (const pointer of pointers) {
    const snapshot = safeJsonParse_(properties[pointer] || 'null');
    if (!snapshot?.analyticsSources) continue;
    const effective = marketsReviewEffectiveWindow_(snapshot, operation, filters, window);
    const diagnostic = { pointer, source: 'analytics-source', end: snapshot.end };
    attempts.push(diagnostic);
    // Facts are reusable, but taxonomy, geography, relevance and catalog
    // revisions must match. Source generation may be stale only within policy.
    const state = marketsReviewSnapshotState_(snapshot, 'analytics', filters, effective, versions, properties,
      Date.now(), diagnostic, pointer === MARKETS_REVIEW_ANALYTICS_SOURCE_PREVIOUS);
    if (!state || (freshOnly && state.freshness !== 'fresh')) continue;
    const plan = marketsReviewSourcePlan_(snapshot, operation, filters, effective);
    if (!plan) { diagnostic.reason = 'source-coverage-or-budget'; continue; }
    const key = marketsReviewCacheKey_(ss, operation + '-source-v1', filters, effective,
      [snapshot.versions, snapshot.publishedAt, plan.parts.map(part => snapshot.files[part.key])]);
    let cacheSource = 'L1';
    const value = readMarketsWebCache_(key, () => {
      if (cacheOnly) return undefined;
      const started = Date.now(), rows = [];
      const invalid = (descriptor, reason) => {
        diagnostic.reason = reason;
        if (pointer === MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER) timing.sourceRepairQueued = tryQueueMarketsReviewRefresh_(() => queueMarketsReviewSourceRepair_(snapshot, descriptor.key));
        return undefined;
      };
      for (const descriptor of plan.parts) {
        const part = readMarketsReviewSnapshotShard_(snapshot, descriptor.key);
        if (!Array.isArray(part) || part.length !== descriptor.count) return invalid(descriptor, 'source-shard-unavailable');
        for (let row of part) {
          if (!row || row.countries?.length !== 1 || row.countries[0] !== descriptor.country ||
              typeof row.date !== 'string' || row.date < descriptor.first || row.date > descriptor.last ||
              !Array.isArray(row.entities) || !Array.isArray(row.blocks) || !Number.isInteger(row.rating) || row.rating < 1 || row.rating > 5) {
            return invalid(descriptor, 'source-shard-invalid');
          }
          if (row.date < plan.start || row.date > effective.end || (filters.platform !== 'ALL' && row.platform !== filters.platform)) continue;
          if (filters.inferGeography === 'NO') row = marketsReviewWithoutAssignedGeography_(row);
          if (filters.country !== 'ALL' && row.countries[0] !== filters.country) continue;
          if (pageSource) {
            // A compact/legacy analytical row cannot prove a comment-page match.
            // Never treat missing evidence or metadata as an empty page.
            if (!row.key || typeof row.original !== 'string' || typeof row.relevance !== 'string' || !Array.isArray(row.listings)) {
              diagnostic.reason = 'source-page-contract'; return undefined;
            }
            if (filters.period && !row.date.startsWith(filters.period)) continue;
            if (filters.rating && row.rating !== Number(filters.rating)) continue;
            const segment = MARKETS_DEFAULT_REVIEW_SEGMENTS.find(group => group.id === filters.segment);
            if (filters.segment && !segment) throw new Error('Segmento de comentarios desconocido.');
            if (segment && !segment.stars.includes(row.rating)) continue;
            if (filters.app) {
              const listings = row.listings.filter(listing => listing.entity === filters.app);
              if (!listings.length) continue;
              row = { ...row, listings, entities: [...new Set(listings.map(listing => listing.entity))], app: listings[0].app };
            }
          }
          if (filters.audience && !matchesMarketsReviewAudience_(filters.audience, { relevance: row.relevance })) continue;
          rows.push(row);
        }
      }
      timing.readMs = Date.now() - started;
      timing.input = rows.length;
      timing.sourceParts = plan.parts.length;
      const aggregateStarted = Date.now();
      // Stable ordering matches the live index query and keeps example tie-breaks deterministic.
      rows.sort(pageSource && filters.sort === 'HELPFUL' ? compareMarketsHelpfulReviews_ : compareMarketsReviewRows_);
      let result;
      if (pageSource) {
        result = paginateMarketsReviews_(rows, { ...filters, topics: snapshot.analyticsSources.topics }, effective);
        result.counts[filters.country] = result.total;
        const language = filters.language || 'es';
        result.rows = result.rows.map(({ translations, replyTranslations, relevance, ...row }) => ({ ...row,
          text: translations?.[language] || row.original, translated: Boolean(translations?.[language] && translations[language] !== row.original),
          reply: replyTranslations?.[language] || row.reply }));
      } else result = buildMarketsReviewAnalytics_(rows, snapshot.analyticsSources.topics, filters, effective, true);
      timing.aggregateMs = Date.now() - aggregateStarted;
      cacheSource = 'analytic-source';
      return result;
    }, operation === 'analytics' || pageSource ? 6 : 2, timing, !cacheOnly);
    if (value === undefined) continue;
    Object.assign(timing, state, { source: cacheSource === 'L1' ? 'cache' : 'snapshot', cacheSource });
    if (state.refreshDue && !cacheOnly) timing.refreshQueued = tryQueueMarketsReviewRefresh_(() => queueMarketsReviewSnapshotRefresh_(undefined, undefined, operation, false));
    return value;
  }
  return undefined;
}

function marketsReviewPendingError_(message) {
  return Object.assign(new Error(message), { code: 'REVIEW_SNAPSHOT_PENDING' });
}

function readMarketsReviewCache_(ss, operation, filters, window, builder, timing = {}, snapshotOnly = false, allowPending = false, readContext = null) {
  const started = Date.now();
  const properties = PropertiesService.getScriptProperties().getProperties();
  if (readContext) readContext.properties = properties;
  const catalog = readAppCatalog_(ss);
  const catalogVersion = marketsReviewCatalogVersion_(catalog);
  const usesAudience = operation === 'analytics' || operation === 'analytics-source-compact' || Boolean(filters.audience);
  const audienceRevision = usesAudience ? marketsAudienceCatalog_(ss).revision : '';
  const versions = marketsReviewVersions_(properties, catalogVersion, undefined, audienceRevision);
  // Opaque compatibility signature lets the UI withdraw formerly valid stale data
  // when classification/audience/geography contracts change during revalidation.
  timing.reviewContract = marketsReviewDigest_([operation, versions.slice(1)]);
  const snapshotScope = marketsReviewSnapshotScope_(operation, filters, window);
  const maxParts = operation === 'analytics' || operation === 'page' ? 6 : 1;
  const attempts = [];
  const log = () => {
    timing.durationMs = Date.now() - started;
    console.log(JSON.stringify({ operation: 'review-' + operation, ...timing, snapshotScope, attempts }));
  };
  const pointers = [MARKETS_REVIEW_SNAPSHOT_POINTER, 'MARKETS_REVIEW_SNAPSHOT_PREVIOUS'];
  const sourcePointers = [MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER, MARKETS_REVIEW_ANALYTICS_SOURCE_PREVIOUS];
  const trySources = (selected, freshOnly = false) => {
    if ((operation !== 'analytics' && !(operation === 'page' && marketsReviewPageCanUseSource_(filters))) ||
        !selected.some(key => safeJsonParse_(properties[key] || 'null')?.analyticsSources)) return undefined;
    return readMarketsReviewSources_(ss, operation, filters, window, properties, versions,
      timing, attempts, selected, snapshotOnly, freshOnly);
  };
  let repair = false, currentSourceTried = false;
  if (snapshotScope) for (const pointer of pointers) {
    // Prefer today's reusable source to an older precomputed response.
    if (pointer !== MARKETS_REVIEW_SNAPSHOT_POINTER) {
      currentSourceTried = true;
      const derived = trySources([sourcePointers[0]]);
      if (derived !== undefined) { log(); return derived; }
    }
    const snapshot = safeJsonParse_(properties[pointer] || 'null');
    const diagnostic = { pointer, end: snapshot?.end, publishedAt: snapshot?.publishedAt,
      flags: snapshot && { attribution: marketsReviewHasGeographyAttribution_(snapshot), blockCounts: snapshot.hasMonthlyBlockCounts },
      shards: Object.keys(snapshot?.files || {}).length };
    attempts.push(diagnostic);
    const isPrevious = pointer !== MARKETS_REVIEW_SNAPSHOT_POINTER;
    const effectiveWindow = marketsReviewEffectiveWindow_(snapshot, operation, filters, window);
    const effectiveScope = marketsReviewSnapshotScope_(operation, filters, effectiveWindow);
    if (!effectiveScope) continue;
    const state = marketsReviewSnapshotState_(snapshot, operation, filters, effectiveWindow, versions, properties, Date.now(), diagnostic, isPrevious);
    if (!state) continue;
    if (state.freshness === 'stale' && !currentSourceTried) {
      const fresh = trySources([sourcePointers[0]], true);
      if (fresh !== undefined) { log(); return fresh; }
    }
    const key = marketsReviewCacheKey_(ss, operation, filters, effectiveWindow,
      [snapshot.versions, snapshot.end, snapshot.publishedAt, snapshot.files?.[filters.country]]);
    let source = 'L1';
    const value = readMarketsWebCache_(key, () => {
      const readStarted = Date.now();
      const shard = readMarketsReviewSnapshotShard_(snapshot, filters.country);
      diagnostic.driveMs = Date.now() - readStarted;
      const entry = shard?.[effectiveScope];
      const coversWindow = operation !== 'analytics' || (entry?.window?.start === effectiveWindow.start && entry?.window?.end === effectiveWindow.end);
      if (!entry || !coversWindow) {
        diagnostic.reason = !shard ? 'shard-unavailable' : !entry ? 'scope-unavailable' : 'scope-coverage';
        const requestId = marketsReviewRequestedScope_(operation, filters, effectiveWindow);
        if (!isPrevious && (!shard || !requestId || snapshot.requestedScopes?.includes(requestId))) repair = true;
        return undefined;
      }
      source = 'snapshot';
      return entry;
    }, maxParts, timing);
    if (value === undefined) continue;
    if (!snapshotOnly && (state.refreshDue || isPrevious)) {
      timing.refreshQueued = tryQueueMarketsReviewRefresh_(() => isPrevious && effectiveWindow.end === window.end
        ? queueMarketsReviewSnapshotRefresh_(filters, window, operation, repair)
        : queueMarketsReviewSnapshotRefresh_(undefined, undefined, operation, false));
    }
    Object.assign(timing, state, { source: source === 'L1' ? 'cache' : 'snapshot',
      cacheSource: source === 'L1' ? source : 'snapshot ' + state.freshness });
    log();
    return value;
  }
  // Exact view misses do not require a new whole-market publication: aggregate
  // only the immutable country/year partitions needed by the selected view.
  const derived = trySources(currentSourceTried ? [sourcePointers[1]] : sourcePointers);
  if (derived !== undefined) { log(); return derived; }
  const pending = (shared = false, reason = 'publication') => {
    if (snapshotOnly) return null;
    if (!allowPending || filters.strictFreshness) throw marketsReviewPendingError_('La vista de reseñas se está publicando. Reintenta en unos minutos.');
    timing.source = 'pending'; timing.freshness = 'pending';
    const core = safeJsonParse_(properties['MARKETS_REVIEW_AUX_RETRY:publish'] || 'null');
    const source = safeJsonParse_(properties[MARKETS_REVIEW_ANALYTICS_SOURCE_RETRY] || 'null');
    const future = [Number(core?.next), Number(source?.next)].filter(next => next > Date.now());
    const next = future.length ? Math.min(...future) : 0;
    const retryAfterMs = shared ? 5000 : Math.max(30000, Math.min(300000, next - Date.now()));
    log();
    return { reviewPending: true, retryAfterMs, pendingReason: shared ? 'shared-build' : reason, timing: { ...timing } };
  };
  // A cold derived calculation is already running (possibly for another user).
  // We tried all compatible fallbacks first: never start a second sheet scan.
  if (timing.sharedBuildPending && !snapshotOnly) return pending(true);
  const key = marketsReviewCacheKey_(ss, operation, filters, window, versions);
  let source = 'cache', value;
  try { value = readMarketsWebCache_(key, () => {
    source = 'sheet';
    // The generic API retains the published-view contract. Explicit UI panels
    // may use a bounded territorial live read; global and strict reads do not.
    const panelLive = operation === 'analytics' && Boolean(filters.panel) &&
      filters.country !== 'ALL' && !filters.strictFreshness;
    if (!snapshotOnly && !panelLive && operation === 'analytics' &&
        (ss.getSheetByName('MARKET_REVIEWS')?.getLastRow() || 0) > 251) {
      timing.refreshQueued = Boolean(snapshotScope && tryQueueMarketsReviewRefresh_(() => queueMarketsReviewSnapshotRefresh_(filters, window, operation, repair)));
      log();
      if (!snapshotScope) throw new Error('La consulta de reseñas supera el límite interactivo. Reduce los filtros.');
      throw marketsReviewPendingError_('La vista de reseñas se está publicando. Reintenta en unos minutos.');
    }
    if (snapshotOnly) return undefined;
    const built = builder(catalog, versions);
    const after = PropertiesService.getScriptProperties().getProperties();
    const currentCatalog = marketsReviewCatalogVersion_(readAppCatalog_(ss));
    const afterRevision = usesAudience ? marketsAudienceCatalog_(ss, true).revision : '';
    const afterVersions = marketsReviewVersions_(after, currentCatalog, undefined, afterRevision);
    if (JSON.stringify(afterVersions) !== JSON.stringify(versions)) {
      throw marketsReviewPendingError_('Las reseñas cambiaron durante la consulta. Reintenta la selección.');
    }
    if (panelLive || operation === 'page') Object.assign(timing, { freshness: 'fresh', asOf: window.end });
    return built;
  }, maxParts, timing, !snapshotOnly); }
  catch (error) {
    if (error.code === 'REVIEW_INDEX_PENDING' && !snapshotOnly && !filters.strictFreshness) {
      timing.refreshQueued = tryQueueMarketsReviewRefresh_(() => queueMarketsReviewSnapshotRefresh_(filters, window, operation, false));
      return pending(false, 'classification');
    }
    if (error.code === 'REVIEW_READ_BUDGET') {
      timing.refreshQueued = tryQueueMarketsReviewRefresh_(() => queueMarketsReviewSnapshotRefresh_(filters, window, operation, false));
      return pending(false, 'read-budget');
    }
    if (error.code !== 'REVIEW_SNAPSHOT_PENDING') throw error;
    if (!snapshotOnly && timing.refreshQueued === undefined) {
      timing.refreshQueued = tryQueueMarketsReviewRefresh_(() => queueMarketsReviewSnapshotRefresh_(filters, window, operation, repair));
    }
    return pending();
  }
  if (value === undefined && timing.sharedBuildPending && !snapshotOnly) return pending(true);
  timing.source = timing.source || source;
  log();
  if (value === undefined) return null;
  return value;
}

/** Best-effort scheduling must not mask an available compatible result. */
function tryQueueMarketsReviewRefresh_(queue) {
  try { return Boolean(queue()); }
  catch (error) { console.warn('No se pudo solicitar la actualización de reseñas: ' + String(error?.message || error)); return false; }
}

/** Solicitud deduplicada al supervisor existente: sin triggers ni trabajo en RPC. */
function queueMarketsReviewSnapshotRefresh_(filters, window, operation = 'analytics', repair = false) {
  // Never open Sheets under this short lock.
  if (!['analytics', 'page', 'heatmap'].includes(operation)) return false;
  if (filters?.panel) { const { panel, ...scope } = filters; filters = scope; }
  const properties = PropertiesService.getScriptProperties();
  const key = 'MARKETS_REVIEW_MANUAL:publish';
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(100)) return false;
  try {
    const scope = filters && window && marketsReviewSnapshotScope_(operation, filters, window);
    const id = filters && window && marketsReviewRequestedScope_(operation, filters, window);
    if (scope && id) {
      const requests = marketsReviewRequestedScopes_(properties, Date.now());
      if (!requests.some(entry => entry.id === id)) {
        requests.push({ id, scope, operation, filters, window, requestedAt: Date.now() });
        properties.setProperty('MARKETS_REVIEW_REQUESTED_SCOPES', JSON.stringify(requests.slice(-8)));
      }
    }
    if (repair) properties.setProperty('MARKETS_REVIEW_SNAPSHOT_REPAIR', '1');
    if (!properties.getProperty(key)) properties.setProperty(key, String(Date.now()));
    return true;
  } finally { lock.releaseLock(); }
}

/** La TTL física de L1 no determina la vigencia de una publicación. */
function marketsReviewSnapshotState_(snapshot, operation, filters, window, versions, properties, now = Date.now(), diagnostic = {}, isPrevious = false) {
  const reject = reason => { diagnostic.reason = reason; return null; };
  if (!snapshot) return reject('missing');
  if (snapshot.schema !== MARKETS_REVIEW_SNAPSHOT_SCHEMA) return reject('schema');
  if (operation === 'analytics' && !filters.year && !snapshot.analyticsSources && !snapshot.hasMonthlyBlockCounts && !snapshot.hasAllSentimentGaps) return reject('block-counts');
  if ((filters.analysisMonth || filters.inferGeography === 'NO') && !marketsReviewHasGeographyAttribution_(snapshot)) return reject('attribution');
  if ((filters.audience || operation === 'analytics') && snapshot.audienceVersion !== MARKETS_REVIEW_AUDIENCE_VERSION) return reject('audience');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.end) || snapshot.end < window.end) return reject('date-coverage');
  const published = snapshot.versions;
  if (!Array.isArray(published)) return reject('versions');
  const scopedVersions = !filters.audience && operation !== 'analytics' ? marketsReviewVersionsWithoutAudience_(published) : published;
  if (JSON.stringify(scopedVersions.slice(1)) !== JSON.stringify(versions.slice(1))) return reject('versions');
  const today = marketsReviewWindow_().end;
  const sameVersion = JSON.stringify(scopedVersions) === JSON.stringify(versions);
  const exactWindow = operation === 'analytics' && (filters.analysisMonth || filters.year);
  if (!isPrevious && snapshot.end === today && (exactWindow || snapshot.end === window.end) && sameVersion) {
    return { freshness: 'fresh', publishedAt: snapshot.publishedAt || null, asOf: snapshot.end,
      ageSeconds: snapshot.publishedAt ? Math.max(0, (now - Date.parse(snapshot.publishedAt)) / 1000) : null, refreshDue: false };
  }
  // Límite operativo explícito y configurable. Un contrato/revisión diferente
  // nunca es stale compatible; sin publishedAt verificable tampoco se admite.
  const maxAge = marketsReviewStaleMaxSeconds_(properties.MARKETS_REVIEW_STALE_MAX_SECONDS);
  const ageSeconds = (now - Date.parse(snapshot.publishedAt)) / 1000;
  if (filters.strictFreshness) return reject('strict-freshness');
  if (!Number.isFinite(ageSeconds) || ageSeconds < 0 || ageSeconds > maxAge) return reject('age');
  // Las ventanas exactas del análisis mensual/anual no cambian al cruzar el día.
  // Las páginas móviles del día anterior se consideran un scope distinto.
  if (snapshot.end !== today && !(exactWindow && window.end <= snapshot.end)) return reject('date');
  return { freshness: 'stale', publishedAt: snapshot.publishedAt, asOf: snapshot.end, ageSeconds, staleMaxSeconds: maxAge, refreshDue: true };
}

function advanceMarketsReviewGeneration_(properties, sourceChanged = false) {
  try {
    const generation = String(Math.max(Date.now(), Number(properties.getProperty('MARKETS_REVIEWS_GENERATION') || 0) + 1));
    properties.setProperty('MARKETS_REVIEWS_GENERATION', generation);
    if (sourceChanged) properties.setProperty('MARKETS_REVIEW_SOURCE_GENERATION', generation);
  }
  catch (error) { console.warn('No se pudo invalidar la caché de reseñas. ' + error.message); }
}

function marketsReviewTopics_(ss, engine) {
  const catalog = ss.getSheetByName('FUNCTIONAL_CATALOG');
  const topics = { general: 'Generalista' };
  if (catalog && catalog.getLastRow() > 1) {
    for (const [id, label] of catalog.getRange(2, 1, catalog.getLastRow() - 1, 2).getDisplayValues()) {
      if (/^\d{2}\./.test(id) && label) topics[id.slice(0, 2)] = label;
    }
  }
  if (engine === undefined && typeof PropertiesService === 'object') {
    engine = marketsFunctionalEngine_(PropertiesService.getScriptProperties());
  }
  if (engine?.pins) {
    for (const [, , blockId, blockName] of marketsFunctionalLabelRows_(ss, engine.pins)) {
      if (topics[blockId] == null) topics[blockId] = blockName;
    }
  }
  return topics;
}

function marketsReviewNet_(rating) {
  return MARKETS_DEFAULT_REVIEW_SEGMENTS[2].stars.includes(rating) ? 1
    : MARKETS_DEFAULT_REVIEW_SEGMENTS[0].stars.includes(rating) ? -1 : 0;
}

function countMarketsReviewSentiment_(point, row) {
  point.total++;
  const score = marketsReviewNet_(row.rating);
  point.promoters += Number(score === 1);
  point.detractors += Number(score === -1);
}

function marketsReviewHasAssignedGeography_(row) {
  return row.attributionMethod === 'review_evidence_inferred' || row.attributionMethod === 'review_evidence_validated';
}

function marketsReviewWithoutAssignedGeography_(row) {
  if (!marketsReviewHasAssignedGeography_(row)) return row;
  return { ...row, countries: ['UNKNOWN'], confidence: 'unknown',
    attributionMethod: row.storefronts?.length > 1 ? 'multi_storefront_ambiguous' : 'no_evidence' };
}

/** Captured reviews, not the stores' cumulative rating counters. The publisher
 * already deduplicates reviews by store identity and resolves their geography.
 * Store only aggregated counts: no text, authors, review identifiers or URLs.
 */
function buildMarketsMonthlyReviewMix_(rows, start, end) {
  const groups = new Map(), platforms = new Set(['iOS', 'Android', 'Huawei']);
  const countries = new Set(MARKETS_WEB.countryCodes);
  for (const row of rows) {
    const country = row.countries?.length === 1 ? row.countries[0] : '';
    if (!countries.has(country) || !platforms.has(row.platform) ||
        !Number.isInteger(row.rating) || row.rating < 1 || row.rating > 5 ||
        typeof row.date !== 'string' || row.date < start || row.date > end) continue;
    // Use the canonical entity names of the published review model. For a
    // multi-country shared listing, do not attach a different country's app.
    const knownEntities = [...new Set(row.entities || [])];
    const localEntities = (row.listings || []).filter(listing => listing.country === country).map(listing => listing.entity);
    const entities = localEntities.length ? localEntities :
      (!row.listings?.length || (marketsReviewHasAssignedGeography_(row) && knownEntities.length === 1)) ? knownEntities : [];
    const month = row.date.slice(0, 7);
    const bei = Number(matchesMarketsReviewAudience_('BEI', row));
    const inferred = Number(marketsReviewHasAssignedGeography_(row));
    const segment = marketsReviewNet_(row.rating);
    for (const entity of new Set(entities)) {
      if (typeof entity !== 'string' || !entity) continue;
      const dimensions = [country, row.platform, entity, month, bei, inferred];
      const key = JSON.stringify(dimensions);
      let point = groups.get(key);
      if (!point) { point = [...dimensions, 0, 0, 0]; groups.set(key, point); }
      point[segment === 1 ? 6 : segment === 0 ? 7 : 8]++;
    }
  }
  return { schema: 1, start, end, groups: [...groups.values()] };
}

/** Round each segment's actual share independently. Counts are exact; rounded
 * percentages need not sum to 100. All three segments use these shares. */
function marketsMonthlyReviewMixPercentages_(counts) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  return total ? counts.map(count => Math.round(100 * count / total)) : null;
}

function selectMarketsMonthlyReviewMix_(mix, filters, window) {
  if (mix?.schema !== 1 || !Array.isArray(mix.groups) || !/^\d{4}-\d{2}-\d{2}$/.test(mix.start || '') ||
      !/^\d{4}-\d{2}-\d{2}$/.test(mix.end || '') || mix.start > mix.end) return null;
  const points = new Map();
  const startMonth = window.start.slice(0, 7), endMonth = filters.analysisMonth;
  for (const group of mix.groups) {
    if (!Array.isArray(group) || group.length !== 9) return null;
    const [country, platform, entity, month, bei, inferred, promoters, neutral, detractors] = group;
    if (![0, 1].includes(bei) || ![0, 1].includes(inferred) ||
        ![promoters, neutral, detractors].every(n => Number.isSafeInteger(n) && n >= 0)) return null;
    if (entity !== filters.entity || (filters.country !== 'ALL' && country !== filters.country) ||
        (filters.platform !== 'ALL' && platform !== filters.platform) || (filters.audience && !bei) ||
        (filters.inferGeography === 'NO' && inferred) || month < startMonth || month > endMonth ||
        month + '-01' < mix.start || month > mix.end.slice(0, 7)) continue;
    const key = JSON.stringify([country, platform, month]);
    let point = points.get(key);
    if (!point) { point = { country, platform, month, promoters: 0, neutral: 0, detractors: 0 }; points.set(key, point); }
    point.promoters += promoters; point.neutral += neutral; point.detractors += detractors;
  }
  return [...points.values()].flatMap(point => {
    const counts = [point.promoters, point.neutral, point.detractors];
    const total = counts.reduce((sum, count) => sum + count, 0);
    const percentages = marketsMonthlyReviewMixPercentages_(counts);
    return percentages ? [{ ...point, total, percentages }] : [];
  });
}

/** Read only the small published shard; the cache identity is tied to its
 * immutable publication, shared by all filters and both monthly read paths.
 * Unavailable/corrupt mix never blocks ratings or the other review panels.
 */
function readMarketsMonthlyReviewMix_(ss, filters, window, timing, snapshotOnly = false, properties = null) {
  if (!properties || !timing.reviewContract || !filters.analysisMonth || !filters.entity || filters.entity === 'ALL' || filters.country === 'UNKNOWN') return null;
  try {
    const today = marketsReviewWindow_().end;
    for (const pointer of [MARKETS_REVIEW_SNAPSHOT_POINTER, 'MARKETS_REVIEW_SNAPSHOT_PREVIOUS']) {
      const snapshot = safeJsonParse_(properties[pointer] || 'null');
      if (!snapshot?.hasMonthlyReviewMix || !snapshot.files?.MIX ||
          snapshot.schema !== MARKETS_REVIEW_SNAPSHOT_SCHEMA || snapshot.audienceVersion !== MARKETS_REVIEW_AUDIENCE_VERSION ||
          !Array.isArray(snapshot.versions) || !/^\d{4}-\d{2}-\d{2}$/.test(snapshot.end) || snapshot.end > today || snapshot.end < window.start ||
          timing.reviewContract !== marketsReviewDigest_(['analytics', snapshot.versions.slice(1)])) continue;
      const fresh = pointer === MARKETS_REVIEW_SNAPSHOT_POINTER && snapshot.end === today &&
        snapshot.versions[0] === (properties.MARKETS_REVIEWS_GENERATION || '');
      const age = (Date.now() - Date.parse(snapshot.publishedAt)) / 1000;
      const maxAge = marketsReviewStaleMaxSeconds_(properties.MARKETS_REVIEW_STALE_MAX_SECONDS);
      if (!Number.isFinite(age) || age < 0 || (!fresh && (filters.strictFreshness || age > maxAge))) continue;
      const key = 'market-review-mix:' + marketsReviewDigest_([ss.getId(), snapshot.publishedAt, snapshot.files.MIX]);
      let fromCache = true;
      const mixTiming = {};
      const mix = readMarketsWebCache_(key, () => {
        fromCache = false;
        const value = readMarketsReviewSnapshotShard_(snapshot, 'MIX')?.['voice:MIX'];
        return value?.schema === 1 && value.end === snapshot.end && Array.isArray(value.groups) ? value : undefined;
      }, 6, mixTiming, true);
      if (!mix) {
        if (mixTiming.sharedBuildPending) timing.mixBuildPending = true;
        if (!snapshotOnly && !mixTiming.sharedBuildPending && pointer === MARKETS_REVIEW_SNAPSHOT_POINTER) tryQueueMarketsReviewRefresh_(() => queueMarketsReviewSnapshotRefresh_(undefined, undefined, 'analytics', true));
        continue;
      }
      const points = selectMarketsMonthlyReviewMix_(mix, filters, window);
      if (points === null) {
        if (!snapshotOnly && pointer === MARKETS_REVIEW_SNAPSHOT_POINTER) tryQueueMarketsReviewRefresh_(() => queueMarketsReviewSnapshotRefresh_(undefined, undefined, 'analytics', true));
        continue;
      }
      if (mix.start > window.end) continue;
      const partial = mix.start > window.start;
      if (partial && (filters.strictFreshness || age > maxAge)) continue;
      return { asOf: snapshot.end, start: mix.start, publishedAt: snapshot.publishedAt, freshness: fresh && !partial ? 'fresh' : 'stale', partial, ageSeconds: age, staleMaxSeconds: maxAge, points,
        cacheSource: fromCache ? 'L1' : 'snapshot' };
    }
  } catch (error) { console.warn('Distribución de reseñas no disponible: ' + String(error?.message || error)); }
  return null;
}

/** Recover the compact distribution from already verified analytical partitions
 * when a deployment/publication has not yet produced MIX. Only one generation
 * is used; missing partitions never become zero counts. The source covers the
 * historical window independently of whether the selected month has reviews.
 * No Sheet scan, taxonomy classification or new persistent materialization.
 */
function readMarketsMonthlyReviewMixFromSources_(ss, filters, window, timing, snapshotOnly, properties) {
  const today = marketsReviewWindow_().end, now = Date.now();
  const maxAge = marketsReviewStaleMaxSeconds_(properties.MARKETS_REVIEW_STALE_MAX_SECONDS);
  // Shared cold-read budget across both pointers and all countries/years.
  // Cache hits do not consume it; never make the idle prewarm read raw shards.
  const budget = { chars: 8000000, parts: 8, deadline: now + 10000 };
  const countries = filters.country === 'ALL' ? MARKETS_WEB.countryCodes : [filters.country];
  for (const pointer of [MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER, MARKETS_REVIEW_ANALYTICS_SOURCE_PREVIOUS]) {
    const snapshot = safeJsonParse_(properties[pointer] || 'null');
    const source = snapshot?.analyticsSources;
    if (!source || snapshot.schema !== MARKETS_REVIEW_SNAPSHOT_SCHEMA ||
        source.schema !== MARKETS_REVIEW_SOURCE_SCHEMA || !marketsReviewHasGeographyAttribution_(snapshot) ||
        snapshot.audienceVersion !== MARKETS_REVIEW_AUDIENCE_VERSION || !Array.isArray(snapshot.versions) ||
        timing.reviewContract !== marketsReviewDigest_(['analytics', snapshot.versions.slice(1)]) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(snapshot.end || '') || snapshot.end > today ||
        !/^\d{4}-\d{2}-\d{2}$/.test(source.start || '') || source.end !== snapshot.end ||
        properties[MARKETS_REVIEW_ANALYTICS_SOURCE_REPAIR] === snapshot.publishedAt) continue;
    const fresh = pointer === MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER && snapshot.end === today &&
      snapshot.versions[0] === (properties.MARKETS_REVIEWS_GENERATION || '');
    const age = (now - Date.parse(snapshot.publishedAt)) / 1000;
    if (!Number.isFinite(age) || age < 0 || (!fresh && (filters.strictFreshness || age > maxAge))) continue;
    // Unlike functional analytics, a snapshot ending before the first day of
    // the selected month can still prove all preceding closed months.
    const end = [window.end, snapshot.end].sort()[0];
    const firstFullMonth = source.start.endsWith('-01') ? source.start :
      new Date(Date.UTC(Number(source.start.slice(0, 4)), Number(source.start.slice(5, 7)), 1)).toISOString().slice(0, 10);
    const start = [window.start, firstFullMonth].sort().at(-1);
    if (start > end) continue;
    const points = [];
    const covered = [];
    let partial = start > window.start, readFromSource = false;
    for (const country of countries) for (let year = Number(start.slice(0, 4)); year <= Number(end.slice(0, 4)); year++) {
      const range = { start: [start, year + '-01-01'].sort().at(-1), end: [end, year + '-12-31'].sort()[0] };
      // Voice needs the full six-month window, not analyticsInputStart (recent).
      const plan = marketsReviewSourcePlan_(snapshot, 'voice', { country }, range);
      if (!plan) { partial = true; continue; }
      const key = 'market-review-mix-source-v1:' + marketsReviewDigest_([ss.getId(), snapshot.publishedAt,
        country, range.start, range.end, plan.parts.map(part => snapshot.files[part.key])]);
      const mixTiming = {};
      const cube = readMarketsWebCache_(key, () => {
        if (snapshotOnly && plan.parts.length) return undefined;
        if (Date.now() >= budget.deadline || plan.size > budget.chars || plan.parts.length > budget.parts) return undefined;
        budget.chars -= plan.size; budget.parts -= plan.parts.length;
        const rows = [];
        const started = Date.now();
        for (const part of plan.parts) {
          if (Date.now() >= budget.deadline) return undefined;
          const records = readMarketsReviewSnapshotShard_(snapshot, part.key);
          if (!Array.isArray(records) || records.length !== part.count || records.some(row =>
            !row || row.countries?.length !== 1 || row.countries[0] !== country ||
            typeof row.date !== 'string' || row.date < part.first || row.date > part.last ||
            !Number.isInteger(row.rating) || row.rating < 1 || row.rating > 5 ||
            !Array.isArray(row.entities) || !row.entities.every(entity => typeof entity === 'string') ||
            !Array.isArray(row.listings) || !row.listings.every(listing => listing && typeof listing.country === 'string' && typeof listing.entity === 'string') ||
            typeof row.relevance !== 'string' || typeof row.attributionMethod !== 'string')) {
            if (pointer === MARKETS_REVIEW_ANALYTICS_SOURCE_POINTER) tryQueueMarketsReviewRefresh_(() => queueMarketsReviewSourceRepair_(snapshot, part.key));
            return undefined;
          }
          for (const row of records) if (row.date >= range.start && row.date <= range.end) rows.push(row);
        }
        timing.readMs = (timing.readMs || 0) + Date.now() - started;
        timing.sourceParts = (timing.sourceParts || 0) + plan.parts.length;
        const aggregateStarted = Date.now();
        const value = buildMarketsMonthlyReviewMix_(rows, range.start, range.end);
        timing.aggregateMs = (timing.aggregateMs || 0) + Date.now() - aggregateStarted;
        readFromSource = true;
        return value;
      }, 6, mixTiming, !snapshotOnly);
      if (!cube || cube.start !== range.start || cube.end !== range.end) {
        if (mixTiming.sharedBuildPending) timing.mixBuildPending = true;
        partial = true; continue;
      }
      const selected = selectMarketsMonthlyReviewMix_(cube, filters, range);
      if (selected === null) { partial = true; continue; }
      covered.push([country, year]);
      for (const point of selected) points.push(point);
    }
    if (!covered.length || (partial && (snapshotOnly || filters.strictFreshness || age > maxAge))) continue;
    return { asOf: snapshot.end, start, publishedAt: snapshot.publishedAt,
      freshness: fresh && !partial ? 'fresh' : 'stale', partial, coverageKey: marketsReviewDigest_(covered), ageSeconds: age, staleMaxSeconds: maxAge, points,
      cacheSource: readFromSource ? 'analytic-source' : 'L1' };
  }
  return null;
}

/** Last-resort compact aggregate from the real review collection. This is
 * independent of functional classification/publication. One cache per entity
 * and calendar quarter (with five months of baseline) is shared by every
 * geography, platform and filter, including consecutive month selections.
 * Idle prewarming is cache-only; interactive cold reads are bounded and leased.
 */
function readMarketsMonthlyReviewMixFromReviews_(ss, filters, window, timing, cacheOnly, properties, catalog, audience) {
  // Cover the six-month window for every close in the selected quarter. This
  // adds at most two calendar months, not a second historical scan on M-1.
  const [year, month] = filters.analysisMonth.split('-').map(Number);
  const quarter = Math.floor((month - 1) / 3) * 3;
  const range = { start: new Date(Date.UTC(year, quarter - 5, 1)).toISOString().slice(0, 10),
    end: [marketsReviewWindow_().end, new Date(Date.UTC(year, quarter + 3, 0)).toISOString().slice(0, 10)].sort()[0] };
  const generation = current => [current.MARKETS_REVIEW_SOURCE_GENERATION || current.MARKETS_REVIEWS_GENERATION || '',
    current.MARKETS_REVIEW_GEOGRAPHY_REVISION || '', current.MARKETS_ANDROID_GEO_SOURCE_REVISION || ''];
  const identity = generation(properties);
  const catalogVersion = marketsReviewCatalogVersion_(catalog);
  const key = 'market-review-mix-direct-v2:' + marketsReviewDigest_([ss.getId(), identity, catalogVersion,
    MARKETS_REVIEW_AUDIENCE_VERSION, audience.revision, filters.entity, range.start, range.end]);
  const cacheTiming = {};
  let built = false;
  const result = readMarketsWebCache_(key, () => {
    if (cacheOnly) return undefined;
    // A failed/oversized read must not create a repeated full-sheet scan for
    // every click, user or retry. This cooldown is separate from the data cache.
    let cache;
    try { cache = CacheService.getScriptCache(); if (cache.get(key + ':retry')) return undefined; } catch (_) {}
    try {
      const started = Date.now();
      const deadline = Math.min(started + 35000, timing.mixDeadline || Infinity);
      if (started >= deadline) throw Object.assign(new Error('Presupuesto de lectura de distribución.'), { code: 'REVIEW_READ_BUDGET' });
      const rows = queryMarketsReviews_(ss, { country: 'ALL', platform: 'ALL',
        voiceMixOnly: true, voiceEntity: filters.entity, deferFunctional: true, deferBlocks: true,
        includeAudience: true, audienceCatalog: audience, interactive: true, panelLive: true,
        deadline, timing }, range, false, catalog);
      if (Date.now() >= deadline) throw Object.assign(new Error('Presupuesto de lectura de distribución.'), { code: 'REVIEW_READ_BUDGET' });
      // The collection, geography rules and catalogue must still describe the
      // same records after the read. No partial data is published as complete.
      const current = PropertiesService.getScriptProperties().getProperties();
      if (JSON.stringify(generation(current)) !== JSON.stringify(identity) ||
          marketsReviewCatalogVersion_(readAppCatalog_(ss)) !== catalogVersion ||
          marketsAudienceCatalog_(ss, true).revision !== audience.revision) {
        throw Object.assign(new Error('La fuente cambió durante la lectura de distribución.'), { code: 'REVIEW_SOURCE_CHANGED' });
      }
      const aggregateStarted = Date.now();
      const mix = buildMarketsMonthlyReviewMix_(rows, range.start, range.end);
      // Retain only the selected canonical entity, not texts, identities or
      // other entities that happen to share the same listing.
      mix.groups = mix.groups.filter(group => group[2] === filters.entity);
      timing.aggregateMs = Date.now() - aggregateStarted;
      built = true;
      return { mix, builtAt: new Date().toISOString() };
    } catch (error) {
      timing.mixDirectReason = error?.code || 'read-failed';
      console.warn('Distribución directa de reseñas diferida: ' + String(error?.message || error));
      try { cache?.put(key + ':retry', '1', 90); } catch (_) {}
      return undefined;
    }
  }, 6, cacheTiming, !cacheOnly);
  if (cacheTiming.sharedBuildPending) timing.mixBuildPending = true;
  if (!result?.mix || result.mix.start !== range.start || result.mix.end !== range.end ||
      result.mix.start > window.start || result.mix.end < window.end) return null;
  const points = selectMarketsMonthlyReviewMix_(result.mix, filters, window);
  if (points === null) return null;
  return { asOf: window.end, start: window.start, publishedAt: result.builtAt,
    freshness: 'fresh', partial: false, ageSeconds: Math.max(0, (Date.now() - Date.parse(result.builtAt)) / 1000),
    staleMaxSeconds: marketsReviewStaleMaxSeconds_(properties.MARKETS_REVIEW_STALE_MAX_SECONDS),
    points, cacheSource: built ? 'direct-review' : 'L1' };
}

/** Prefer the compact shard, then verified analytical partitions, then a
 * bounded review-only recovery. No functional blocks or examples gate voice.
 */
function getMarketsMonthlyReviewMixPanel_(ss, filters, window, timing, snapshotOnly) {
  const started = Date.now();
  // Leave headroom for the browser's 60 s RPC limit, including published paths.
  timing.mixDeadline = started + 45000;
  const properties = PropertiesService.getScriptProperties().getProperties();
  const catalog = readAppCatalog_(ss), audience = marketsAudienceCatalog_(ss);
  const versions = marketsReviewVersions_(properties, marketsReviewCatalogVersion_(catalog), undefined, audience.revision);
  timing.reviewContract = marketsReviewDigest_(['analytics', versions.slice(1)]);
  const publishedMix = readMarketsMonthlyReviewMix_(ss, filters, window, timing, snapshotOnly, properties);
  let mix = publishedMix;
  // Reuse a direct compact recovery before reading historical source shards.
  // A fresh empty published sample is valid, not a reason to scan the Sheet.
  const needsRecovery = value => !value || value.partial || (value.freshness === 'stale' && !value.points.length);
  if (needsRecovery(mix)) {
    const cached = readMarketsMonthlyReviewMixFromReviews_(ss, filters, window, timing, true, properties, catalog, audience);
    if (cached) mix = cached;
  }
  if (needsRecovery(mix)) {
    try {
      const recovered = readMarketsMonthlyReviewMixFromSources_(ss, filters, window, timing, snapshotOnly || Boolean(timing.mixBuildPending), properties);
      if (recovered && (!mix || !recovered.partial)) mix = recovered;
    } catch (error) { console.warn('Fuente de distribución de reseñas no disponible: ' + String(error?.message || error)); }
  }
  // Do not block an already usable historical distribution on a live read.
  // But if both published paths fail (or only return an incomplete empty
  // sample), recover real counts without waiting for the functional publisher.
  if (!snapshotOnly && !timing.mixBuildPending && (!mix || (needsRecovery(mix) && !mix.points.length))) {
    const recovered = readMarketsMonthlyReviewMixFromReviews_(ss, filters, window, timing, false, properties, catalog, audience);
    if (recovered) mix = recovered;
  }
  if (mix) {
    const { points, ...publication } = mix;
    // A cold recovery requests the ordinary publisher once. Reading the fresh
    // compact fallback for a different filter must not enqueue new work.
    if (!snapshotOnly && !timing.mixBuildPending && (mix.freshness === 'stale' ||
        (mix !== publishedMix && mix.cacheSource !== 'L1'))) {
      tryQueueMarketsReviewRefresh_(() => queueMarketsReviewSnapshotRefresh_(undefined, undefined, 'analytics'));
    }
    const source = mix.cacheSource === 'L1' ? 'cache' : mix.cacheSource === 'direct-review' ? 'sheet' : 'snapshot';
    delete timing.mixDeadline;
    const result = { reviewMix: mix, timing: { ...timing, ...publication, source, durationMs: Date.now() - started } };
    console.log(JSON.stringify({ operation: 'review-voice', source, outcome: 'available', points: points.length,
      asOf: mix.asOf, partial: mix.partial, durationMs: result.timing.durationMs }));
    return result;
  }
  if (snapshotOnly) return null;
  if (filters.strictFreshness) throw marketsReviewPendingError_('La distribución de reseñas se está publicando.');
  if (!timing.mixBuildPending) tryQueueMarketsReviewRefresh_(() => queueMarketsReviewSnapshotRefresh_(undefined, undefined, 'analytics'));
  const pendingReason = timing.mixBuildPending ? 'shared-build' : 'publication';
  delete timing.mixDeadline;
  console.log(JSON.stringify({ operation: 'review-voice', outcome: 'pending', reason: pendingReason,
    directReason: timing.mixDirectReason || '', durationMs: Date.now() - started }));
  return { reviewPending: true, retryAfterMs: timing.mixBuildPending ? 5000 : 30000,
    pendingReason, timing: { ...timing, durationMs: Date.now() - started } };
}

function summarizeMarketsReviewAnalytics_(rows, topics, filters, window, annual = window, monthlyOnly = false) {
  const segment = MARKETS_DEFAULT_REVIEW_SEGMENTS.find(group => group.id === filters.segment);
  if (filters.segment && !segment) throw new Error('Segmento de comentarios desconocido.');
  const visible = rows.filter(row => row.date >= window.start && row.date <= window.end);
  const selected = visible.filter(row => !segment || segment.stars.includes(row.rating));
  const blocksOf = row => {
    const blocks = row.blocks.filter(id => Object.hasOwn(topics, id));
    return blocks.length ? blocks : ['general'];
  };
  const groups = new Map();
  const entity = filters.entity || MARKETS_REVIEW_ENTITY;
  const matchesEntity = row => entity === 'ALL' || row.entities.includes(entity);
  const monthlyRows = filters.analysisMonth ? visible.filter(matchesEntity) : visible;
  const local = (filters.analysisMonth ? monthlyRows : selected).filter(matchesEntity);
  const blockTotals = new Map();
  for (const row of selected) {
    const blocks = blocksOf(row);
    for (const block of blocks) blockTotals.set(block, (blockTotals.get(block) || 0) + 1);
    for (const entity of row.entities) {
      const group = groups.get(entity) || { label: entity, total: 0, counts: {} };
      group.total++;
      for (const block of blocks) group.counts[block] = (group.counts[block] || 0) + 1;
      groups.set(entity, group);
    }
  }
  const recent = [], recentBlocks = new Map();
  for (const row of filters.year ? [] : local) {
    if (row.date < window.recent) continue;
    if (filters.analysisMonth && segment && !segment.stars.includes(row.rating)) continue;
    recent.push(row);
    for (const id of blocksOf(row)) {
      if (!recentBlocks.has(id)) recentBlocks.set(id, { total: 0, promoters: 0, detractors: 0,
        ...(filters.analysisMonth ? { assignedGeography: 0 } : {}) });
      const stats = recentBlocks.get(id);
      countMarketsReviewSentiment_(stats, row);
      if (stats.assignedGeography !== undefined) stats.assignedGeography += Number(marketsReviewHasAssignedGeography_(row));
    }
  }
  const deltas = [...recentBlocks].map(([id, stats]) => ({ id, label: topics[id], ...stats,
    weight: 100 * stats.total / recent.length, neutral: stats.total - stats.promoters - stats.detractors
  })).sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
  const examples = [];
  const used = new Set();
  for (const block of ['general', ...deltas.filter(item => item.id !== 'general').slice(0, 3).map(item => item.id)]) {
    const example = selectMarketsReviewExample_(recent.filter(row => blocksOf(row).includes(block)), used);
    if (!example) continue;
    used.add(normalizeReviewEvidence_([example.title, example.original].join(' ')));
    examples.push({ block, review: example });
  }
  const leading = [...blockTotals].filter(([id]) => id !== 'general')
    .sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b))[0];
  return { window, topics, examples, total: selected.length, leadingBlock: leading ? { id: leading[0], count: leading[1] } : null,
    annual: monthlyOnly ? null : summarizeAnnualMarketsReviews_(rows, entity, annual, Boolean(filters.year)),
    entities: [...groups.values()].sort((a, b) => Number(b.label === 'BBVA Empresas') - Number(a.label === 'BBVA Empresas') ||
      b.total - a.total || a.label.localeCompare(b.label)), entityOptions: [...new Set(visible.flatMap(row => row.entities))].sort(),
    deltas, recentTotal: recent.length };
}


function summarizeAnnualMarketsReviews_(rows, entity, { start, end }, includeAuthorReviews) {
  const summary = { start, end, total: 0, promoters: 0, detractors: 0, answered: 0 };
  const helpful = [], authors = new Map();
  for (const row of rows) {
    if (row.date < start || row.date > end || (entity !== 'ALL' && !row.entities.includes(entity))) continue;
    countMarketsReviewSentiment_(summary, row);
    if (Number.isInteger(row.helpful) && row.helpful >= MARKETS_REVIEW_HELPFUL_MIN) helpful.push(row);
    if (row.reply?.trim()) summary.answered++;
    countMarketsReviewAuthor_(authors, row);
  }
  return { ...summary, neutral: summary.total - summary.promoters - summary.detractors, helpful: helpful.length, helpfulMinimum: MARKETS_REVIEW_HELPFUL_MIN,
    topHelpful: helpful.sort((a, b) => b.helpful - a.helpful || b.date.localeCompare(a.date) || a.key.localeCompare(b.key)).slice(0, 3),
    topAuthors: topMarketsReviewAuthors_(authors).map(({ author, count, reviews }) =>
      includeAuthorReviews ? { author, count, reviews } : { author, count }) };
}

const MARKETS_REVIEW_AUTHOR_SAMPLE_SIZE = 3;

function countMarketsReviewAuthor_(authors, row) {
  const author = row.author?.trim();
  if (!author) return;
  const entry = authors.get(author) || { author, count: 0, reviews: [] };
  entry.count++;
  if (row.key) {
    entry.reviews.push(row);
    entry.reviews.sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key));
    if (entry.reviews.length > MARKETS_REVIEW_AUTHOR_SAMPLE_SIZE) entry.reviews.pop();
  }
  authors.set(author, entry);
}

function topMarketsReviewAuthors_(authors) {
  return [...authors.values()].sort((a, b) => b.count - a.count || a.author.localeCompare(b.author))
    .slice(0, 3).map(entry => entry.count > 1 ? entry : { ...entry, reviews: [] });
}

function selectMarketsReviewExample_(rows, used) {
  const documents = new Map();
  const frequency = new Map();
  const stop = new Set('para como este esta esto pero porque desde hasta sobre with this that from have your bir için ama olan'.split(' '));
  for (const row of rows) {
    const text = normalizeReviewEvidence_([row.title, row.original].join(' '));
    if (!text || used.has(text) || documents.has(text)) continue;
    const terms = new Set(text.split(' ').filter(word => word.length > 2 && !stop.has(word) && !/\d/.test(word)));
    if (!terms.size) continue;
    documents.set(text, { row, terms });
    for (const term of terms) frequency.set(term, (frequency.get(term) || 0) + 1);
  }
  const count = documents.size;
  const centroid = new Map();
  const vectors = [];
  for (const { row, terms } of documents.values()) {
    const vector = [...terms].map(term => [term, Math.log((count + 1) / (frequency.get(term) + 1)) + 1]);
    const length = Math.sqrt(vector.reduce((sum, [, value]) => sum + value * value, 0));
    const unit = vector.map(([term, value]) => [term, value / length]);
    for (const [term, value] of unit) centroid.set(term, (centroid.get(term) || 0) + value / count);
    vectors.push({ row, unit });
  }
  return vectors.map(({ row, unit }) => ({ row, score: unit.reduce((sum, [term, value]) => sum + value * centroid.get(term), 0) }))
    .sort((a, b) => b.score - a.score || a.row.key.localeCompare(b.row.key))[0]?.row;
}
