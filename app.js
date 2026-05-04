// app.js

// DOM Elements
const formConnect = document.getElementById('connect-form');
const inputHost = document.getElementById('host');
const inputPort = document.getElementById('port');
const inputUsername = document.getElementById('username');
const inputPassword = document.getElementById('password');
const inputGroupName = document.getElementById('group-name');
const inputDeviceName = document.getElementById('device-name');
const btnConnect = document.getElementById('btn-connect');
const btnDisconnect = document.getElementById('btn-disconnect');

const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');

const publishForm = document.getElementById('publish-form');
const inputTopic = document.getElementById('topic');
const inputPayload = document.getElementById('payload');
const btnPublish = document.getElementById('btn-publish');

const tabBtns = document.querySelectorAll('.tab-btn');
const presetBtns = document.querySelectorAll('.preset-btn');
const logContainer = document.getElementById('log-container');
const btnClearLogs = document.getElementById('btn-clear-logs');

const inputSubscribeTopic = document.getElementById('subscribe-topic');
const btnSubscribe = document.getElementById('btn-subscribe');
const subsList = document.getElementById('subs-list');

// --- Leaflet Map Init ---
let map = null;
let marker = null;

// Initialize when dom is ready
document.addEventListener('DOMContentLoaded', () => {
    map = L.map('map').setView([37.5665, 126.9780], 5); // Default to Seoul approx
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);
});

// Helper to deeply find lat/lon in payload
function extractCoordinates(obj) {
    if (!obj || typeof obj !== 'object') return null;
    
    const lat = obj.lat ?? obj.latitude ?? obj.Lat ?? obj.Latitude ?? obj.gps_lat ?? obj.gps_lat_sim;
    const lon = obj.lon ?? obj.longitude ?? obj.Lon ?? obj.Longitude ?? obj.gps_lon ?? obj.gps_lon_sim;
    
    if (lat !== undefined && lon !== undefined) {
        return [parseFloat(lat), parseFloat(lon)];
    }
    
    // Check nested objects
    for (const key in obj) {
        if (typeof obj[key] === 'object') {
            const nested = extractCoordinates(obj[key]);
            if (nested) return nested;
        }
    }
    return null;
}

// The required topics based on MqttLink.hpp
const TOPIC_UP_RESPONSE = "upResp";
const TOPIC_UP_PINGRESPONSE = "upPResp";
const TOPIC_UP_NOTIFICATION = "upNoti";

// Default Payloads per command topic
const defaultPayloads = {
    "dwCmd": `{\n  "STT_GetHeartBeat": {\n    "Target": "PH-120",\n    "Value": 1\n  }\n}`,
    "dwPing": `{\n  "ping": "alive"\n}`
};

const jsonPresets = {
    heartbeat: `{\n  "STT_GetHeartBeat": {\n    "Target": "PH-120",\n    "Value": 1\n  }\n}`,
    batcon: `{\n  "STT_SetChargeCmd": {\n    "Target": "PH-120",\n    "BAT_CON": 1\n  }\n}`,
    temp: `{\n  "STT_GetCunaTemp": {\n    "Target": "PH-120"\n  }\n}`
};

// --- Native Bridge Helper ---
function sendToNative(action, payload = {}) {
    const msg = JSON.stringify({ action, ...payload });

    // 1. React Native Bridge
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(msg);
        return true;
    } 

    // 2. Python PyQt5 Bridge (Using Console Interception)
    if (window.pyqtBridge) {
        console.info("PYQT_BRIDGE:" + msg);
        return true;
    }

    console.warn(`[No WebView Bridge] Action dispatched: ${action}`, payload);
    return false;
}

// Listen for incoming messages from React Native Host
window.addEventListener("message", (event) => {
    try {
        const data = JSON.parse(event.data);
        if (data.type === 'MQTT_CONNECTED') {
            updateConnectionStatus('connected');
        } else if (data.type === 'MQTT_DISCONNECTED' || data.type === 'MQTT_ERROR') {
            updateConnectionStatus('disconnected');
            if (data.error) addLog('Error', data.error);
        } else if (data.type === 'MQTT_MESSAGE') {
            addLog(data.topic, data.payload, 'received');
        }
    } catch (e) {
        // Not a JSON message, ignore
    }
});


// --- Connection Logic ---

formConnect.addEventListener('submit', (e) => {
    e.preventDefault();
    const hostUrl = inputHost.value.trim();
    const port = inputPort.value;
    const username = inputUsername.value;
    const password = inputPassword.value;
    const prefix = `${inputGroupName.value.trim()}/${inputDeviceName.value.trim()}/`;

    if (!hostUrl || !port) return;

    updateConnectionStatus('connecting');

    // Inform Native Bridge to subscribe to the default prefixed topics too
    sendToNative('SUBSCRIBE', { topic: `${prefix}${TOPIC_UP_RESPONSE}` });
    sendToNative('SUBSCRIBE', { topic: `${prefix}${TOPIC_UP_PINGRESPONSE}` });
    sendToNative('SUBSCRIBE', { topic: `${prefix}${TOPIC_UP_NOTIFICATION}` });

    subsList.innerHTML = `
        <li>Subscribed: <span class="badge">${prefix}${TOPIC_UP_RESPONSE}</span></li>
        <li>Subscribed: <span class="badge">${prefix}${TOPIC_UP_PINGRESPONSE}</span></li>
        <li>Subscribed: <span class="badge">${prefix}${TOPIC_UP_NOTIFICATION}</span></li>
    `;

    const bridged = sendToNative('CONNECT', { hostUrl, port, username, password });
    
    if (!bridged) {
        addLog('System', 'No WebView Bridge. Mocking connection state..');
        setTimeout(() => updateConnectionStatus('connected'), 1000);
    }
});

