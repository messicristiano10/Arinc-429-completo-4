// Puente Serial -> Salida de bits ARINC 429 (32 bits) hacia etapa 5V-12V
const int PIN_PULSOS = 8; // Conectar a etapa de acondicionamiento / circuito 5V-12V

String linea = "";

void setup() {
  Serial.begin(9600);
  pinMode(PIN_PULSOS, OUTPUT);
  digitalWrite(PIN_PULSOS, LOW);
}

void transmitirPalabra32(const String &bits32) {
  for (unsigned int i = 0; i < bits32.length(); i++) {
    char b = bits32.charAt(i);
    digitalWrite(PIN_PULSOS, (b == '1') ? HIGH : LOW);
    delayMicroseconds(100); // Ajustar según velocidad requerida por el circuito
    digitalWrite(PIN_PULSOS, LOW);
    delayMicroseconds(100);
  }
}

void loop() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n') {
      linea.trim();
      int idx = linea.indexOf("ARINC429:");
      if (idx != -1) {
        String palabra = linea.substring(idx + 9);
        palabra.trim();
        if (palabra.length() == 32) {
          transmitirPalabra32(palabra);
        }
      }
      linea = "";
    } else if (c != '\r') {
      linea += c;
    }
  }
}