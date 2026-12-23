// Android Scanner Pro — Ponte Local ADB (http://127.0.0.1:8765)
const BRIDGE_URL = "http://127.0.0.1:8765";

// Allowlist completa de Antivírus legítimos
const KNOWN_ANTIVIRUS = {
  "com.avast.android.mobilesecurity": "Avast Mobile Security",
  "com.antivirus": "AVG AntiVirus",
  "com.kms.free": "Kaspersky",
  "com.bitdefender.security": "Bitdefender Mobile Security",
  "com.bitdefender.antivirus": "Bitdefender Antivirus Free",
  "com.eset.ems2.gp": "ESET Mobile Security",
  "com.symantec.mobilesecurity": "Norton 360",
  "org.malwarebytes.antimalware": "Malwarebytes",
  "com.microsoft.scmx": "Microsoft Defender",
  "com.wsandroid.suite": "McAfee Security",
  "com.avira.android": "Avira Security",
  "com.lookout": "Lookout Security",
  "com.trendmicro.tmmspersonal": "Trend Micro Mobile Security",
  "com.sophos.smsec": "Sophos Intercept X",
  "com.fsecure.ms.safe": "F-Secure Total",
  "com.drweb": "Dr.Web Light",
  "com.drweb.pro": "Dr.Web Security Space",
  "com.psafe.msuite": "dfndr security (PSafe)",
  "com.qihoo.security": "360 Security",
  "com.ahnlab.v3mobilesecurity.soda": "AhnLab V3 Mobile Security",
  "com.totalav.android": "TotalAV",
  "com.bullguard.mobile.security": "BullGuard Mobile Security",
  "com.panda.mobile": "Panda Dome",
  "com.webroot.security": "Webroot Mobile Security",
  "com.zoner.android.antivirus": "Zoner Mobile Security",
  "com.quickheal.platform": "Quick Heal Total Security",
  "com.comodo.cisme.antivirus": "Comodo Mobile Security",
  "com.trustlook.antivirus": "Trustlook",
};

// Prefixos de sistema / oficiais (reduz falsos positivos)
const SYSTEM_PREFIXES = [
  "com.google.",
  "com.samsung.",
  "com.sec.",
  "com.android.",
  "br.gov.",
];

// Whitelist salva pelo usuário no navegador (localStorage)
const TRUSTED_STORAGE_KEY = "asp_trusted_pkgs";
function loadTrustedPkgs() {
  try {
    const arr = JSON.parse(localStorage.getItem(TRUSTED_STORAGE_KEY) || "[]");
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}
function saveTrustedPkgs(set) {
  localStorage.setItem(TRUSTED_STORAGE_KEY, JSON.stringify([...set]));
}

// Estado global
const state = {
  connected: false,
  serial: null,
  isDemo: false,
  apps: [],
  files: [],
  services: [],
  battery: [],
  admins: [],
  trustedPkgs: loadTrustedPkgs(),
  selectedPkgs: new Set(),
  selectedFiles: new Set(),
  currentFilter: "all",
  searchTerm: "",
};

const $ = (id) => document.getElementById(id);

function log(msg) {
  const out = $("consoleOutput");
  const time = new Date().toLocaleTimeString("pt-BR");
  out.textContent += `\n[${time}] ${msg}`;
  out.scrollTop = out.scrollHeight;
}

// Tema
const savedTheme = localStorage.getItem("asp_theme") || "light";
document.documentElement.setAttribute("data-theme", savedTheme);
$("themeSelect").value = savedTheme;
$("themeSelect").addEventListener("change", (e) => {
  const t = e.target.value;
  document.documentElement.setAttribute("data-theme", t);
  localStorage.setItem("asp_theme", t);
});

// Console toggle & limpar
$("consoleToggle").addEventListener("click", (e) => {
  if (e.target.id === "btnClearLog") return;
  $("consoleOutput").classList.toggle("collapsed");
  $("consoleChevron").textContent = $("consoleOutput").classList.contains("collapsed") ? "▲" : "▼";
});
$("btnClearLog").addEventListener("click", () => {
  $("consoleOutput").textContent = "[SISTEMA] Console limpo.";
});

// Abas
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    $(`panel-${btn.dataset.tab}`).classList.add("active");
  });
});

