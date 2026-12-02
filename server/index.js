const express = require("express");
const cors = require("cors");
const path = require("path");
const mysql = require("mysql2/promise");
const { SerialPort } = require("serialport");
const { codificarARINC429 } = require("./arinc429");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "../public")));

const dbConfig = {
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "arinc429_db",
  port: Number(process.env.DB_PORT || 3306)
};

const INSTRUMENTOS_INICIALES = [
  { nombre: "Altímetro Barométrico", label_octal: "204", sdi: 0, minimo: -1000, maximo: 50000, unidad: "ft" },
  { nombre: "Velocidad Indicada (IAS)", label_octal: "206", sdi: 0, minimo: 0, maximo: 450, unidad: "kt" },
  { nombre: "Velocidad Verdadera (TAS)", label_octal: "210", sdi: 0, minimo: 0, maximo: 600, unidad: "kt" },
  { nombre: "Número de Mach", label_octal: "205", sdi: 0, minimo: 0, maximo: 1.5, unidad: "Mach" },
  { nombre: "Velocidad Vertical (VSI)", label_octal: "212", sdi: 0, minimo: -6000, maximo: 6000, unidad: "ft/min" },
  { nombre: "Rumbo Magnético (HDG)", label_octal: "320", sdi: 0, minimo: 0, maximo: 360, unidad: "deg" },
  { nombre: "Cabeceo / Pitch", label_octal: "324", sdi: 0, minimo: -90, maximo: 90, unidad: "deg" },
  { nombre: "Alabeo / Roll", label_octal: "325", sdi: 0, minimo: -180, maximo: 180, unidad: "deg" },
  { nombre: "Ángulo de Ataque (AOA)", label_octal: "221", sdi: 0, minimo: -10, maximo: 45, unidad: "deg" },
  { nombre: "Temperatura Total del Aire (TAT)", label_octal: "211", sdi: 0, minimo: -60, maximo: 120, unidad: "C" },
  { nombre: "Temperatura Estática del Aire (SAT)", label_octal: "213", sdi: 0, minimo: -70, maximo: 60, unidad: "C" },
  { nombre: "Presión Estática", label_octal: "214", sdi: 0, minimo: 100, maximo: 1100, unidad: "hPa" },
  { nombre: "Altitud de Densidad", label_octal: "215", sdi: 0, minimo: -2000, maximo: 55000, unidad: "ft" },
  { nombre: "Velocidad respecto al Suelo (GS)", label_octal: "312", sdi: 0, minimo: 0, maximo: 700, unidad: "kt" },
  { nombre: "Ángulo de Deriva (Drift Angle)", label_octal: "321", sdi: 0, minimo: -45, maximo: 45, unidad: "deg" },
  { nombre: "Frecuencia VOR 1", label_octal: "034", sdi: 0, minimo: 108, maximo: 117.95, unidad: "MHz" },
  { nombre: "Frecuencia ILS / Localizador", label_octal: "173", sdi: 0, minimo: 108.1, maximo: 111.95, unidad: "MHz" },
  { nombre: "Radioaltímetro", label_octal: "164", sdi: 0, minimo: -20, maximo: 2500, unidad: "ft" },
  { nombre: "RPM Motor N1", label_octal: "346", sdi: 0, minimo: 0, maximo: 115, unidad: "%" },
  { nombre: "Temperatura de Gases de Escape (EGT)", label_octal: "347", sdi: 0, minimo: 0, maximo: 950, unidad: "C" }
];

let pool;

async function initDB() {
  pool = mysql.createPool({
    ...dbConfig,
    waitForConnections: true,
    connectionLimit: 10
  });
  const conn = await pool.getConnection();
  conn.release();
  console.log("Conectado a MySQL:", dbConfig.database);
}

