// Correção definitiva de compatibilidade WebUSB (Chromium / Brave) para transferOut
if (typeof USBDevice !== "undefined" && USBDevice.prototype.transferOut) {
  const _origTransferOut = USBDevice.prototype.transferOut;
  USBDevice.prototype.transferOut = function (endpointNumber, data) {
    if (data && !(data instanceof ArrayBuffer)) {
      let bytes;
      if (ArrayBuffer.isView(data)) {
        bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      } else if (data.buffer instanceof ArrayBuffer || (typeof SharedArrayBuffer !== "undefined" && data.buffer instanceof SharedArrayBuffer)) {
        bytes = new Uint8Array(data.buffer, data.byteOffset || 0, data.byteLength || data.buffer.byteLength);
      } else if (data.byteLength !== undefined) {
        bytes = new Uint8Array(data);
      }
      if (bytes) {
        const clean = new Uint8Array(bytes.byteLength);
        clean.set(bytes);
        return _origTransferOut.call(this, endpointNumber, clean.buffer);
      }
    }
    return _origTransferOut.call(this, endpointNumber, data);
  };
}


// Android Scanner Pro — WebUSB + ADB (sem build, pronto para GitHub Pages)
import { Adb, AdbDaemonTransport } from "https://esm.sh/@yume-chan/adb@2.1.0";
import { AdbDaemonWebUsbDeviceManager } from "https://esm.sh/@yume-chan/adb-daemon-webusb@2.1.0";
import AdbWebCredentialStore from "https://esm.sh/@yume-chan/adb-credential-web@2.1.0";

// Allowlists de proteção (Antivírus legítimos & Apps 2FA)
const KNOWN_ANTIVIRUS = {
  "com.kms.free": "Kaspersky",
  "com.bitdefender.security": "Bitdefender",
  "com.avast.android.mobilesecurity": "Avast",
  "com.antivirus": "AVG",
  "com.eset.ems2.gp": "ESET",
  "com.symantec.mobilesecurity": "Norton 360",
  "org.malwarebytes.antimalware": "Malwarebytes",
  "com.microsoft.scmx": "Microsoft Defender",
  "com.wsandroid.suite": "McAfee",
};

const KNOWN_2FA = {
  "com.google.android.apps.authenticator2": "Google Authenticator",
  "com.azure.authenticator": "Microsoft Authenticator",
  "com.authy.authy": "Authy",
  "com.beemdevelopment.aegis": "Aegis",
  "com.twofasapp": "2FAS Auth",
  "com.x8bit.bitwarden": "Bitwarden",
};

// Estado global
const state = {
  adb: null,
  isDemo: false,
  apps: [],
  files: [],
  services: [],
  battery: [],
  admins: [],
  selectedPkgs: new Set(),
  currentFilter: "all",
  searchTerm: "",
};

// Elementos DOM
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

// Executar comando shell via ADB
async function shell(cmd) {
  if (!state.adb) throw new Error("Nenhum dispositivo conectado.");
  const output = await state.adb.subprocess.noneProtocol.spawnWaitText(cmd);
  return output.trim();
}

// Conexão WebUSB
$("btnConnect").addEventListener("click", async () => {
  try {
    const manager = AdbDaemonWebUsbDeviceManager.BROWSER;
    if (!manager) {
      alert("Seu navegador não suporta WebUSB. Use Google Chrome, Edge ou Brave.");
      return;
    }

    log("Aguardando seleção do dispositivo USB...");
    const device = await manager.requestDevice();
    if (!device) {
      log("Seleção cancelada.");
      return;
    }

    log(`Conectando a ${device.name || device.serial}...`);
    const connection = await device.connect();
    const credentialStore = new AdbWebCredentialStore("android-scanner-pro");

    log("Aceite a autorização de Depuração USB na tela do celular se aparecer.");
    const transport = await AdbDaemonTransport.authenticate({
      serial: device.serial,
      connection,
      credentialStore,
    });

    state.adb = new Adb(transport);
    state.isDemo = false;

    const model = await shell("getprop ro.product.model");
    const androidVer = await shell("getprop ro.build.version.release");

    $("statusBadge").textContent = "CONECTADO";
    $("statusBadge").className = "badge badge-online";
    $("deviceInfo").textContent = `${model} • Android ${androidVer} • ${device.serial}`;
    $("btnConnect").hidden = true;
    $("btnDisconnect").hidden = false;
    $("btnScan").disabled = false;

    log(`Conectado com sucesso: ${model} (Android ${androidVer}).`);
  } catch (err) {
    log(`ERRO ao conectar: ${err.message || err}`);
    alert("Falha ao conectar via WebUSB: " + (err.message || err));
  }
});

