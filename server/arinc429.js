function revertirBits(str) {
  return str.split("").reverse().join("");
}

/**
 * Codifica un valor dentro de [minimo, maximo] en una palabra ARINC 429 de 32 bits.
 * Bits 1-8: Label invertido (LSB primero)
 * Bits 9-10: SDI
 * Bits 11-29: Datos de 19 bits
 * Bits 30-31: SSM ("11" = Normal Operation)
 * Bit 32: Paridad impar
 */
function codificarARINC429({ valor, minimo, maximo, labelOctal = "204", sdi = 0 }) {
  const val = Number(valor);
  const min = Number(minimo);
  const max = Number(maximo);

  if (Number.isNaN(val) || Number.isNaN(min) || Number.isNaN(max)) {
    throw new Error("Valores numéricos inválidos.");
  }
  if (max <= min) {
    throw new Error("El máximo del instrumento debe ser mayor que el mínimo.");
  }
  if (val < min || val > max) {
    throw new Error(`El valor (${val}) está fuera del rango permitido [${min} a ${max}].`);
  }

  const labelNum = parseInt(String(labelOctal).trim(), 8);
  if (Number.isNaN(labelNum) || labelNum < 0 || labelNum > 255) {
    throw new Error("Label octal inválido (debe ir de 000 a 377 en octal).");
  }
  const labelBits8 = revertirBits(labelNum.toString(2).padStart(8, "0"));

  const sdiNum = Number(sdi) & 0b11;
  const sdiBits2 = sdiNum.toString(2).padStart(2, "0");

  let dataBits19 = "";
  if (min < 0) {
    const absMax = Math.max(Math.abs(min), Math.abs(max)) || 1;
    const magMax = (1 << 18) - 1;
    const signBit = val < 0 ? "1" : "0";
    const norm = Math.min(1, Math.abs(val) / absMax);
    let mag = Math.round(norm * magMax);
    if (val < 0) {
      mag = ((~mag) + 1) & magMax;
    }
    dataBits19 = mag.toString(2).padStart(18, "0") + signBit;
  } else {
    const max19 = (1 << 19) - 1;
    const ratio = (val - min) / (max - min);
    const rawData = Math.round(ratio * max19);
    dataBits19 = rawData.toString(2).padStart(19, "0");
  }

  const ssmBits2 = "11";
  const bits1a31 = labelBits8 + sdiBits2 + dataBits19 + ssmBits2;

  const unos = bits1a31.split("").filter((b) => b === "1").length;
  const parityBit = unos % 2 === 0 ? "1" : "0";

  const palabra32 = bits1a31 + parityBit;
  const palabraHex = BigInt("0b" + palabra32).toString(16).toUpperCase().padStart(8, "0");

  const proporcion = (val - min) / (max - min);
  const tensionAudioMv = Number((proporcion * 1000).toFixed(1));

  return {
    palabraBinaria: palabra32,
    palabraHex,
    tensionAudioMv,
    campos: {
      labelBits1a8: labelBits8,
      sdiBits9a10: sdiBits2,
      dataBits11a29: dataBits19,
      ssmBits30a31: ssmBits2,
      parityBit32: parityBit
    }
  };
}

module.exports = { codificarARINC429 };