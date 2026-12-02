const API = "/api";
let instrumentosCache = [];
let ultimoBinario = "00000000000000000000000000000000";
let ultimaTensionMv = 0;

const formInst = document.getElementById("form-instrumento");
const tablaInst = document.getElementById("tabla-instrumentos");
const formEnvio = document.getElementById("form-envio");
const selectInst = document.getElementById("envio-instrumento");
const tablaEnvios = document.getElementById("tabla-envios");
const selectPuerto = document.getElementById("puerto-serial");
const msgEl = document.getElementById("mensaje-estado");

function mostrarMensaje(texto, esError = false) {
  msgEl.textContent = texto;
  msgEl.className = `msg ${esError ? "err" : "ok"}`;
}

function emitirPorAuricular(binario32, tensionMv) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    mostrarMensaje("Tu navegador no soporta Web Audio API.", true);
    return;
  }

  const ctx = new AudioCtx();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  const unos = (binario32.match(/1/g) || []).length;
  const freq = 350 + unos * 25;
  const amp = Math.min(0.35, Math.max(0.02, ((Number(tensionMv) || 0) / 1000) * 0.35));

  osc.type = "square";
  osc.frequency.setValueAtTime(freq, ctx.currentTime);
  gain.gain.setValueAtTime(amp, ctx.currentTime);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start();
  osc.stop(ctx.currentTime + 0.45);
  osc.onended = () => ctx.close();
}

document.getElementById("btn-reproducir-audio").addEventListener("click", () => {
  emitirPorAuricular(ultimoBinario, ultimaTensionMv);
});

async function cargarPuertosSerial() {
  try {
    const res = await fetch(`${API}/serial/ports`);
    const ports = await res.json();
    selectPuerto.innerHTML = `<option value="SIMULADO">SIMULADO</option>`;
    ports.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.path;
      opt.textContent = `${p.path} ${p.manufacturer ? `(${p.manufacturer})` : ""}`;
      selectPuerto.appendChild(opt);
    });
  } catch {
    // Mantiene SIMULADO si falla enumeración
  }
}