// Filtros
document.querySelectorAll(".pill").forEach((pill) => {
  pill.addEventListener("click", () => {
    document.querySelectorAll(".pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    state.currentFilter = pill.dataset.filter;
    renderApps();
  });
});

$("searchInput").addEventListener("input", (e) => {
  state.searchTerm = e.target.value.trim().toLowerCase();
  renderApps();
  renderFiles();
  renderServices();
  renderBattery();
});

// Executar comando shell via ponte local (adb_bridge.py / main.py)
async function shell(cmd) {
  if (!state.connected) throw new Error("Nenhum dispositivo conectado.");
  const resp = await fetch(`${BRIDGE_URL}/shell`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cmd, serial: state.serial }),
  });
  const data = await resp.json();
  if (!data.ok && !data.output) {
    throw new Error(data.error || "Erro ao executar comando ADB");
  }
  return (data.output || "").trim();
}

// Conectar via Ponte Local ADB
$("btnConnect").addEventListener("click", async () => {
  try {
    log("Procurando ponte local em http://127.0.0.1:8765 ...");
    const resp = await fetch(`${BRIDGE_URL}/ping`);
    const data = await resp.json();

    if (!data.ok) {
      throw new Error(data.error || "adb.exe não encontrado na ponte local.");
    }

    if (!data.devices || data.devices.length === 0) {
      log("Nenhum celular detectado pelo ADB. Verifique o cabo e a Depuração USB.");
      alert("Nenhum celular detectado pelo ADB.\n\n1. Plugue o cabo USB\n2. Ative a Depuração USB\n3. Aceite a permissão na tela do aparelho.");
      return;
    }

    const dev = data.devices[0];
    if (dev.state === "unauthorized") {
      log(`Dispositivo ${dev.serial} não autorizado! Aceite o aviso na tela do celular.`);
      alert("Celular encontrado, mas NÃO AUTORIZADO.\n\nDesbloqueie a tela do celular, marque 'Sempre permitir' e clique em OK. Depois clique em Conectar Android novamente.");
      return;
    }

    state.connected = true;
    state.serial = dev.serial;
    state.isDemo = false;

    const model = await shell("getprop ro.product.model").catch(() => "Android");
    const androidVer = await shell("getprop ro.build.version.release").catch(() => "?");

    $("statusBadge").textContent = "CONECTADO";
    $("statusBadge").className = "badge badge-online";
    $("deviceInfo").textContent = `${model} • Android ${androidVer} • ${dev.serial}`;
    $("btnConnect").hidden = true;
    $("btnDisconnect").hidden = false;
    $("btnScan").disabled = false;

    log(`Conectado com sucesso via ADB Bridge: ${model} (Android ${androidVer}).`);
  } catch (err) {
    log(`ERRO: Não foi possível falar com a ponte ADB (${err.message || err})`);
    alert("Não foi possível conectar à ponte local.\n\nCertifique-se de que o adb_bridge.py ou o programa AndroidScannerPro está aberto.");
  }
});

// Desconectar
$("btnDisconnect").addEventListener("click", () => {
  state.connected = false;
  state.serial = null;
  state.isDemo = false;
  $("statusBadge").textContent = "DESCONECTADO";
  $("statusBadge").className = "badge badge-offline";
  $("deviceInfo").textContent = "Nenhum dispositivo conectado";
  $("btnConnect").hidden = false;
  $("btnDisconnect").hidden = true;
  $("btnScan").disabled = true;
  log("Desconectado.");
});

// Botão Escanear Tudo
$("btnScan").addEventListener("click", async () => {
  if (!state.connected) return;
  $("btnScan").disabled = true;
  $("btnScan").textContent = "Escaneando...";
  try {
    await runFullScan();
  } catch (err) {
    log(`ERRO na varredura: ${err.message || err}`);
  } finally {
    $("btnScan").disabled = false;
    $("btnScan").textContent = "Escanear Tudo";
  }
});