btnDisconnect.addEventListener('click', () => {
    const bridged = sendToNative('DISCONNECT');
    if (!bridged) {
        updateConnectionStatus('disconnected');
        addLog('System', 'Disconnected mocked session.');
    }
});

function updateConnectionStatus(status) {
    statusDot.className = 'dot';
    statusDot.classList.add(status);
    
    if (status === 'connected') {
        statusText.textContent = 'Connected (Bridge)';
        btnConnect.classList.add('hidden');
        btnDisconnect.classList.remove('hidden');
        btnPublish.disabled = false;
        
        // Hide form to save space
        formConnect.classList.add('hidden');

        inputHost.disabled = true;
        inputPort.disabled = true;
        inputUsername.disabled = true;
        inputPassword.disabled = true;
    } else if (status === 'disconnected') {
        statusText.textContent = 'Disconnected';
        btnConnect.classList.remove('hidden');
        btnDisconnect.classList.add('hidden');
        btnPublish.disabled = true;
        
        // Show form again
        formConnect.classList.remove('hidden');

        inputHost.disabled = false;
        inputPort.disabled = false;
        inputUsername.disabled = false;
        inputPassword.disabled = false;
    } else if (status === 'connecting') {
        statusText.textContent = 'Connecting...';
        btnConnect.disabled = true;
    }
}

// --- Publish Logic ---

publishForm.addEventListener('submit', (e) => {
    e.preventDefault();

    const topic = inputTopic.value;
    const payload = inputPayload.value;

    try {
        // Validate JSON format
        JSON.parse(payload);
        
        const bridged = sendToNative('PUBLISH', { topic, payload });
        
        if (bridged) {
            addLog(topic, payload, 'sent');
        } else {
            addLog(topic, payload, 'sent (mocked)');
        }

    } catch (e) {
        alert("Invalid JSON format in payload.\nPlease check and try again.");
    }
});

// --- UI Interaction Logic ---

tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        tabBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        const target = btn.dataset.target; // "telemetry" -> dwCmd, "ping" -> dwPing
        const prefix = `${inputGroupName.value.trim()}/${inputDeviceName.value.trim()}/`;
        
        if (target === 'telemetry') {
            inputTopic.value = `${prefix}dwCmd`;
            inputPayload.value = defaultPayloads["dwCmd"];
        } else {
            inputTopic.value = `${prefix}dwPing`;
            inputPayload.value = defaultPayloads["dwPing"];
        }
    });
});

presetBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        const presetKey = btn.dataset.preset;
        const prefix = `${inputGroupName.value.trim()}/${inputDeviceName.value.trim()}/`;
        if (jsonPresets[presetKey]) {
            inputPayload.value = jsonPresets[presetKey];
            inputTopic.value = `${prefix}dwCmd`; 
        }
    });
});

btnSubscribe.addEventListener('click', () => {
    const customTopic = inputSubscribeTopic.value.trim();
    if (!customTopic) return;

    // Dispatch to Native to actually subscribe
    const bridged = sendToNative('SUBSCRIBE', { topic: customTopic });
    
    // Add visually to UI
    const li = document.createElement('li');
    li.innerHTML = `Subscribed: <span class="badge">${customTopic}</span>`;
    subsList.appendChild(li);

    addLog('System', `Requested Follow on: ${customTopic} ${!bridged ? '(mocked)' : ''}`);
    inputSubscribeTopic.value = '';
});

btnClearLogs.addEventListener('click', () => {
    logContainer.innerHTML = '<div class="log-empty-state">No messages yet. Connect to start listening.</div>';
});

function addLog(topic, payload, direction = 'received') {
    const emptyState = document.querySelector('.log-empty-state');
    if (emptyState) {
        emptyState.remove();
    }

    const timeString = new Date().toLocaleTimeString();
    let formattedPayload = payload;
    
    // Try to format JSON beautifully if possible
    try {
        const obj = JSON.parse(payload);
        formattedPayload = JSON.stringify(obj, null, 2);
        
        // If received, try to parse coordinates!
        if (direction === 'received' && map) {
            const coords = extractCoordinates(obj);
            if (coords && !isNaN(coords[0]) && !isNaN(coords[1])) {
                if (!marker) {
                    marker = L.marker(coords).addTo(map);
                    map.setView(coords, 15);
                } else {
                    marker.setLatLng(coords);
                    map.panTo(coords);
                }
            }
        }

    } catch (e) {}

    const div = document.createElement('div');
    div.className = `log-item ${direction === 'sent' ? 'sent' : 'received'}`;
    
    div.innerHTML = `
        <div class="log-meta">
            <span class="log-topic">${direction === 'sent' ? '&#8593; To' : '&#8595; From'}: ${topic}</span>
            <span class="log-time">${timeString}</span>
        </div>
        <div class="log-payload">${formattedPayload.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</div>
    `;

    logContainer.appendChild(div);
    logContainer.scrollTop = logContainer.scrollHeight;
}
