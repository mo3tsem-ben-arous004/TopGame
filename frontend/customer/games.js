// ==================== CONFIGURATION ====================
const API_URL = window.location.origin; // Dynamically get server URL
let socket;
let devices = [];
let selectedDevice = null;
let currentFilter = 'all';

// ==================== INITIALIZATION ====================
document.addEventListener('DOMContentLoaded', () => {
    // 1. Get Table Number
    const params = new URLSearchParams(window.location.search);
    const tableNum = params.get('table') || '?';
    document.getElementById('tableNumber').textContent = tableNum;

    // 2. Initialize WebSocket
    initWebSocket();

    // 3. Load Devices
    loadDevices();

    // 4. Setup Event Listeners
    setupEventListeners();

    // 5. Set Default Time
    setDefaultTime();
});

// ==================== WEBSOCKET ====================
function initWebSocket() {
    socket = io(API_URL);

    socket.on('connect', () => console.log('✅ Connected to WebSocket'));

    socket.on('device_status_changed', (updatedDevice) => {
        // Update local data and re-render without full reload if possible, 
        // using simple find & update
        const index = devices.findIndex(d => d.id === updatedDevice.id);
        if (index !== -1) {
            devices[index] = updatedDevice;
            renderDevices();
        } else {
            loadDevices();
        }
    });

    socket.on('booking_activated', (data) => {
        if (data.table_number == getTableNumber()) {
            showToast('✅ تم تفعيل حجزك، ابدأ اللعب!');
        }
    });
}

// ==================== DATA FETCHING ====================
async function loadDevices() {
    const grid = document.getElementById('devicesGrid');
    
    try {
        const response = await fetch(`${API_URL}/api/devices`);
        const data = await response.json();

        if (data.success) {
            devices = data.devices;
            renderDevices();
        } else {
            grid.innerHTML = `<div style="text-align:center; color: #ef4444;">❌ فشل تحميل الأجهزة: ${data.error}</div>`;
        }
    } catch (error) {
        console.error(error);
        grid.innerHTML = `<div style="text-align:center; color: #ef4444;">❌ خطأ في الاتصال بالخادم</div>`;
    }
}

// ==================== RENDERING ====================
function renderDevices() {
    const grid = document.getElementById('devicesGrid');
    
    // Filter
    const filtered = currentFilter === 'all' 
        ? devices 
        : devices.filter(d => d.device_type === currentFilter);

    if (filtered.length === 0) {
        grid.innerHTML = `<div style="text-align:center; grid-column:1/-1; color: var(--text-muted); padding:3rem;">لا توجد أجهزة مطابقة لهذا التصنيف 😕</div>`;
        return;
    }

    grid.innerHTML = filtered.map(device => {
        // Status Logic
        let statusClass = 'available';
        let statusText = 'متاح';
        let btnText = 'احجز الآن';
        let btnClass = 'btn-available'; // custom class for gradient
        let timeRemainingHtml = '';

        if (device.status === 'occupied') {
            statusClass = 'occupied';
            statusText = 'مشغول';
            btnText = 'حجز لاحقاً';
            btnClass = 'btn-occupied';
            
            if (device.current_session_end) {
                const remaining = getTimeRemaining(device.current_session_end);
                if (remaining) {
                     timeRemainingHtml = `
                        <div style="font-size: 0.85rem; color: #fbbf24; margin: 5px 0; background: rgba(251, 191, 36, 0.1); padding: 4px; border-radius: 8px;">
                            ⏳ ينتهي بعد ${remaining}
                        </div>
                    `;
                }
            }
        } else if (device.status === 'maintenance') {
            statusClass = 'maintenance';
            statusText = 'صيانة';
            btnText = 'غير متاح';
            btnClass = 'btn-occupied';
        }

        return `
            <div class="device-card">
                <div class="device-status status-${statusClass}">${statusText}</div>
                
                <div style="text-align: center;">
                    <span class="device-icon">${getIcon(device.device_type)}</span>
                </div>

                <div class="device-info">
                    <h3>${device.name}</h3>
                    <p>${device.device_type} • ${device.device_number || '#'}</p>
                    ${timeRemainingHtml}
                </div>

                <div class="device-price">
                    ${device.price_per_hour} د.ل <span style="font-size: 0.8rem; font-weight: normal; color: var(--text-muted);">/ ساعة</span>
                </div>

                <button class="device-action ${btnClass}" 
                    onclick="openBookingModal(${device.id})" 
                    ${device.status === 'maintenance' ? 'disabled' : ''}>
                    ${btnText}
                </button>
            </div>
        `;
    }).join('');
}

function getIcon(type) {
    if (type.toLowerCase().includes('ps5')) return '🎮';
    if (type.toLowerCase().includes('ps4')) return '🕹️';
    if (type.toLowerCase().includes('xbox')) return '❎';
    if (type.toLowerCase().includes('pc')) return '💻';
    return '🎮';
}

function getTimeRemaining(endTimeStr) {
    const end = new Date(endTimeStr);
    const now = new Date();
    const diff = end - now; // ms
    if (diff <= 0) return null;
    
    const mins = Math.ceil(diff / 60000);
    if (mins >= 60) {
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return `${h}س ${m}د`;
    }
    return `${mins} دقيقة`;
}

