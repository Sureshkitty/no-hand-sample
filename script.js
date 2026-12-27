
import {
    FaceLandmarker,
    FilesetResolver
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm";

// =====================================
// CONFIGURATION
// =====================================

const ESP_DEFAULT_IP = "10.246.50.215";

const THRESHOLD = 0.12;

const FACE_SIGN = 1;

const COMMAND_INTERVAL = 400;

const STATUS_INTERVAL = 2500;

const AUTO_RECONNECT_INTERVAL = 3000;

const REQUEST_TIMEOUT = 2000;

// =====================================
// HTML ELEMENTS
// =====================================

const video = document.getElementById("webcam");

const espIP = document.getElementById("espIP");

const connectBtn = document.getElementById("connectBtn");

const ipStatus = document.getElementById("ipStatus");

const connectionStatus =
    document.getElementById("connectionStatus");

const movementStatus =
    document.getElementById("movementStatus");

const faceDirection =
    document.getElementById("faceDirection");

const faceStatus =
    document.getElementById("faceStatus");

const cameraStatus =
    document.getElementById("cameraStatus");

const startCamera =
    document.getElementById("startCamera");

// =====================================
// GLOBAL VARIABLES
// =====================================

let ESP_IP = "";

let connected = false;

let landmarker = null;

let cameraStream = null;

let detecting = false;

let movement = "S";

let steering = "C";

let faceVisible = false;

let emergency = false;

let lastFaceTime = 0;

let lastSent = "";

let lastSendTime = 0;

let commandBusy = false;

let statusBusy = false;

let reconnecting = false;

let autoReconnectEnabled = true;

// =====================================
// INITIAL IP
// =====================================

espIP.value = ESP_DEFAULT_IP;

// =====================================
// IP VALIDATION
// =====================================

function validIP(ip) {

    const parts = ip.split(".");

    return parts.length === 4 &&
        parts.every(part =>
            /^\d{1,3}$/.test(part) &&
            Number(part) >= 0 &&
            Number(part) <= 255
        );

}

// =====================================
// CONNECTION STATUS UI
// =====================================

function updateConnectionStatus(status, message) {

    connectionStatus.textContent = status;

    if (message) {
        ipStatus.textContent = message;
    }

}

// =====================================
// HTTP REQUEST
// =====================================

async function requestESP(path) {

    const controller = new AbortController();

    const timer = setTimeout(
        () => controller.abort(),
        REQUEST_TIMEOUT
    );

    try {

        const response = await fetch(
            `http://${ESP_IP}${path}`,
            {
                method: "GET",
                mode: "cors",
                cache: "no-store",
                signal: controller.signal
            }
        );

        if (!response.ok) {

            throw new Error("HTTP " + response.status);

        }

        return response;

    } finally {

        clearTimeout(timer);

    }

}

// =====================================
// CHECK ESP8266 CONNECTION
// =====================================

async function checkConnection(showMessage = false) {

    if (!ESP_IP || statusBusy) return;

    statusBusy = true;

    try {

        const response = await requestESP("/status");

        const data = await response.json();

        if (
            data.status !== "connected" ||
            data.wifi !== true
        ) {

            throw new Error("NodeMCU unavailable");

        }

        const wasDisconnected = !connected;

        connected = true;

        updateConnectionStatus(
            "Connected",
            "NodeMCU connected: " + ESP_IP
        );

        if (showMessage || wasDisconnected) {

            movement = "S";

            steering = "C";

            emergency = false;

            lastSent = "";

            lastSendTime = 0;

            movementStatus.textContent = "STOPPED";

            // Always send STOP first after reconnection.
            sendCommand(true);

        }

    } catch (error) {

        console.error("Connection check:", error);

        connected = false;

        movement = "S";

        movementStatus.textContent = "STOPPED";

        updateConnectionStatus(
            "Disconnected",
            "Trying to reconnect automatically..."
        );

    } finally {

        statusBusy = false;

    }

}

// =====================================
// AUTO RECONNECT
// =====================================

setInterval(async () => {

    if (!autoReconnectEnabled || !ESP_IP) return;

    if (connected || reconnecting || statusBusy) return;

    reconnecting = true;

    connectionStatus.textContent = "Reconnecting...";

    try {

        await checkConnection();

    } finally {

        reconnecting = false;

    }

}, AUTO_RECONNECT_INTERVAL);

// =====================================
// PERIODIC CONNECTION MONITOR
// =====================================

setInterval(() => {

    if (ESP_IP && connected) {

        checkConnection();

    }

}, STATUS_INTERVAL);

// =====================================
// CONNECT BUTTON
// =====================================

connectBtn.addEventListener("click", async () => {

    const ip = espIP.value.trim();

    if (!validIP(ip)) {

        updateConnectionStatus(
            "Disconnected",
            "Invalid IP address"
        );

        return;

    }

    ESP_IP = ip;

    connected = false;

    movement = "S";

    steering = "C";

    emergency = false;

    connectBtn.disabled = true;

    updateConnectionStatus(
        "Connecting...",
        "Checking NodeMCU..."
    );

    await checkConnection(true);

    connectBtn.disabled = false;

});

// =====================================
// INITIALIZE MEDIAPIPE
// =====================================

async function initializeFaceDetection() {

    cameraStatus.textContent =
        "Loading face detection...";

    try {

        const vision = await FilesetResolver.forVisionTasks(
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
        );

        landmarker = await FaceLandmarker.createFromOptions(
            vision,
            {

                baseOptions: {

                    modelAssetPath:
                        "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",

                    delegate: "CPU"

                },

                runningMode: "VIDEO",

                numFaces: 1

            }
        );

        return true;

    } catch (error) {

        console.error("MediaPipe error:", error);

        cameraStatus.textContent =
            "Face detection initialization failed";

        return false;

    }

}

// =====================================
// START WEBCAM
// =====================================

async function startWebcam() {

    if (detecting) return;

    try {

        if (!navigator.mediaDevices?.getUserMedia) {

            throw new Error(
                "Camera requires HTTPS or localhost"
            );

        }

        startCamera.disabled = true;

        cameraStatus.textContent = "Starting camera...";

        cameraStream = await navigator.mediaDevices.getUserMedia({

            video: {

                width: 640,

                height: 480,

                facingMode: "user"

            },

            audio: false

        });

        video.srcObject = cameraStream;

        await video.play();

        const ready = await initializeFaceDetection();

        if (!ready) {

            throw new Error("Face detection not ready");

        }

        detecting = true;

        cameraStatus.textContent = "Camera running";

        detectFace();

    } catch (error) {

        console.error("Camera error:", error);

        if (cameraStream) {

            cameraStream.getTracks().forEach(
                track => track.stop()
            );

            cameraStream = null;

        }

        video.srcObject = null;

        startCamera.disabled = false;

        cameraStatus.textContent = error.message;

    }

}

startCamera.addEventListener(
    "click",
    startWebcam
);

// =====================================
// FACE DETECTION
// =====================================

function detectFace() {

    if (!detecting || !landmarker) return;

    if (video.readyState >= 2) {

        try {

            const results = landmarker.detectForVideo(
                video,
                performance.now()
            );

            if (
                results.faceLandmarks &&
                results.faceLandmarks.length > 0
            ) {

                const points = results.faceLandmarks[0];

                const nose = points[1];

                const leftSide = points[234];

                const rightSide = points[454];

                const center =
                    (leftSide.x + rightSide.x) / 2;

                const width =
                    Math.abs(rightSide.x - leftSide.x);

                if (width > 0.001) {

                    const offset =
                        ((nose.x - center) / width) * FACE_SIGN;

                    faceVisible = true;

                    lastFaceTime = Date.now();

                    if (offset > THRESHOLD) {

                        steering = "R";

                        faceDirection.textContent = "RIGHT";

                    }

                    else if (offset < -THRESHOLD) {

                        steering = "L";

                        faceDirection.textContent = "LEFT";

                    }

                    else {

                        steering = "C";

                        faceDirection.textContent = "CENTER";

                    }

                    faceStatus.textContent = "Face detected";

                }

            }

            else {

                faceVisible = false;

                steering = "C";

                movement = "S";

                faceDirection.textContent = "CENTER";

                faceStatus.textContent = "Face not detected";

            }

        }

        catch (error) {

            console.error("Detection error:", error);

        }

    }

    requestAnimationFrame(detectFace);

}

// =====================================
// SEND COMMAND TO NODEMCU
// =====================================

async function sendCommand(force = false) {

    if (!ESP_IP || !connected || commandBusy) return;

    const safeMovement =
        emergency || !faceVisible ? "S" : movement;

    const safeSteering =
        safeMovement === "S" ? "C" : steering;

    const command =
        safeMovement + ":" + safeSteering;

    const now = Date.now();

    if (
        !force &&
        command === lastSent &&
        now - lastSendTime < COMMAND_INTERVAL
    ) {

        return;

    }

    commandBusy = true;

    try {

        const response = await requestESP(
            `/cmd?m=${safeMovement}&d=${safeSteering}`
        );

        const result = await response.text();

        if (result.trim() !== "OK") {

            throw new Error("Invalid command response");

        }

        lastSent = command;

        lastSendTime = Date.now();

        movementStatus.textContent =
            safeMovement === "F" ? "FORWARD" :
            safeMovement === "B" ? "BACKWARD" :
            "STOPPED";

    }

    catch (error) {

        console.error("Command error:", error);

        movement = "S";

        movementStatus.textContent = "STOPPED";

        updateConnectionStatus(
            "Checking...",
            "Communication interrupted. Checking NodeMCU..."
        );

        // Next connection monitor verifies connectivity.

    }

    finally {

        commandBusy = false;

    }

}

// =====================================
// COMMAND HEARTBEAT
// =====================================

setInterval(() => {

    if (connected) {

        sendCommand();

    }

}, COMMAND_INTERVAL);

// =====================================
// MOVEMENT BUTTONS
// =====================================

function holdButton(id, command) {

    const button = document.getElementById(id);

    button.addEventListener("pointerdown", event => {

        event.preventDefault();

        if (!connected || !faceVisible || emergency) return;

        button.setPointerCapture(event.pointerId);

        movement = command;

    });

    function release() {

        movement = "S";

    }

    button.addEventListener("pointerup", release);

    button.addEventListener("pointercancel", release);

    button.addEventListener("lostpointercapture", release);

}

holdButton("forward", "F");

holdButton("backward", "B");

// =====================================
// EMERGENCY STOP
// =====================================

function emergencyStop() {

    emergency = true;

    movement = "S";

    steering = "C";

    sendCommand(true);

}

document.getElementById("emergency")
    .addEventListener("click", emergencyStop);

// =====================================
// KEYBOARD CONTROLS
// =====================================

document.addEventListener("keydown", event => {

    const key = event.key.toUpperCase();

    if (["F", "B", "E"].includes(key)) {

        event.preventDefault();

    }

    if (event.repeat) return;

    if (key === "E") {

        emergencyStop();

        return;

    }

    if (!connected || !faceVisible || emergency) return;

    if (key === "F") movement = "F";

    if (key === "B") movement = "B";

});

document.addEventListener("keyup", event => {

    const key = event.key.toUpperCase();

    if (key === "F" || key === "B") {

        movement = "S";

    }

});

// =====================================
// BROWSER FOCUS LOST
// =====================================

window.addEventListener("blur", emergencyStop);

// =====================================
// FACE LOST FAIL-SAFE
// =====================================

setInterval(() => {

    if (
        faceVisible &&
        Date.now() - lastFaceTime > 500
    ) {

        faceVisible = false;

        movement = "S";

        steering = "C";

        faceStatus.textContent = "Face not detected";

        faceDirection.textContent = "CENTER";

    }

}, 200);

// =====================================
// INITIAL SAFE STATE
// =====================================

movement = "S";

steering = "C";

movementStatus.textContent = "STOPPED";

connectionStatus.textContent = "Disconnected";