// Desconectar
$("btnDisconnect").addEventListener("click", async () => {
  if (state.adb) {
    try { await state.adb.close(); } catch {}
  }
  state.adb = null;
  state.isDemo = false;
  $("statusBadge").textContent = "DESCONECTADO";
  $("statusBadge").className = "badge badge-offline";
  $("deviceInfo").textContent = "Nenhum dispositivo conectado";
  $("btnConnect").hidden = false;
  $("btnDisconnect").hidden = true;
  $("btnScan").disabled = true;
  log("Dispositivo desconectado.");
});

// Botão Escanear Tudo
$("btnScan").addEventListener("click", async () => {
  if (!state.adb) return;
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

  // 2. Device Admins
  const adminRaw = await shell("dumpsys device_policy").catch(() => "");
  const adminMatches = [...adminRaw.matchAll(/ComponentInfo\{([^/]+)\//g)].map((m) => m[1]);
  state.admins = [...new Set(adminMatches)];
  $("qsAdmins").textContent = state.admins.length ? `${state.admins.length} (${state.admins.join(", ")})` : "Nenhum";

  // 3. Pacotes de terceiros
  log("Listando aplicativos de terceiros (pm list packages -3)...");
  const pkgOut = await shell("pm list packages -3");
  const pkgs = pkgOut
    .split("\n")
    .map((l) => l.replace("package:", "").trim())
    .filter(Boolean);

  // Checar quais pacotes possuem LAUNCHER
  log("Verificando apps ocultos (sem ícone LAUNCHER)...");
  const launcherOut = await shell("cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER").catch(() => "");
  const hasLauncherSet = new Set();
  launcherOut.split("\n").forEach((line) => {
    const m = line.trim().match(/^([a-zA-Z0-9._]+)\//);
    if (m) hasLauncherSet.add(m[1]);
  });

  // Analisar cada pacote (dumpsys package)
  log(`Analisando permissões de ${pkgs.length} aplicativos...`);
  const analyzed = [];
  for (const pkg of pkgs) {
    const avName = KNOWN_ANTIVIRUS[pkg] || null;
    const tfaName = KNOWN_2FA[pkg] || null;
    const isProtected = Boolean(avName || tfaName);
    const hasLauncher = hasLauncherSet.has(pkg);

    const dump = await shell(`dumpsys package ${pkg} | grep -E "SYSTEM_ALERT_WINDOW|BIND_DEVICE_ADMIN|READ_SMS|SEND_SMS|BIND_ACCESSIBILITY_SERVICE|RECEIVE_BOOT_COMPLETED"`).catch(() => "");

    const reasons = [];
    let score = 0;

    const hasOverlay = dump.includes("SYSTEM_ALERT_WINDOW");
    const isAdmin = state.admins.includes(pkg) || dump.includes("BIND_DEVICE_ADMIN");
    const hasSms = dump.includes("READ_SMS") || dump.includes("SEND_SMS");
    const hasAccess = dump.includes("BIND_ACCESSIBILITY_SERVICE");
    const hasBoot = dump.includes("RECEIVE_BOOT_COMPLETED");

    if (isProtected) {
      if (avName) reasons.push(`Antivírus legítimo detectado (${avName})`);
      if (tfaName) reasons.push(`App 2FA protegido contra remoção (${tfaName})`);
    } else {
      if (!hasLauncher) {
        score += 3;
        reasons.push("Sem ícone no menu (LAUNCHER oculto)");
      }
      if (hasOverlay) {
        score += 3;
        reasons.push("Sobreposição de tela (SYSTEM_ALERT_WINDOW)");
      }
      if (isAdmin) {
        score += 4;
        reasons.push("Administrador do Dispositivo (BIND_DEVICE_ADMIN)");
      }
      if (hasAccess) {
        score += 2;
        reasons.push("Serviço de Acessibilidade");
      }
      if (hasSms) {
        score += 2;
        reasons.push("Permissão de leitura/envio de SMS");
      }
      if (hasBoot) {
        score += 1;
        reasons.push("Executa na inicialização (BOOT)");
      }
    }

    let risk = "safe";
    if (!isProtected) {
      if (score >= 5) risk = "high";
      else if (score >= 2) risk = "mid";
    }
    if (reasons.length === 0) reasons.push("Nenhuma permissão crítica detectada");

    analyzed.push({ pkg, risk, score, hasLauncher, isProtected, avName, tfaName, reasons });
  }

  // Ordenar por risco desc
  const order = { high: 0, mid: 1, safe: 2 };
  analyzed.sort((a, b) => order[a.risk] - order[b.risk] || b.score - a.score);
  state.apps = analyzed;

  // 4. Arquivos, APKs e pastas ocultas em /sdcard/
  log("Buscando APKs soltos e arquivos suspeitos em /sdcard/...");
  const apkRaw = await shell('find /sdcard/ -maxdepth 4 \\( -iname "*.apk" -o -iname "*.xapk" -o -iname "*.apks" \\) 2>/dev/null').catch(() => "");
  const hiddenRaw = await shell('find /sdcard/ -maxdepth 2 -name ".*" -type d 2>/dev/null').catch(() => "");

  const files = [];
  apkRaw.split("\n").filter(Boolean).forEach((p) => {
    files.push({ type: "APK", path: p.trim(), note: "Instalador solto no armazenamento" });
  });
  hiddenRaw.split("\n").filter(Boolean).forEach((p) => {
    if (!p.includes(".thumbnails") && !p.includes("Android")) {
      files.push({ type: "OCULTO", path: p.trim(), note: "Pasta oculta iniciada com ponto" });
    }
  });
  state.files = files;

  // 5. Serviços ativos
  log("Coletando serviços ativos em segundo plano...");
  const svcRaw = await shell("dumpsys activity services | grep 'ServiceRecord' | head -n 60").catch(() => "");
  const svcSet = new Set();
  svcRaw.split("\n").forEach((line) => {
    const m = line.match(/u0\s+([a-zA-Z0-9._]+)\//);
    if (m && pkgs.includes(m[1])) svcSet.add(m[1]);
  });
  state.services = [...svcSet].map((pkg) => ({
    pkg,
    status: "ATIVO",
    detail: "Serviço em execução no momento",
  }));

  // 6. Bateria / Memória (Top processos)
  log("Coletando consumo de memória/recursos (dumpsys meminfo)...");
  const memRaw = await shell("dumpsys meminfo | grep 'K:' | head -n 25").catch(() => "");
  const battList = [];
  memRaw.split("\n").forEach((line) => {
    const m = line.trim().match(/^([\d,]+K):\s+([a-zA-Z0-9._]+)/);
    if (m && !m[2].startsWith("system")) {
      battList.push({
        pkg: m[2],
        metric: `${m[1]} RAM`,
        diag: "Processo residente em memória",
      });
    }
  });
  state.battery = battList;

  updateMetrics();
  renderAll();
  log(`=== Varredura concluída: ${analyzed.length} apps, ${files.length} arquivos, ${state.services.length} serviços. ===`);
}

// Métricas e renderização
function updateMetrics() {
  const high = state.apps.filter((a) => a.risk === "high").length;
  const mid = state.apps.filter((a) => a.risk === "mid").length;
  const hidden = state.apps.filter((a) => !a.hasLauncher && !a.isProtected).length;

  const foundAV = state.apps.filter((a) => a.avName).map((a) => a.avName);
  const found2FA = state.apps.filter((a) => a.tfaName).map((a) => a.tfaName);

  $("metricTotal").textContent = state.apps.length;
  $("metricHigh").textContent = high;
  $("metricMid").textContent = mid;
  $("metricHidden").textContent = hidden;

  $("metricAV").textContent = foundAV.length ? foundAV.join(", ") : "Não encontrado";
  $("metricAVSub").textContent = foundAV.length ? "proteção ativa" : "nenhum AV conhecido";

  $("metric2FA").textContent = found2FA.length ? found2FA.join(", ") : "Não encontrado";
  $("metric2FASub").textContent = found2FA.length ? "botão remover travado" : "nenhum app 2FA listado";

  $("countApps").textContent = state.apps.length;
  $("countFiles").textContent = state.files.length;
  $("countServices").textContent = state.services.length;
  $("countBattery").textContent = state.battery.length;

  $("selectedCount").textContent = state.selectedPkgs.size;
  $("btnBulkRemove").disabled = state.selectedPkgs.size === 0;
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
    if (state.currentFilter === "hidden") return !a.hasLauncher && !a.isProtected;
    if (state.currentFilter === "protected") return a.isProtected;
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
        : a.risk === "high"
          ? `<span class="badge badge-high">ALTO RISCO</span>`
          : a.risk === "mid"
            ? `<span class="badge badge-mid">MÉDIO RISCO</span>`
            : `<span class="badge badge-safe">SEGURO</span>`;

      const reasonsHtml = a.reasons.map((r) => `<li>• ${r}</li>`).join("");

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
    tbody.innerHTML = `<tr><td colspan="4" class="empty-row">Nenhum APK ou pasta oculta encontrada.</td></tr>`;
    return;
  }
  tbody.innerHTML = filtered
    .map(
      (f, idx) => `
      <tr>
        <td><span class="badge ${f.type === "APK" ? "badge-mid" : "badge-offline"}">${f.type}</span></td>
        <td><div class="pkg-id">${f.path}</div></td>
        <td>${f.note}</td>
        <td class="col-actions">
          <button class="btn btn-danger-outline btn-mini" data-rm="${idx}">Apagar Arquivo</button>
        </td>
      </tr>`
    )
    .join("");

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
      updateMetrics();
      renderFiles();
    });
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
  if (action === "uninstall") {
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

// Modo Demo para testar a interface sem cabo USB
$("btnDemo").addEventListener("click", () => {
  state.isDemo = true;
  state.selectedPkgs.clear();
  $("statusBadge").textContent = "MODO DEMO";
  $("statusBadge").className = "badge badge-online";
  $("deviceInfo").textContent = "Samsung Galaxy A54 (Simulado) • Android 14";

  $("qsDns").textContent = "automatic";
  $("qsProxy").textContent = "Nenhum";
  $("qsBattery").textContent = "78%";
  $("qsTemp").textContent = "38.4 °C";
  $("qsAdmins").textContent = "1 (com.speedy.cleaner.boost)";

  state.apps = [
    {
      pkg: "com.flash.ad.light.tool",
      risk: "high",
      score: 7,
      hasLauncher: false,
      isProtected: false,
      reasons: ["Sem ícone no menu (LAUNCHER oculto)", "Sobreposição de tela (SYSTEM_ALERT_WINDOW)", "Executa na inicialização (BOOT)"],
    },
    {
      pkg: "com.speedy.cleaner.boost",
      risk: "high",
      score: 7,
      hasLauncher: true,
      isProtected: false,
      reasons: ["Administrador do Dispositivo (BIND_DEVICE_ADMIN)", "Sobreposição de tela (SYSTEM_ALERT_WINDOW)"],
    },
    {
      pkg: "com.live.wall.free.ad",
      risk: "mid",
      score: 3,
      hasLauncher: true,
      isProtected: false,
      reasons: ["Permissão de leitura/envio de SMS", "Executa na inicialização (BOOT)"],
    },
    {
      pkg: "com.google.android.apps.authenticator2",
      risk: "safe",
      score: 0,
      hasLauncher: true,
      isProtected: true,
      tfaName: "Google Authenticator",
      reasons: ["App 2FA protegido contra remoção (Google Authenticator)"],
    },
    {
      pkg: "com.kms.free",
      risk: "safe",
      score: 0,
      hasLauncher: true,
      isProtected: true,
      avName: "Kaspersky",
      reasons: ["Antivírus legítimo detectado (Kaspersky)"],
    },
    {
      pkg: "com.whatsapp",
      risk: "safe",
      score: 0,
      hasLauncher: true,
      isProtected: false,
      reasons: ["Nenhuma permissão crítica detectada"],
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
    { pkg: "com.flash.ad.light.tool", metric: "412,500K RAM", diag: "Processo residente em memória" },
    { pkg: "com.speedy.cleaner.boost", metric: "298,120K RAM", diag: "Processo residente em memória" },
  ];

  updateMetrics();
  renderAll();
  log("[DEMO] Dados simulados carregados com sucesso.");
});