// ==================== BOOKING FLOW ====================
function openBookingModal(deviceId) {
    selectedDevice = devices.find(d => d.id === deviceId);
    if (!selectedDevice) return;

    const modalTitle = document.getElementById('bookingDeviceInfo');
    modalTitle.innerHTML = `
        <div style="font-size:1.2rem;">${selectedDevice.name}</div>
        <div style="font-size:0.9rem; font-weight:normal; opacity:0.8;">(${selectedDevice.device_type})</div>
    `;

    // Handle Occupied State
    const startTimeInput = document.getElementById('bookingStartTime');
    let defaultStart = new Date();
    
    // Reset any previous warning
    const existingWarning = document.getElementById('bookingWarning');
    if (existingWarning) existingWarning.remove();

    if (selectedDevice.status === 'occupied' && selectedDevice.current_session_end) {
        const endTime = new Date(selectedDevice.current_session_end);
        
        // If end time is in future
        if (endTime > new Date()) {
            defaultStart = endTime; // Set default start to when it becomes free
            
            const warningDiv = document.createElement('div');
            warningDiv.id = 'bookingWarning';
            warningDiv.style.cssText = 'background: rgba(251, 191, 36, 0.15); color: #fbbf24; padding: 10px; border-radius: 8px; margin-bottom: 15px; font-size: 0.9rem; border: 1px solid rgba(251, 191, 36, 0.3);';
            warningDiv.innerHTML = `
                ⚠️ هذا الجهاز مشغول حالياً.
                <br>
                سينتهي الحجز الحالي في <b>${endTime.toLocaleTimeString('ar-EG', {hour:'2-digit', minute:'2-digit'})}</b>.
            `;
            modalTitle.after(warningDiv);
        }
    }

    // Set Default Time (HH:mm)
    // If occupied until later today, use that time for defaultStart
    if (selectedDevice.status === 'occupied' && selectedDevice.current_session_end) {
        const endTime = new Date(selectedDevice.current_session_end);
        const now = new Date();
        if (endTime > now && endTime.getDate() === now.getDate()) {
            defaultStart = endTime;
        }
    }
    
    // Format to HH:mm
    const hours = String(defaultStart.getHours()).padStart(2, '0');
    const minutes = String(defaultStart.getMinutes()).padStart(2, '0');
    startTimeInput.value = `${hours}:${minutes}`;

    document.getElementById('bookingModal').classList.add('active');
    
    // Reset Duration
    document.getElementById('bookingDuration').value = "60";
    calculatePrice();
}

function calculatePrice() {
    if (!selectedDevice) return;
    const duration = document.getElementById('bookingDuration').value;
    const priceDisplay = document.getElementById('priceValue');

    if (duration === 'open') {
        priceDisplay.textContent = 'حسب الوقت'; 
        return;
    }

    const hours = parseInt(duration) / 60;
    const total = selectedDevice.price_per_hour * hours;
    priceDisplay.textContent = total.toFixed(2);
}

async function submitBooking() {
    if (!selectedDevice) return;

    const timeInput = document.getElementById('bookingStartTime').value;
    const durationInput = document.getElementById('bookingDuration').value;

    if (!timeInput) {
        showToast('⚠️ يرجى تحديد وقت البدء', true);
        return;
    }

    // Construct Date from Time
    const now = new Date();
    const [hours, minutes] = timeInput.split(':').map(Number);
    const startTime = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes);

    // If time is in the past (allow 5 min buffer)
    if (startTime < new Date(now.getTime() - 5 * 60000)) {
        showToast('⚠️ لا يمكن الحجز في الماضي', true);
        return;
    }

    const payload = {
        device_id: selectedDevice.id,
        table_number: getTableNumber(),
        start_time: startTime.toISOString(),
        duration_minutes: durationInput === 'open' ? 60 : parseInt(durationInput), // Default 60 for open for logic
        player_name: `Table ${getTableNumber()}` // Default name
    };

    try {
        const res = await fetch(`${API_URL}/api/bookings`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(payload)
        });

        const data = await res.json();

        if (data.success) {
            closeModal('bookingModal');
            showTokenModal(data.booking);
            showToast('✅ تم الحجز بنجاح');
            loadDevices(); // Refresh
        } else {
            showToast('❌ ' + (data.error || 'فشل الحجز'), true);
        }

    } catch (err) {
        console.error(err);
        showToast('❌ خطأ في النظام', true);
    }
}

// ==================== TOKEN & UTILS ====================
function showTokenModal(booking) {
    document.getElementById('tokenDeviceName').textContent = booking.device ? booking.device.name : selectedDevice.name;
    document.getElementById('tokenCode').textContent = booking.booking_code;
    
    // Format Time
    const start = new Date(booking.start_time);
    const startStr = start.toLocaleTimeString('ar-EG', {hour: '2-digit', minute:'2-digit'});
    document.getElementById('tokenStart').textContent = startStr;

    const duration = booking.duration_minutes;
    document.getElementById('tokenDuration').textContent = `${duration} دقيقة`;

    document.getElementById('tokenModal').classList.add('active');
}

function setDefaultTime() {
    const now = new Date();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    document.getElementById('bookingStartTime').value = `${hours}:${minutes}`;
}

function getTableNumber() {
    const params = new URLSearchParams(window.location.search);
    return params.get('table') || '1';
}

function showToast(msg, isError = false) {
    const toast = document.getElementById('toast');
    toast.innerHTML = `<span style="margin-left:8px;">${isError ? '❌' : '✅'}</span> ${msg}`;
    if (isError) toast.style.background = 'rgba(239, 68, 68, 0.9)';
    else toast.style.background = 'rgba(16, 185, 129, 0.9)';
    
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
}

function closeModal(id) {
    document.getElementById(id).classList.remove('active');
}

function setupEventListeners() {
    // Tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            // Remove active class
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            // Add active
            e.target.classList.add('active');
            // Filter
            currentFilter = e.target.dataset.type;
            renderDevices();
        });
    });
}