async function runFullScan() {
  log("=== Iniciando Varredura Completa ===");
  state.selectedPkgs.clear();
  state.selectedFiles.clear();

  // 1. DNS, Proxy e Bateria geral
  const dnsMode = await shell("settings get global private_dns_mode").catch(() => "—");
  const dnsHost = await shell("settings get global private_dns_specifier").catch(() => "null");
  const proxy = await shell("settings get global http_proxy").catch(() => "null");
  $("qsDns").textContent = dnsHost !== "null" && dnsHost ? `${dnsMode} (${dnsHost})` : dnsMode || "Padrão";
  $("qsProxy").textContent = proxy && proxy !== "null" && proxy !== ":0" ? proxy : "Nenhum";

  const battRaw = await shell("dumpsys battery").catch(() => "");
  const lvlMatch = battRaw.match(/level:\s*(\d+)/);
  const tempMatch = battRaw.match(/temperature:\s*(\d+)/);
  $("qsBattery").textContent = lvlMatch ? `${lvlMatch[1]}%` : "—";
  $("qsTemp").textContent = tempMatch ? `${(parseInt(tempMatch[1], 10) / 10).toFixed(1)} °C` : "—";

  // 2. Device Admins e Serviços de Acessibilidade REALMENTE ativos
  const adminRaw = await shell("dumpsys device_policy").catch(() => "");
  const adminMatches = [...adminRaw.matchAll(/ComponentInfo\{([^/]+)\//g)].map((m) => m[1]);
  state.admins = [...new Set(adminMatches)];
  $("qsAdmins").textContent = state.admins.length ? `${state.admins.length} (${state.admins.join(", ")})` : "Nenhum";

  const accessRaw = await shell("settings get secure enabled_accessibility_services").catch(() => "");
  const activeAccessSet = new Set();
  if (accessRaw && accessRaw !== "null") {
    accessRaw.split(":").forEach((entry) => {
      const pkg = entry.trim().split("/")[0];
      if (pkg) activeAccessSet.add(pkg);
    });
  }

  // 3. Pacotes de terceiros COM origem da instalação (installerPackageName)
  log("Listando apps de terceiros e origem da instalação...");
  const pkgOut = await shell("pm list packages -3 -i");
  const pkgEntries = [];
  pkgOut.split("\n").forEach((line) => {
    const l = line.trim();
    if (!l.startsWith("package:")) return;
    const m = l.match(/^package:([^\s]+)(?:\s+installer=([^\s]+))?/);
    if (m) {
      pkgEntries.push({ pkg: m[1], installer: m[2] || "null" });
    }
  });

  // Checar quais pacotes possuem LAUNCHER
  log("Verificando apps ocultos (sem ícone LAUNCHER)...");
  const launcherOut = await shell("cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER").catch(() => "");
  const hasLauncherSet = new Set();
  launcherOut.split("\n").forEach((line) => {
    const m = line.trim().match(/^([a-zA-Z0-9._]+)\//);
    if (m) hasLauncherSet.add(m[1]);
  });

  // Analisar cada pacote usando permissões ATIVAS
  log(`Analisando ${pkgEntries.length} aplicativos...`);
  const analyzed = [];
  for (const { pkg, installer } of pkgEntries) {
    const avName = KNOWN_ANTIVIRUS[pkg] || null;
    const isProtected = Boolean(avName);
    const isTrusted = state.trustedPkgs.has(pkg);
    const isSystemLike = SYSTEM_PREFIXES.some((prefix) => pkg.startsWith(prefix));
    const isPlayStore = installer === "com.android.vending";
    const isSideload = !isPlayStore && installer !== "com.sec.android.app.samsungapps";
    const hasLauncher = hasLauncherSet.has(pkg);

    const appopsOverlay = await shell(`appops get ${pkg} SYSTEM_ALERT_WINDOW`).catch(() => "");
    const hasActiveOverlay = appopsOverlay.includes("allow");
    const hasActiveAccess = activeAccessSet.has(pkg);
    const isAdmin = state.admins.includes(pkg);

    const smsRaw = await shell(`dumpsys package ${pkg} | grep -E "(READ_SMS|SEND_SMS): granted=true"`).catch(() => "");
    const hasActiveSms = smsRaw.includes("granted=true");

    const reasons = [];
    let score = 0;

    if (isProtected) {
      reasons.push(`Antivírus legítimo detectado (${avName})`);
    } else if (isTrusted) {
      reasons.push("Marcado como confiável por você (Whitelist)");
    } else if (isSystemLike) {
      reasons.push("Pacote oficial de sistema/fabricante");
    } else {
      if (!hasLauncher) {
        score += 3;
        reasons.push("Sem ícone no menu (LAUNCHER oculto)");
      }
      if (isSideload) {
        score += 2;
        reasons.push(`Instalado fora da Play Store (origem: ${installer})`);
      } else {
        reasons.push(`Origem: ${isPlayStore ? "Google Play Store" : "Galaxy Store"}`);
      }
      if (hasActiveOverlay) {
        score += 3;
        reasons.push("Sobreposição de tela ATIVA (SYSTEM_ALERT_WINDOW)");
      }
      if (isAdmin) {
        score += 4;
        reasons.push("Administrador do Dispositivo ATIVO");
      }
      if (hasActiveAccess) {
        score += 3;
        reasons.push("Serviço de Acessibilidade ATIVO");
      }
      if (hasActiveSms) {
        score += 2;
        reasons.push("Permissão de SMS concedida (granted=true)");
      }
    }

    let risk = "safe";
    if (!isProtected && !isTrusted && !isSystemLike) {
      if (score >= 6) risk = "high";
      else if (score >= 3) risk = "mid";
    }
    if (reasons.length === 0) reasons.push("Nenhuma permissão crítica ativa");

    analyzed.push({ pkg, risk, score, hasLauncher, isProtected, isTrusted, isSystemLike, avName, installer, reasons });
  }

  const order = { high: 0, mid: 1, safe: 2 };
  analyzed.sort((a, b) => order[a.risk] - order[b.risk] || b.score - a.score);
  state.apps = analyzed;

  // 4. Arquivos, APKs e pastas ocultas (ignora . e .. e nomes inválidos)
  log("Buscando APKs soltos e pastas ocultas em /sdcard/...");
  const apkRaw = await shell('find /sdcard/ -maxdepth 4 \\( -iname "*.apk" -o -iname "*.xapk" -o -iname "*.apks" \\) 2>/dev/null').catch(() => "");
  const hiddenRaw = await shell('find /sdcard/ -maxdepth 2 -name ".*" ! -name "." ! -name ".." -type d 2>/dev/null').catch(() => "");

  const files = [];
  apkRaw.split("\n").filter(Boolean).forEach((p) => {
    const clean = p.trim();
    if (clean.startsWith("/sdcard/")) {
      files.push({ type: "APK", path: clean, note: "Instalador solto no armazenamento" });
    }
  });
  hiddenRaw.split("\n").filter(Boolean).forEach((p) => {
    const clean = p.trim();
    if (
      clean.startsWith("/sdcard/") &&
      !clean.endsWith("/.") &&
      !clean.endsWith("/..") &&
      !clean.includes(".thumbnails") &&
      !clean.includes("Android")
    ) {
      files.push({ type: "OCULTO", path: clean, note: "Pasta oculta iniciada com ponto" });
    }
  });
  state.files = files;

  // 5. Serviços ativos
  const pkgsOnly = pkgEntries.map((e) => e.pkg);
  log("Coletando serviços ativos em segundo plano...");
  const svcRaw = await shell("dumpsys activity services | grep 'ServiceRecord' | head -n 60").catch(() => "");
  const svcSet = new Set();
  svcRaw.split("\n").forEach((line) => {
    const m = line.match(/u0\s+([a-zA-Z0-9._]+)\//);
    if (m && pkgsOnly.includes(m[1])) svcSet.add(m[1]);
  });
  state.services = [...svcSet].map((pkg) => ({
    pkg,
    status: "ATIVO",
    detail: "Serviço em execução no momento",
  }));

  // 6. Bateria / Memória (convertido de KB para MB)
  log("Coletando consumo de memória/recursos (dumpsys meminfo)...");
  const memRaw = await shell("dumpsys meminfo | grep 'K:' | head -n 25").catch(() => "");
  const battList = [];
  memRaw.split("\n").forEach((line) => {
    const m = line.trim().match(/^([\d,]+)K:\s+([a-zA-Z0-9._]+)/);
    if (m && !m[2].startsWith("system")) {
      const kb = parseInt(m[1].replace(/,/g, ""), 10);
      const mb = (kb / 1024).toFixed(1);
      battList.push({
        pkg: m[2],
        metric: `${mb} MB RAM`,
        diag: "Processo residente em memória",
      });
    }
  });
  state.battery = battList;

  updateMetrics();
  renderAll();
  log(`=== Varredura concluída: ${analyzed.length} apps, ${files.length} arquivos, ${state.services.length} serviços. ===`);
}

function updateMetrics() {
  const high = state.apps.filter((a) => a.risk === "high").length;
  const mid = state.apps.filter((a) => a.risk === "mid").length;
  const hidden = state.apps.filter((a) => !a.hasLauncher && !a.isProtected && !a.isSystemLike && !a.isTrusted).length;
  const foundAV = state.apps.filter((a) => a.avName).map((a) => a.avName);

  $("metricTotal").textContent = state.apps.length;
  $("metricHigh").textContent = high;
  $("metricMid").textContent = mid;
  $("metricHidden").textContent = hidden;

  $("metricAV").textContent = foundAV.length ? foundAV.join(", ") : "Não encontrado";
  $("metricAVSub").textContent = foundAV.length ? "proteção ativa" : "nenhum AV conhecido";

  $("countApps").textContent = state.apps.length;
  $("countFiles").textContent = state.files.length;
  $("countServices").textContent = state.services.length;
  $("countBattery").textContent = state.battery.length;

  $("selectedCount").textContent = state.selectedPkgs.size;
  $("btnBulkRemove").disabled = state.selectedPkgs.size === 0;

  if ($("selectedFilesCount")) {
    $("selectedFilesCount").textContent = state.selectedFiles.size;
  }
  if ($("btnBulkDeleteFiles")) {
    $("btnBulkDeleteFiles").disabled = state.selectedFiles.size === 0;
  }
}

function renderAll() {
  renderApps();
  renderFiles();
  renderServices();
  renderBattery();
}

function renderApps() {
  const tbody = $("tbodyApps");
  const filtered = state.apps.filter((a) => {
    if (state.searchTerm && !a.pkg.toLowerCase().includes(state.searchTerm)) return false;
    if (state.currentFilter === "high") return a.risk === "high";
    if (state.currentFilter === "mid") return a.risk === "mid";
    if (state.currentFilter === "hidden") return !a.hasLauncher && !a.isProtected && !a.isSystemLike && !a.isTrusted;
    if (state.currentFilter === "protected") return a.isProtected || a.isTrusted;
    return true;
  });

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="empty-row">Nenhum aplicativo encontrado para este filtro.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((a) => {
      const checked = state.selectedPkgs.has(a.pkg) ? "checked" : "";
      const riskBadge = a.isProtected
        ? `<span class="badge badge-protected">🔒 PROTEGIDO</span>`
        : a.isTrusted
          ? `<span class="badge badge-safe">✔ CONFIÁVEL</span>`
          : a.risk === "high"
            ? `<span class="badge badge-high">ALTO RISCO</span>`
            : a.risk === "mid"
              ? `<span class="badge badge-mid">MÉDIO RISCO</span>`
              : `<span class="badge badge-safe">SEGURO</span>`;

      const reasonsHtml = a.reasons.map((r) => `<li>• ${r}</li>`).join("");
      const trustLabel = a.isTrusted ? "Remover Confiança" : "Confiável";

      return `
        <tr>
          <td class="col-check">
            <input type="checkbox" class="row-check" data-pkg="${a.pkg}" ${checked} ${a.isProtected ? "disabled" : ""} />
          </td>
          <td><div class="pkg-id">${a.pkg}</div></td>
          <td>${riskBadge}</td>
          <td><ul class="reasons-list">${reasonsHtml}</ul></td>
          <td class="col-actions">
            <div class="row-actions">
              ${!a.isProtected && !a.isSystemLike ? `<button class="btn btn-mini" data-action="trust" data-pkg="${a.pkg}">${trustLabel}</button>` : ""}
              <button class="btn btn-danger-outline btn-mini" data-action="uninstall" data-pkg="${a.pkg}" ${a.isProtected ? "disabled title='App protegido'" : ""}>Desinstalar</button>
              <button class="btn btn-mini" data-action="stop" data-pkg="${a.pkg}">Forçar Parada</button>
            </div>
          </td>
        </tr>`;
    })
    .join("");

  tbody.querySelectorAll(".row-check").forEach((chk) => {
    chk.addEventListener("change", (e) => {
      const pkg = e.target.dataset.pkg;
      if (e.target.checked) state.selectedPkgs.add(pkg);
      else state.selectedPkgs.delete(pkg);
      updateMetrics();
    });
  });

  tbody.querySelectorAll("button[data-action]").forEach((btn) => {
    btn.addEventListener("click", () => handleAppAction(btn.dataset.action, btn.dataset.pkg));
  });
}

function renderFiles() {
  const tbody = $("tbodyFiles");
  const filtered = state.files.filter((f) => !state.searchTerm || f.path.toLowerCase().includes(state.searchTerm));
  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="empty-row">Nenhum APK ou pasta oculta encontrada.</td></tr>`;
    return;
  }
  tbody.innerHTML = filtered
    .map(
      (f, idx) => `
      <tr>
        <td class="col-check">
          <input type="checkbox" class="file-check" data-path="${f.path}" ${state.selectedFiles.has(f.path) ? "checked" : ""} />
        </td>
        <td><span class="badge ${f.type === "APK" ? "badge-mid" : "badge-offline"}">${f.type}</span></td>
        <td><div class="pkg-id">${f.path}</div></td>
        <td>${f.note}</td>
        <td class="col-actions">
          <button class="btn btn-danger-outline btn-mini" data-rm="${idx}">Apagar Arquivo</button>
        </td>
      </tr>`
    )
    .join("");

  tbody.querySelectorAll(".file-check").forEach((chk) => {
    chk.addEventListener("change", (e) => {
      const p = e.target.dataset.path;
      if (e.target.checked) state.selectedFiles.add(p);
      else state.selectedFiles.delete(p);
      updateMetrics();
    });
  });

  tbody.querySelectorAll("button[data-rm]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const file = filtered[btn.dataset.rm];
      if (!confirm(`Apagar permanentemente?\n${file.path}`)) return;
      if (state.isDemo) {
        log(`[DEMO] rm -rf "${file.path}"`);
      } else {
        await shell(`rm -rf "${file.path}"`);
        log(`Removido: ${file.path}`);
      }
      state.files = state.files.filter((x) => x.path !== file.path);
      state.selectedFiles.delete(file.path);
      updateMetrics();
      renderFiles();
    });
  });
}

if ($("selectAllFiles")) {
  $("selectAllFiles").addEventListener("change", (e) => {
    if (e.target.checked) {
      state.files.forEach((f) => state.selectedFiles.add(f.path));
    } else {
      state.selectedFiles.clear();
    }
    updateMetrics();
    renderFiles();
  });
}

if ($("btnBulkDeleteFiles")) {
  $("btnBulkDeleteFiles").addEventListener("click", async () => {
    const list = [...state.selectedFiles];
    if (!list.length) return;
    if (!confirm(`Apagar permanentemente ${list.length} arquivo(s)/pasta(s) selecionado(s)?`)) return;
    for (const path of list) {
      if (state.isDemo) {
        log(`[DEMO] rm -rf "${path}"`);
      } else {
        await shell(`rm -rf "${path}"`);
        log(`Removido: ${path}`);
      }
      state.files = state.files.filter((x) => x.path !== path);
      state.selectedFiles.delete(path);
    }
    if ($("selectAllFiles")) $("selectAllFiles").checked = false;
    updateMetrics();
    renderFiles();
  });
}

function renderServices() {
  const tbody = $("tbodyServices");
  const filtered = state.services.filter((s) => !state.searchTerm || s.pkg.toLowerCase().includes(state.searchTerm));
  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="empty-row">Nenhum serviço de terceiros em execução.</td></tr>`;
    return;
  }
  tbody.innerHTML = filtered
    .map(
      (s) => `
      <tr>
        <td><div class="pkg-id">${s.pkg}</div></td>
        <td><span class="badge badge-mid">${s.status}</span></td>
        <td>${s.detail}</td>
        <td class="col-actions">
          <button class="btn btn-mini" data-stop-svc="${s.pkg}">Forçar Parada</button>
        </td>
      </tr>`
    )
    .join("");

  tbody.querySelectorAll("button[data-stop-svc]").forEach((btn) => {
    btn.addEventListener("click", () => handleAppAction("stop", btn.dataset.stopSvc));
  });
}

function renderBattery() {
  const tbody = $("tbodyBattery");
  const filtered = state.battery.filter((b) => !state.searchTerm || b.pkg.toLowerCase().includes(state.searchTerm));
  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="empty-row">Nenhum dado de memória/recursos coletado.</td></tr>`;
    return;
  }
  tbody.innerHTML = filtered
    .map(
      (b) => `
      <tr>
        <td><div class="pkg-id">${b.pkg}</div></td>
        <td><strong>${b.metric}</strong></td>
        <td>${b.diag}</td>
        <td class="col-actions">
          <button class="btn btn-mini" data-stop-bat="${b.pkg}">Forçar Parada</button>
        </td>
      </tr>`
    )
    .join("");

  tbody.querySelectorAll("button[data-stop-bat]").forEach((btn) => {
    btn.addEventListener("click", () => handleAppAction("stop", btn.dataset.stopBat));
  });
}

async function handleAppAction(action, pkg) {
  if (action === "trust") {
    const app = state.apps.find((a) => a.pkg === pkg);
    if (!app) return;
    if (state.trustedPkgs.has(pkg)) {
      state.trustedPkgs.delete(pkg);
      app.isTrusted = false;
      log(`Removido da lista de confiáveis: ${pkg} (faça nova varredura para recalcular o risco).`);
    } else {
      state.trustedPkgs.add(pkg);
      app.isTrusted = true;
      app.risk = "safe";
      app.reasons = ["Marcado como confiável por você (Whitelist)"];
      log(`Adicionado à lista de confiáveis: ${pkg}`);
    }
    saveTrustedPkgs(state.trustedPkgs);
    updateMetrics();
    renderApps();
  } else if (action === "uninstall") {
    if (!confirm(`Desinstalar ${pkg}?`)) return;
    if (state.isDemo) {
      log(`[DEMO] pm uninstall ${pkg} -> Success`);
    } else {
      const res = await shell(`pm uninstall ${pkg}`);
      log(`pm uninstall ${pkg} -> ${res}`);
      if (res.toLowerCase().includes("failure")) {
        const resUser = await shell(`pm uninstall -k --user 0 ${pkg}`);
        log(`Fallback user 0 -> ${resUser}`);
      }
    }
    state.apps = state.apps.filter((a) => a.pkg !== pkg);
    state.selectedPkgs.delete(pkg);
    updateMetrics();
    renderApps();
  } else if (action === "stop") {
    if (state.isDemo) {
      log(`[DEMO] am force-stop ${pkg}`);
    } else {
      await shell(`am force-stop ${pkg}`);
      log(`Forçada parada de: ${pkg}`);
    }
  }
}

$("selectAllApps").addEventListener("change", (e) => {
  if (e.target.checked) {
    state.apps.filter((a) => !a.isProtected).forEach((a) => state.selectedPkgs.add(a.pkg));
  } else {
    state.selectedPkgs.clear();
  }
  updateMetrics();
  renderApps();
});

$("btnBulkRemove").addEventListener("click", async () => {
  const list = [...state.selectedPkgs];
  if (!list.length) return;
  if (!confirm(`Desinstalar ${list.length} aplicativo(s) selecionado(s)?`)) return;
  for (const pkg of list) {
    if (state.isDemo) {
      log(`[DEMO] pm uninstall ${pkg} -> Success`);
    } else {
      const res = await shell(`pm uninstall ${pkg}`);
      log(`pm uninstall ${pkg} -> ${res}`);
    }
    state.apps = state.apps.filter((a) => a.pkg !== pkg);
    state.selectedPkgs.delete(pkg);
  }
  $("selectAllApps").checked = false;
  updateMetrics();
  renderApps();
});

// Modo Demo
$("btnDemo").addEventListener("click", () => {
  state.isDemo = true;
  state.selectedPkgs.clear();
  state.selectedFiles.clear();
  $("statusBadge").textContent = "MODO DEMO";
  $("statusBadge").className = "badge badge-online";
  $("deviceInfo").textContent = "Samsung Galaxy A14 5G (Simulado) • Android 15";

  $("qsDns").textContent = "automatic";
  $("qsProxy").textContent = "Nenhum";
  $("qsBattery").textContent = "78%";
  $("qsTemp").textContent = "36.2 °C";
  $("qsAdmins").textContent = "1 (com.speedy.cleaner.boost)";

  state.apps = [
    {
      pkg: "com.flash.ad.light.tool",
      risk: "high",
      score: 8,
      hasLauncher: false,
      isProtected: false,
      isTrusted: false,
      isSystemLike: false,
      reasons: ["Sem ícone no menu (LAUNCHER oculto)", "Instalado fora da Play Store (origem: null)", "Sobreposição de tela ATIVA (SYSTEM_ALERT_WINDOW)"],
    },
    {
      pkg: "com.speedy.cleaner.boost",
      risk: "high",
      score: 7,
      hasLauncher: true,
      isProtected: false,
      isTrusted: false,
      isSystemLike: false,
      reasons: ["Administrador do Dispositivo ATIVO", "Sobreposição de tela ATIVA (SYSTEM_ALERT_WINDOW)"],
    },
    {
      pkg: "com.kms.free",
      risk: "safe",
      score: 0,
      hasLauncher: true,
      isProtected: true,
      isTrusted: false,
      isSystemLike: false,
      avName: "Kaspersky",
      reasons: ["Antivírus legítimo detectado (Kaspersky)"],
    },
    {
      pkg: "com.whatsapp",
      risk: "safe",
      score: 0,
      hasLauncher: true,
      isProtected: false,
      isTrusted: false,
      isSystemLike: false,
      reasons: ["Origem: Google Play Store"],
    },
  ];

  state.files = [
    { type: "APK", path: "/sdcard/Download/limpador_pro_v2.apk", note: "Instalador solto no armazenamento" },
    { type: "OCULTO", path: "/sdcard/.adcache", note: "Pasta oculta iniciada com ponto" },
  ];

  state.services = [
    { pkg: "com.flash.ad.light.tool", status: "ATIVO", detail: "Serviço em execução no momento" },
    { pkg: "com.speedy.cleaner.boost", status: "ATIVO", detail: "Serviço em execução no momento" },
  ];

  state.battery = [
    { pkg: "com.flash.ad.light.tool", metric: "402.8 MB RAM", diag: "Processo residente em memória" },
    { pkg: "com.speedy.cleaner.boost", metric: "291.1 MB RAM", diag: "Processo residente em memória" },
  ];

  updateMetrics();
  renderAll();
  log("[DEMO] Dados simulados carregados com sucesso.");
});
