CREATE DATABASE IF NOT EXISTS arinc429_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE arinc429_db;

CREATE TABLE IF NOT EXISTS instrumentos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  label_octal VARCHAR(3) NOT NULL DEFAULT '204',
  sdi TINYINT UNSIGNED NOT NULL DEFAULT 0,
  minimo DOUBLE NOT NULL,
  maximo DOUBLE NOT NULL,
  unidad VARCHAR(20) DEFAULT '',
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_rango CHECK (maximo > minimo)
);

CREATE TABLE IF NOT EXISTS envios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  instrumento_id INT NOT NULL,
  valor DOUBLE NOT NULL,
  palabra_binaria VARCHAR(32) NOT NULL,
  palabra_hex VARCHAR(8) NOT NULL,
  puerto_serial VARCHAR(50) DEFAULT 'SIMULADO',
  estado_serial VARCHAR(100) DEFAULT 'Listo',
  tension_audio_mv DOUBLE DEFAULT 0,
  creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_envio_instrumento
    FOREIGN KEY (instrumento_id) REFERENCES instrumentos(id)
    ON DELETE CASCADE
);

INSERT INTO instrumentos (nombre, label_octal, sdi, minimo, maximo, unidad) VALUES
  ('Altímetro Barométrico', '204', 0, -1000, 50000, 'ft'),
  ('Velocidad Indicada (IAS)', '206', 0, 0, 450, 'kt'),
  ('Velocidad Verdadera (TAS)', '210', 0, 0, 600, 'kt'),
  ('Número de Mach', '205', 0, 0, 1.5, 'Mach'),
  ('Velocidad Vertical (VSI)', '212', 0, -6000, 6000, 'ft/min'),
  ('Rumbo Magnético (HDG)', '320', 0, 0, 360, 'deg'),
  ('Cabeceo / Pitch', '324', 0, -90, 90, 'deg'),
  ('Alabeo / Roll', '325', 0, -180, 180, 'deg'),
  ('Ángulo de Ataque (AOA)', '221', 0, -10, 45, 'deg'),
  ('Temperatura Total del Aire (TAT)', '211', 0, -60, 120, 'C'),
  ('Temperatura Estática del Aire (SAT)', '213', 0, -70, 60, 'C'),
  ('Presión Estática', '214', 0, 100, 1100, 'hPa'),
  ('Altitud de Densidad', '215', 0, -2000, 55000, 'ft'),
  ('Velocidad respecto al Suelo (GS)', '312', 0, 0, 700, 'kt'),
  ('Ángulo de Deriva (Drift Angle)', '321', 0, -45, 45, 'deg'),
  ('Frecuencia VOR 1', '034', 0, 108, 117.95, 'MHz'),
  ('Frecuencia ILS / Localizador', '173', 0, 108.1, 111.95, 'MHz'),
  ('Radioaltímetro', '164', 0, -20, 2500, 'ft'),
  ('RPM Motor N1', '346', 0, 0, 115, '%'),
  ('Temperatura de Gases de Escape (EGT)', '347', 0, 0, 950, 'C');