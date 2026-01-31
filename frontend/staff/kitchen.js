const API_URL = window.location.origin;
let socket;
let orders = [];

document.addEventListener('DOMContentLoaded', () => {
    initClock();
    initWebSocket();
    loadOrders();
    
    // Refresh every 30 seconds just in case
    setInterval(loadOrders, 30000);
});

function initClock() {
    const updateTime = () => {
        const now = new Date();
        document.getElementById('clock').textContent = now.toLocaleTimeString('en-US', {hour12: false});
    };
    updateTime();
    setInterval(updateTime, 1000);
}

function initWebSocket() {
    socket = io(API_URL);
    
    socket.on('connect', () => {
        console.log('✅ Connected to server');
    });
    
    socket.on('new_order', (order) => {
        playNotificationSound();
        loadOrders();
    });
    
    socket.on('order_status_update', () => {
        loadOrders();
    });
}

function playNotificationSound() {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    
    // Ding-dong sound
    oscillator.frequency.setValueAtTime(600, audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(400, audioContext.currentTime + 0.1);
    
    gainNode.gain.setValueAtTime(0.5, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
    
    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 0.5);
}

async function loadOrders() {
    const loading = document.getElementById('loading');
    const grid = document.getElementById('kitchenGrid');
    const empty = document.getElementById('emptyState');
    
    try {
        const response = await fetch(`${API_URL}/api/orders?status=all`); 
        // fetch all, but we will filter in JS for active ones
        
        const data = await response.json();
        
        if (data.success) {
            // Filter only New and Preparing orders
            orders = data.orders.filter(o => ['new', 'preparing'].includes(o.status));
            
            // Sort: Preparings first, then New (or by time)
            // Let's sort by time actually, old first
            orders.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
            
            renderOrders();
            
            if (loading) loading.style.display = 'none';
        }
    } catch (error) {
        console.error('Error loading orders:', error);
    }
}

function renderOrders() {
    const grid = document.getElementById('kitchenGrid');
    const empty = document.getElementById('emptyState');
    
    if (orders.length === 0) {
        grid.style.display = 'none';
        empty.style.display = 'block';
        return;
    }
    
    grid.style.display = 'grid';
    empty.style.display = 'none';
    
    grid.innerHTML = orders.map(order => createOrderCard(order)).join('');
}

function createOrderCard(order) {
    const isNew = order.status === 'new';
    const statusClass = isNew ? 'status-new' : 'status-preparing';
    const timeAgo = getTimeAgo(new Date(order.created_at));
    
    // Button Logic
    let buttonHtml = '';
    if (isNew) {
        buttonHtml = `<button class="btn-action btn-start" onclick="updateStatus(${order.id}, 'preparing')"><span>🔥</span> بدء التحضير</button>`;
    } else {
        buttonHtml = `<button class="btn-action btn-finish" onclick="updateStatus(${order.id}, 'ready')"><span>✅</span> جاهز للتقديم</button>`;
    }

    return `
        <div class="kitchen-card ${statusClass}">
            <div class="card-header">
                <div class="table-badge">طاولة ${order.table_number}</div>
                <div class="time-ago">🕒 ${timeAgo}</div>
            </div>
            
            <div class="order-items">
                ${order.items.map(item => `
                    <div class="item-row">
                        <div style="display:flex; align-items:center; gap:10px; flex:1;">
                            <div class="item-qty">${item.quantity}</div>
                            <span style="font-weight:600;">${item.menu_item.name_ar}</span>
                        </div>
                    </div>
                `).join('')}
                ${order.notes ? `<div style="margin-top:10px; background:rgba(255,255,0,0.1); padding:10px; border-radius:8px; color:#fde047;">📝 ${order.notes}</div>` : ''}
            </div>
            
            <div class="card-actions">
                ${buttonHtml}
            </div>
        </div>
    `;
}

function getTimeAgo(date) {
    const seconds = Math.floor((new Date() - date) / 1000);
    if (seconds < 60) return 'الآن';
    const minutes = Math.floor(seconds / 60);
    return `منذ ${minutes} دقيقة`;
}

async function updateStatus(orderId, newStatus) {
    try {
        const response = await fetch(`${API_URL}/api/orders/${orderId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus })
        });
        
        const data = await response.json();
        if (data.success) {
            loadOrders(); // proper refresh
        }
    } catch (error) {
        console.error('Error updating status:', error);
    }
}