async function cargarInstrumentos() {
  const res = await fetch(`${API}/instrumentos`);
  instrumentosCache = await res.json();

  tablaInst.innerHTML = "";
  selectInst.innerHTML = `<option value="">-- Seleccionar --</option>`;

  instrumentosCache.forEach((inst) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${inst.nombre}</td>
      <td>${inst.label_octal}</td>
      <td>${inst.minimo} a ${inst.maximo} ${inst.unidad || ""}</td>
      <td>
        <button class="edit" onclick="editarInstrumento(${inst.id})">Editar</button>
        <button class="danger" onclick="borrarInstrumento(${inst.id})">Borrar</button>
      </td>
    `;
    tablaInst.appendChild(tr);

    const opt = document.createElement("option");
    opt.value = inst.id;
    opt.textContent = `${inst.nombre} [${inst.minimo} .. ${inst.maximo} ${inst.unidad || ""}]`;
    selectInst.appendChild(opt);
  });
}

window.editarInstrumento = function (id) {
  const inst = instrumentosCache.find((i) => i.id === id);
  if (!inst) return;
  document.getElementById("inst-id").value = inst.id;
  document.getElementById("inst-nombre").value = inst.nombre;
  document.getElementById("inst-label").value = inst.label_octal;
  document.getElementById("inst-sdi").value = inst.sdi;
  document.getElementById("inst-min").value = inst.minimo;
  document.getElementById("inst-max").value = inst.maximo;
  document.getElementById("inst-unidad").value = inst.unidad || "";
};

window.borrarInstrumento = async function (id) {
  await fetch(`${API}/instrumentos/${id}`, { method: "DELETE" });
  await cargarInstrumentos();
  await cargarEnvios();
  mostrarMensaje("Instrumento eliminado.");
};

document.getElementById("btn-cancelar-inst").addEventListener("click", () => {
  formInst.reset();
  document.getElementById("inst-id").value = "";
  document.getElementById("inst-label").value = "204";
  document.getElementById("inst-sdi").value = "0";
});

formInst.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("inst-id").value;
  const payload = {
    nombre: document.getElementById("inst-nombre").value,
    label_octal: document.getElementById("inst-label").value,
    sdi: Number(document.getElementById("inst-sdi").value),
    minimo: Number(document.getElementById("inst-min").value),
    maximo: Number(document.getElementById("inst-max").value),
    unidad: document.getElementById("inst-unidad").value
  };

  const res = await fetch(id ? `${API}/instrumentos/${id}` : `${API}/instrumentos`, {
    method: id ? "PUT" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  const data = await res.json();
  if (!res.ok) return mostrarMensaje(data.error || "Error al guardar instrumento.", true);

  formInst.reset();
  document.getElementById("inst-id").value = "";
  document.getElementById("inst-label").value = "204";
  document.getElementById("inst-sdi").value = "0";
  await cargarInstrumentos();
  mostrarMensaje(id ? "Instrumento actualizado." : "Instrumento creado.");
});

function actualizarVisor(envio) {
  ultimoBinario = envio.palabra_binaria;
  ultimaTensionMv = envio.tension_audio_mv;
  document.getElementById("out-bin").textContent = envio.palabra_binaria;
  document.getElementById("out-hex").textContent = `0x${envio.palabra_hex}`;
  document.getElementById("out-audio").textContent = `${envio.tension_audio_mv} mV (salida auricular)`;
  document.getElementById("out-serial").textContent = `${envio.puerto_serial} — ${envio.estado_serial}`;
}

async function cargarEnvios() {
  const res = await fetch(`${API}/envios`);
  const envios = await res.json();
  tablaEnvios.innerHTML = "";

  envios.forEach((env) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${env.instrumento_nombre}</td>
      <td>${env.valor} ${env.unidad || ""}</td>
      <td><code>0x${env.palabra_hex}</code></td>
      <td>${env.tension_audio_mv} mV</td>
      <td>
        <button class="edit" onclick="editarEnvio(${env.id}, ${env.instrumento_id}, ${env.valor})">Editar</button>
        <button class="danger" onclick="borrarEnvio(${env.id})">Borrar</button>
      </td>
    `;
    tablaEnvios.appendChild(tr);
  });

  if (envios.length > 0) {
    actualizarVisor(envios[0]);
  }
}

window.editarEnvio = function (id, instrumentoId, valor) {
  document.getElementById("envio-id").value = id;
  document.getElementById("envio-instrumento").value = instrumentoId;
  document.getElementById("envio-valor").value = valor;
};

window.borrarEnvio = async function (id) {
  await fetch(`${API}/envios/${id}`, { method: "DELETE" });
  await cargarEnvios();
  mostrarMensaje("Envío eliminado.");
};

document.getElementById("btn-cancelar-envio").addEventListener("click", () => {
  formEnvio.reset();
  document.getElementById("envio-id").value = "";
});

formEnvio.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("envio-id").value;
  const payload = {
    instrumento_id: Number(selectInst.value),
    valor: Number(document.getElementById("envio-valor").value),
    puerto_serial: selectPuerto.value,
    baud_rate: 9600
  };

  const res = await fetch(id ? `${API}/envios/${id}` : `${API}/envios`, {
    method: id ? "PUT" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  const data = await res.json();
  if (!res.ok) {
    return mostrarMensaje(data.error || "Error al procesar envío.", true);
  }

  actualizarVisor(data.envio);
  emitirPorAuricular(data.envio.palabra_binaria, data.envio.tension_audio_mv);
  formEnvio.reset();
  document.getElementById("envio-id").value = "";
  await cargarEnvios();
  mostrarMensaje("Envío validado, guardado en MySQL, transmitido y emitido por auricular.");
});

(async function init() {
  await cargarPuertosSerial();
  await cargarInstrumentos();
  await cargarEnvios();
})();