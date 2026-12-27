
#include <ESP8266WiFi.h>
#include <ESP8266WebServer.h>

// =================================
// WIFI CONFIGURATION
// =================================

const char* ssid = "Firewall";
const char* password = "2233445566";

// =================================
// MOTOR DRIVER PINS
// =================================

#define IN1 14
#define IN2 12
#define IN3 13
#define IN4 15

ESP8266WebServer server(80);

// =================================
// GLOBAL VARIABLES
// =================================

String movement = "S";
String steering = "C";

unsigned long lastCommand = 0;
unsigned long lastWiFiAttempt = 0;

const unsigned long timeout = 1500;
const unsigned long reconnectInterval = 5000;

bool wasConnected = false;

// =================================
// CORS
// =================================

void addCORSHeaders() {

  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
  server.sendHeader("Cache-Control", "no-store");

}

// =================================
// STOP MOTORS
// =================================

void stopMotors() {

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, LOW);

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, LOW);

}

// =================================
// LEFT MOTOR
// =================================

void leftForward() {

  digitalWrite(IN1, HIGH);
  digitalWrite(IN2, LOW);

}

void leftBackward() {

  digitalWrite(IN1, LOW);
  digitalWrite(IN2, HIGH);

}

// =================================
// RIGHT MOTOR
// =================================

void rightForward() {

  digitalWrite(IN3, HIGH);
  digitalWrite(IN4, LOW);

}

void rightBackward() {

  digitalWrite(IN3, LOW);
  digitalWrite(IN4, HIGH);

}

// =================================
// CAR MOVEMENT
// =================================

void driveCar() {

  stopMotors();

  if (movement == "S" || movement == "E") return;

  if (movement == "F") {

    if (steering == "L") {
      rightForward();
    }
    else if (steering == "R") {
      leftForward();
    }
    else {
      leftForward();
      rightForward();
    }

  }

  else if (movement == "B") {

    if (steering == "L") {
      rightBackward();
    }
    else if (steering == "R") {
      leftBackward();
    }
    else {
      leftBackward();
      rightBackward();
    }

  }

}

// =================================
// ROOT CONNECTION
// =================================

void handleRoot() {

  addCORSHeaders();

  server.send(
    200,
    "text/plain",
    "Face Controlled Car is Ready"
  );

}

// =================================
// STATUS ENDPOINT
// =================================

void handleStatus() {

  addCORSHeaders();

  String response = "{";

  response += "\"status\":\"connected\",";
  response += "\"wifi\":true,";
  response += "\"ip\":\"";
  response += WiFi.localIP().toString();
  response += "\"";

  response += "}";

  server.send(
    200,
    "application/json",
    response
  );

}

// =================================
// COMMAND HANDLER
// =================================

void handleCommand() {

  addCORSHeaders();

  if (!server.hasArg("m") || !server.hasArg("d")) {

    server.send(400, "text/plain", "Missing parameters");
    return;

  }

  String newMovement = server.arg("m");
  String newSteering = server.arg("d");

  bool validMovement =
    newMovement == "F" ||
    newMovement == "B" ||
    newMovement == "S" ||
    newMovement == "E";

  bool validSteering =
    newSteering == "L" ||
    newSteering == "R" ||
    newSteering == "C";

  if (!validMovement || !validSteering) {

    movement = "S";
    steering = "C";

    stopMotors();

    server.send(400, "text/plain", "Invalid command");
    return;

  }

  movement = newMovement;
  steering = newSteering;

  lastCommand = millis();

  driveCar();

  server.send(200, "text/plain", "OK");

}

// =================================
// OPTIONS HANDLER
// =================================

void handleOptions() {

  addCORSHeaders();

  server.send(204);

}

// =================================
// WIFI RECONNECTION
// =================================

void checkWiFi() {

  if (WiFi.status() == WL_CONNECTED) {

    if (!wasConnected) {

      wasConnected = true;

      Serial.println("WiFi reconnected");

      Serial.print("IP: ");
      Serial.println(WiFi.localIP());

    }

    return;

  }

  movement = "S";
  steering = "C";

  stopMotors();

  wasConnected = false;

  if (millis() - lastWiFiAttempt >= reconnectInterval) {

    lastWiFiAttempt = millis();

    Serial.println("Reconnecting WiFi...");

    WiFi.disconnect();
    WiFi.begin(ssid, password);

  }

}

// =================================
// SETUP
// =================================

void setup() {

  Serial.begin(115200);

  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT);
  pinMode(IN4, OUTPUT);

  stopMotors();

  WiFi.mode(WIFI_STA);

  WiFi.setSleepMode(WIFI_NONE_SLEEP);
  WiFi.setAutoReconnect(true);

  WiFi.begin(ssid, password);

  Serial.println("Connecting to WiFi...");

  while (WiFi.status() != WL_CONNECTED) {

    stopMotors();

    delay(500);

    Serial.print(".");

  }

  Serial.println();
  Serial.println("WiFi connected");

  Serial.print("NodeMCU IP: ");
  Serial.println(WiFi.localIP());

  wasConnected = true;

  // Register endpoints

  server.on("/", HTTP_GET, handleRoot);

  server.on("/status", HTTP_GET, handleStatus);

  server.on("/cmd", HTTP_GET, handleCommand);

  server.on("/", HTTP_OPTIONS, handleOptions);

  server.on("/status", HTTP_OPTIONS, handleOptions);

  server.on("/cmd", HTTP_OPTIONS, handleOptions);

  server.begin();

  lastCommand = millis();

  Serial.println("Server started");

}

// =================================
// MAIN LOOP
// =================================

void loop() {

  server.handleClient();

  checkWiFi();

  // Communication timeout

  if (millis() - lastCommand > timeout) {

    movement = "S";
    steering = "C";

    stopMotors();

  }

}