async function seedInstrumentosSiVacio() {
  const [rows] = await pool.query("SELECT COUNT(*) AS total FROM instrumentos");
  if (rows[0].total === 0) {
    for (const inst of INSTRUMENTOS_INICIALES) {
      await pool.query(
        `INSERT INTO instrumentos (nombre, label_octal, sdi, minimo, maximo, unidad)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [inst.nombre, inst.label_octal, inst.sdi, inst.minimo, inst.maximo, inst.unidad]
      );
    }
    console.log("Instrumentos iniciales cargados en MySQL.");
  }
}

function enviarPorSerial(portPath, baudRate, payload) {
  return new Promise((resolve) => {
    if (!portPath || portPath === "SIMULADO") {
      return resolve({
        puerto: "SIMULADO",
        estado: "Enviado en modo simulación (sin puerto físico)"
      });
    }

    const sp = new SerialPort({
      path: portPath,
      baudRate: Number(baudRate) || 9600,
      autoOpen: false
    });

    sp.open((err) => {
      if (err) {
        return resolve({
          puerto: portPath,
          estado: `Error al abrir puerto: ${err.message}`
        });
      }
      sp.write(payload + "\n", (writeErr) => {
        if (writeErr) {
          sp.close();
          return resolve({
            puerto: portPath,
            estado: `Error al escribir: ${writeErr.message}`
          });
        }
        sp.drain(() => {
          sp.close();
          resolve({
            puerto: portPath,
            estado: `Transmitido OK (${payload})`
          });
        });
      });
    });
  });
}

app.get("/api/serial/ports", async (req, res) => {
  try {
    const ports = await SerialPort.list();
    res.json(ports);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ================= CRUD INSTRUMENTOS =================
app.get("/api/instrumentos", async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT * FROM instrumentos ORDER BY id DESC");
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/instrumentos", async (req, res) => {
  try {
    const { nombre, label_octal = "204", sdi = 0, minimo, maximo, unidad = "" } = req.body;
    if (!nombre || minimo === undefined || maximo === undefined) {
      return res.status(400).json({ error: "Nombre, mínimo y máximo son obligatorios." });
    }
    if (Number(maximo) <= Number(minimo)) {
      return res.status(400).json({ error: "El valor máximo debe ser mayor que el mínimo." });
    }

    const [result] = await pool.query(
      `INSERT INTO instrumentos (nombre, label_octal, sdi, minimo, maximo, unidad)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [nombre.trim(), String(label_octal).trim(), Number(sdi), Number(minimo), Number(maximo), unidad.trim()]
    );

    const [created] = await pool.query("SELECT * FROM instrumentos WHERE id = ?", [result.insertId]);
    res.status(201).json(created[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/api/instrumentos/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { nombre, label_octal = "204", sdi = 0, minimo, maximo, unidad = "" } = req.body;
    if (!nombre || minimo === undefined || maximo === undefined) {
      return res.status(400).json({ error: "Nombre, mínimo y máximo son obligatorios." });
    }
    if (Number(maximo) <= Number(minimo)) {
      return res.status(400).json({ error: "El valor máximo debe ser mayor que el mínimo." });
    }

    const [result] = await pool.query(
      `UPDATE instrumentos
       SET nombre = ?, label_octal = ?, sdi = ?, minimo = ?, maximo = ?, unidad = ?
       WHERE id = ?`,
      [nombre.trim(), String(label_octal).trim(), Number(sdi), Number(minimo), Number(maximo), unidad.trim(), id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Instrumento no encontrado." });
    }

    const [updated] = await pool.query("SELECT * FROM instrumentos WHERE id = ?", [id]);
    res.json(updated[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/instrumentos/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const [result] = await pool.query("DELETE FROM instrumentos WHERE id = ?", [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Instrumento no encontrado." });
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ================= CRUD ENVIOS =================
app.get("/api/envios", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT e.*, i.nombre AS instrumento_nombre, i.minimo, i.maximo, i.unidad, i.label_octal
       FROM envios e
       JOIN instrumentos i ON e.instrumento_id = i.id
       ORDER BY e.id DESC`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/envios", async (req, res) => {
  try {
    const { instrumento_id, valor, puerto_serial = "SIMULADO", baud_rate = 9600 } = req.body;
    if (!instrumento_id || valor === undefined || valor === "") {
      return res.status(400).json({ error: "Debe seleccionar un instrumento e ingresar un valor." });
    }

    const [instRows] = await pool.query("SELECT * FROM instrumentos WHERE id = ?", [instrumento_id]);
    if (instRows.length === 0) {
      return res.status(404).json({ error: "Instrumento inexistente." });
    }
    const inst = instRows[0];

    const codificado = codificarARINC429({
      valor: Number(valor),
      minimo: inst.minimo,
      maximo: inst.maximo,
      labelOctal: inst.label_octal,
      sdi: inst.sdi
    });

    const serialRes = await enviarPorSerial(
      puerto_serial,
      baud_rate,
      `ARINC429:${codificado.palabraBinaria}`
    );

    const [result] = await pool.query(
      `INSERT INTO envios
        (instrumento_id, valor, palabra_binaria, palabra_hex, puerto_serial, estado_serial, tension_audio_mv)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        inst.id,
        Number(valor),
        codificado.palabraBinaria,
        codificado.palabraHex,
        serialRes.puerto,
        serialRes.estado,
        codificado.tensionAudioMv
      ]
    );

    const [created] = await pool.query(
      `SELECT e.*, i.nombre AS instrumento_nombre, i.minimo, i.maximo, i.unidad, i.label_octal
       FROM envios e
       JOIN instrumentos i ON e.instrumento_id = i.id
       WHERE e.id = ?`,
      [result.insertId]
    );

    res.status(201).json({
      envio: created[0],
      detalleARINC429: codificado
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put("/api/envios/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { instrumento_id, valor, puerto_serial = "SIMULADO", baud_rate = 9600 } = req.body;

    const [instRows] = await pool.query("SELECT * FROM instrumentos WHERE id = ?", [instrumento_id]);
    if (instRows.length === 0) {
      return res.status(404).json({ error: "Instrumento inexistente." });
    }
    const inst = instRows[0];

    const codificado = codificarARINC429({
      valor: Number(valor),
      minimo: inst.minimo,
      maximo: inst.maximo,
      labelOctal: inst.label_octal,
      sdi: inst.sdi
    });

    const serialRes = await enviarPorSerial(
      puerto_serial,
      baud_rate,
      `ARINC429:${codificado.palabraBinaria}`
    );

    const [result] = await pool.query(
      `UPDATE envios
       SET instrumento_id = ?, valor = ?, palabra_binaria = ?, palabra_hex = ?,
           puerto_serial = ?, estado_serial = ?, tension_audio_mv = ?
       WHERE id = ?`,
      [
        inst.id,
        Number(valor),
        codificado.palabraBinaria,
        codificado.palabraHex,
        serialRes.puerto,
        serialRes.estado,
        codificado.tensionAudioMv,
        id
      ]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Envío no encontrado." });
    }

    const [updated] = await pool.query(
      `SELECT e.*, i.nombre AS instrumento_nombre, i.minimo, i.maximo, i.unidad, i.label_octal
       FROM envios e
       JOIN instrumentos i ON e.instrumento_id = i.id
       WHERE e.id = ?`,
      [id]
    );

    res.json({ envio: updated[0], detalleARINC429: codificado });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete("/api/envios/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const [result] = await pool.query("DELETE FROM envios WHERE id = ?", [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Envío no encontrado." });
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

initDB()
  .then(() => seedInstrumentosSiVacio())
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Servidor corriendo en http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Error conectando a MySQL:", err.message);
    process.exit(1);
  });