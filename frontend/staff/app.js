const API_URL = window.location.origin;
let socket;
let currentFilter = 'all';
let currentView = 'orders';
let currentBookingFilter = 'all';
let currentDateFilter = 'today'; // New: Date filter state
let customDateRange = { from: null, to: null }; // New: Custom date range
let orders = [];
let menuItems = [];
let devices = [];
let bookings = [];
let invoices = [];

document.addEventListener('DOMContentLoaded', () => {
    initWebSocket();
    loadOrders();
    loadMenu();
    loadDevices();
    loadDevices();
    loadBookings();
    loadInvoices();
    setupEventListeners();
    if (document.getElementById('posResizer')) initPOSResizer();
});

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

    socket.on('new_booking', (booking) => {
        playNotificationSound();
        loadBookings();
    });

    socket.on('device_status_changed', () => {
        loadDevices();
    });

    socket.on('booking_activated', () => {
        loadBookings();
    });

    socket.on('session_expired', (data) => {
        console.log('⏰ Session expired:', data);
        playNotificationSound();
        loadBookings();
        loadDevices();
        alert(`⏰ انتهت الجلسة!\n\nالجهاز: ${data.device_name}\nرمز الحجز: ${data.booking_code}\n\nالجهاز متاح الآن للحجز.`);
    });

    socket.on('session_ending_soon', (data) => {
        console.log('⚠️ Session ending soon:', data);
        if (currentView === 'bookings') {
            // Show warning notification
            const notification = document.createElement('div');
            notification.className = 'timeout-warning';
            notification.innerHTML = `
                <div style="background: var(--primary); color: white; padding: 1.2rem; border-radius: 1rem; margin: 0.5rem; box-shadow: 0 10px 30px var(--primary-glow); border: 1px solid rgba(255,255,255,0.1);">
                    ⚠️ <strong>${data.device_name}</strong> - الجلسة ستنتهي بعد ${data.minutes_remaining} دقيقة
                </div>
            `;
            document.body.appendChild(notification);
            setTimeout(() => notification.remove(), 5000);
        }
    });
}

// ==================== ORDERS LOGIC ====================

async function loadOrders() {
    const loading = document.getElementById('loading');
    const ordersGrid = document.getElementById('ordersGrid');
    
    try {
        if (loading) loading.style.display = 'block';
        
        const response = await fetch(`${API_URL}/api/orders`);
        const data = await response.json();
        
        if (data.success) {
            orders = data.orders;
            updateBadges();
            if (currentView === 'orders') renderOrders();
        }
    } catch (error) {
        console.error('Error loading orders:', error);
    } finally {
        if (loading) loading.style.display = 'none';
    }
}

function renderOrders() {
    const ordersGrid = document.getElementById('ordersGrid');
    const emptyState = document.getElementById('emptyState');
    
    let filteredOrders = orders;
    
    // Apply date filter first
    filteredOrders = applyDateFilter(filteredOrders);
    
    // Then apply status filter if not 'all'
    if (currentFilter !== 'all') {
        filteredOrders = filteredOrders.filter(o => o.status === currentFilter);
    }
    
    if (filteredOrders.length === 0) {
        ordersGrid.style.display = 'none';
        emptyState.style.display = 'block';
        return;
    }
    
    ordersGrid.style.display = 'grid';
    emptyState.style.display = 'none';
    
    ordersGrid.innerHTML = filteredOrders.map(order => {
        const orderDate = new Date(order.created_at);
        const formattedDate = orderDate.toLocaleDateString('ar-EG', { 
            year: 'numeric', 
            month: 'long', 
            day: 'numeric' 
        });
        const formattedTime = orderDate.toLocaleTimeString('ar-EG', { 
            hour: '2-digit', 
            minute: '2-digit' 
        });
        
        return `
        <div class="order-card">
            <div class="order-header">
                <div class="order-table">طاولة ${order.table_number}</div>
                <div class="order-status status-${order.status}">
                    ${getStatusText(order.status)}
                </div>
            </div>
            
            <div class="order-meta" style="padding: 8px 12px; background: rgba(255,255,255,0.02); border-bottom: 1px solid rgba(255,255,255,0.05); display: flex; justify-content: space-between; font-size: 0.85rem; color: var(--text-muted);">
                <span>📅 ${formattedDate}</span>
                <span>🕐 ${formattedTime}</span>
            </div>
            
            <div class="order-items">
                ${order.items.map(item => `
                    <div class="order-item">
                        <span>${item.menu_item.name_ar} × ${item.quantity}</span>
                        <span>${item.price} د.ل</span>
                    </div>
                `).join('')}
            </div>
            
            <div class="order-total">
                <span>المجموع</span>
                <span>${order.total_price} د.ل</span>
            </div>
            
            <div class="order-actions">
                ${getActionButtons(order)}
            </div>
        </div>
    `;
    }).join('');
}

function getStatusText(status) {
    const statusMap = {
        'new': 'جديد',
        'preparing': 'قيد التحضير',
        'ready': 'جاهز',
        'completed': 'مكتمل'
    };
    return statusMap[status] || status;
}

function getActionButtons(order) {
    if (order.status === 'new') {
        return `<button class="action-btn btn-preparing" onclick="updateStatus(${order.id}, 'preparing')">بدء التحضير</button>`;
    } else if (order.status === 'preparing') {
        return `<button class="action-btn btn-ready" onclick="updateStatus(${order.id}, 'ready')">جاهز</button>`;
    } else if (order.status === 'ready') {
        return `
            <button class="action-btn btn-complete" onclick="updateStatus(${order.id}, 'completed')">إكمال</button>
            <button class="action-btn btn-secondary" onclick="generateInvoiceForOrder(${order.id})" style="background: #10b981; margin-right: 5px;">🧾 فاتورة</button>
        `;
    } else if (order.status === 'completed') {
        return `<button class="action-btn btn-secondary" onclick="generateInvoiceForOrder(${order.id})" style="background: #4b5563;">🧾 فاتورة</button>`;
    }
    return '';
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
            loadOrders();
        }
    } catch (error) {
        console.error('Error updating status:', error);
    }
}

function updateBadges() {
    document.getElementById('badgeAll').textContent = orders.length;
    document.getElementById('badgeNew').textContent = orders.filter(o => o.status === 'new').length;
    document.getElementById('badgePreparing').textContent = orders.filter(o => o.status === 'preparing').length;
    document.getElementById('badgeReady').textContent = orders.filter(o => o.status === 'ready').length;
}

// ==================== MENU MANAGEMENT LOGIC ====================

async function loadMenu() {
    try {
        const response = await fetch(`${API_URL}/api/menu`);
        const data = await response.json();
        
        if (data.success) {
            menuItems = data.items;
            if (currentView === 'menu') renderMenuTable();
        }
    } catch (error) {
        console.error('Error loading menu:', error);
    }
}

function renderMenuTable() {
    const tbody = document.getElementById('menuTableBody');
    tbody.innerHTML = menuItems.map(item => `
        <tr>
            <td><img src="${item.image_url}" class="item-thumb" onerror="this.src='/assets/logo.jpg'"></td>
            <td>
                <div>${item.name_ar}</div>
                <small style="color:var(--text-secondary)">${item.name_en}</small>
            </td>
            <td>${item.price} د.ل</td>
            <td>${getCategoryBadge(item.category)}</td>
            <td>
                <label class="switch">
                    <input type="checkbox" ${item.available ? 'checked' : ''} onchange="toggleAvailability(${item.id})">
                    <span class="slider"></span>
                </label>
            </td>
            <td>
                <button class="delete-btn" onclick="deleteItem(${item.id})">🗑️ حذف</button>
            </td>
        </tr>
    `).join('');
}

function getCategoryBadge(category) {
    const badges = {
        'drinks': '☕ مشروبات',
        'snacks': '🍟 وجبات',
        'extras': '➕ إضافات'
    };
    return badges[category] || category;
}

async function toggleAvailability(itemId) {
    try {
        await fetch(`${API_URL}/api/menu/${itemId}/availability`, { method: 'PUT' });
    } catch (error) {
        console.error('Error toggling availability:', error);
    }
}

async function deleteItem(itemId) {
    if (!confirm('هل أنت متأكد من حذف هذا العنصر؟')) return;
    
    try {
        const response = await fetch(`${API_URL}/api/menu/${itemId}`, { method: 'DELETE' });
        const data = await response.json();
        if (data.success) {
            loadMenu();
        } else {
            alert('فشل الحذف: ' + data.error);
        }
    } catch (error) {
        console.error('Error deleting item:', error);
    }
}

// ==================== DATE FILTER LOGIC ====================

function applyDateFilter(ordersList) {
    const now = new Date();
    
    switch (currentDateFilter) {
        case 'today':
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            const tomorrow = new Date(today);
            tomorrow.setDate(tomorrow.getDate() + 1);
            return ordersList.filter(o => {
                const orderDate = new Date(o.created_at);
                return orderDate >= today && orderDate < tomorrow;
            });
            
        case 'week':
            const weekStart = new Date(now);
            weekStart.setDate(now.getDate() - now.getDay()); // Start of week (Sunday)
            weekStart.setHours(0, 0, 0, 0);
            const weekEnd = new Date(weekStart);
            weekEnd.setDate(weekStart.getDate() + 7);
            return ordersList.filter(o => {
                const orderDate = new Date(o.created_at);
                return orderDate >= weekStart && orderDate < weekEnd;
            });
            
        case 'month':
            const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
            const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
            return ordersList.filter(o => {
                const orderDate = new Date(o.created_at);
                return orderDate >= monthStart && orderDate < monthEnd;
            });
            
        case 'year':
            const yearStart = new Date(now.getFullYear(), 0, 1);
            const yearEnd = new Date(now.getFullYear() + 1, 0, 1);
            return ordersList.filter(o => {
                const orderDate = new Date(o.created_at);
                return orderDate >= yearStart && orderDate < yearEnd;
            });
            
        case 'custom':
            if (customDateRange.from && customDateRange.to) {
                const fromDate = new Date(customDateRange.from);
                fromDate.setHours(0, 0, 0, 0);
                const toDate = new Date(customDateRange.to);
                toDate.setHours(23, 59, 59, 999);
                return ordersList.filter(o => {
                    const orderDate = new Date(o.created_at);
                    return orderDate >= fromDate && orderDate <= toDate;
                });
            }
            return ordersList;
            
        default:
            return ordersList;
    }
}

// ==================== UI & NAVIGATION ====================

function switchView(view) {
    currentView = view;
    
    // Update Sidebar Navigation
    document.querySelectorAll('.nav-btn').forEach(btn => {
        if (btn.dataset.view) {
            btn.classList.toggle('active', btn.dataset.view === view);
        } else {
            btn.classList.remove('active');
        }
    });



    // Sidebar is always collapsed now as per user request
    const sidebar = document.querySelector('.sidebar');
    if (sidebar) {
        sidebar.classList.add('collapsed');
    }

    // Show/Hide Sections
    document.getElementById('ordersView').style.display = view === 'orders' ? 'block' : 'none';
    document.getElementById('menuView').style.display = view === 'menu' ? 'block' : 'none';
    document.getElementById('devicesView').style.display = view === 'devices' ? 'block' : 'none';
    document.getElementById('bookingsView').style.display = view === 'bookings' ? 'block' : 'none';
    document.getElementById('qrView').style.display = view === 'qr' ? 'block' : 'none';
    document.getElementById('analyticsView').style.display = view === 'analytics' ? 'block' : 'none';
    document.getElementById('invoicesView').style.display = view === 'invoices' ? 'block' : 'none';
    
    // POS View
    if (document.getElementById('posView')) {
        document.getElementById('posView').style.display = view === 'pos' ? 'block' : 'none';
    }
    
    if (view === 'orders') renderOrders();
    if (view === 'menu') renderMenuTable();
    if (view === 'devices') renderDevicesTable();
    if (view === 'bookings') renderBookings();
    if (view === 'invoices') renderInvoices();
    if (view === 'pos') renderPOS(); // Call POS renderer
    if (view === 'analytics') loadAnalytics();
}

// POS State
let posCart = [];
let holdOrders = [];
let currentPOSCategory = 'all';

async function loadAnalytics() {
    try {
        const params = new URLSearchParams();
        // Use the current date filter from the dashboard
        if (currentDateFilter === 'custom') {
            const from = document.getElementById('dateFrom').value;
            const to = document.getElementById('dateTo').value;
            if (from && to) {
                params.append('start_date', from);
                params.append('end_date', to);
            }
        } else {
            const dates = getDateRange(currentDateFilter);
            if (dates) {
                params.append('start_date', dates.start.toISOString());
                params.append('end_date', dates.end.toISOString());
            }
        }

        const response = await fetch(`${API_URL}/api/analytics?${params.toString()}`);
        const data = await response.json();
        
        if (data.success) {
            renderAnalytics(data);
        }
    } catch (error) {
        console.error('Error loading analytics:', error);
    }
}

function getDateRange(filter) {
    const now = new Date();
    let start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let end = new Date();

    if (filter === 'today') {
        start = new Date(now.setHours(0,0,0,0));
    } else if (filter === 'week') {
        const day = now.getDay();
        const diff = now.getDate() - day + (day === 0 ? -6 : 1);
        start = new Date(now.setDate(diff));
        start.setHours(0,0,0,0);
    } else if (filter === 'month') {
        start = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (filter === 'year') {
        start = new Date(now.getFullYear(), 0, 1);
    } else {
        return null;
    }
    return { start, end };
}

function renderAnalytics(data) {
    const stats = data.stats;
    document.getElementById('totalFoodSales').textContent = `${stats.total_food_sales} د.ل`;
    document.getElementById('totalGamingSales').textContent = `${stats.total_gaming_sales} د.ل`;
    document.getElementById('totalOrdersCount').textContent = stats.total_orders_count;
    document.getElementById('totalBookingsCount').textContent = stats.total_bookings_count;

    // Render Top Items
    const topItemsList = document.getElementById('topItemsList');
    topItemsList.innerHTML = data.top_items.map(item => `
        <div style="display: flex; justify-content: space-between; padding: 0.5rem 0; border-bottom: 1px solid rgba(255,255,255,0.05);">
            <span>${item.name}</span>
            <span style="color: #f59e0b; font-weight: bold;">${item.count} طلب</span>
        </div>
    `).join('') || '<p style="color: #64748b;">لا توجد بيانات اليوم</p>';

    // Render Top Devices
    const topDevicesList = document.getElementById('topDevicesList');
    topDevicesList.innerHTML = data.top_devices.map(device => `
        <div style="display: flex; justify-content: space-between; padding: 0.5rem 0; border-bottom: 1px solid rgba(255,255,255,0.05);">
            <span>${device.name}</span>
            <span style="color: #f59e0b; font-weight: bold;">${device.count} حجز</span>
        </div>
    `).join('') || '<p style="color: #64748b;">لا توجد بيانات اليوم</p>';
}

// ==================== QR GENERATION ====================

async function generateQR() {
    const tableId = document.getElementById('qrTableId').value.trim();
    if (!tableId) {
        alert('الرجاء إدخال رقم الطاولة أو اسم المكان');
        return;
    }

    try {
        const response = await fetch(`${API_URL}/api/qr/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ table_id: tableId })
        });

        const data = await response.json();
        if (data.success) {
            document.getElementById('qrImage').src = data.qr_image;
            document.getElementById('qrTableName').textContent = tableId;
            document.getElementById('qrPreview').style.display = 'flex';
        } else {
            alert('فشل التوليد: ' + data.error);
        }
    } catch (error) {
        console.error('Error generating QR:', error);
    }
}

function printQR() {
    window.print();
}

function setupEventListeners() {
    // Date Filter Dropdown
    const dateFilterSelect = document.getElementById('dateFilterSelect');
    const customDateRange = document.getElementById('customDateRange');
    
    dateFilterSelect.addEventListener('change', function() {
        currentDateFilter = this.value;
        
        if (this.value === 'custom') {
            customDateRange.style.display = 'block';
        } else {
            customDateRange.style.display = 'none';
            renderOrders();
        }
    });
    
    // Custom Date Apply Button
    document.getElementById('applyCustomDate').addEventListener('click', function() {
        const fromDate = document.getElementById('dateFrom').value;
        const toDate = document.getElementById('dateTo').value;
        
        if (!fromDate || !toDate) {
            alert('الرجاء اختيار التاريخ من والى');
            return;
        }
        
        customDateRange = { from: fromDate, to: toDate };
        renderOrders();
    });
    
    // Invoice Date Filter Dropdown
    const invoiceDateFilterSelect = document.getElementById('invoiceDateFilterSelect');
    const customInvoiceDateRangeDiv = document.getElementById('customInvoiceDateRange');
    
    if (invoiceDateFilterSelect) {
        invoiceDateFilterSelect.addEventListener('change', function() {
            invoiceFilter = this.value;
            
            if (this.value === 'custom') {
                customInvoiceDateRangeDiv.style.display = 'block';
            } else {
                customInvoiceDateRangeDiv.style.display = 'none';
                renderInvoices();
            }
        });
    }
    
    // Custom Invoice Date Apply Button
    const applyCustomInvoiceBtn = document.getElementById('applyCustomInvoiceDate');
    if (applyCustomInvoiceBtn) {
        applyCustomInvoiceBtn.addEventListener('click', function() {
            const fromDate = document.getElementById('invoiceDateFrom').value;
            const toDate = document.getElementById('invoiceDateTo').value;
            
            if (!fromDate || !toDate) {
                alert('الرجاء اختيار التاريخ من والى');
                return;
            }
            
            customInvoiceDateRange = { from: fromDate, to: toDate };
            renderInvoices();
        });
    }
    
    // Invoice Search
    const invoiceSearchInput = document.getElementById('invoiceSearchInput');
    if (invoiceSearchInput) {
        invoiceSearchInput.addEventListener('input', function() {
            invoiceSearchQuery = this.value;
            renderInvoices();
        });
    }
    
    // Daily Closing Report
    const dailyClosingBtn = document.getElementById('dailyClosingBtn');
    if (dailyClosingBtn) {
        dailyClosingBtn.addEventListener('click', generateDailyClosingReport);
    }
    
    // Navigation
    document.querySelectorAll('.nav-btn[data-view]').forEach(btn => {
        btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    // Order Filters
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            currentFilter = btn.dataset.filter;
            document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderOrders();
        });
    });
    
    document.getElementById('refreshBtn').addEventListener('click', loadOrders);

    // Modal Handling
    const modal = document.getElementById('addItemModal');
    document.getElementById('addItemBtn').addEventListener('click', () => {
        modal.classList.add('active');
    });
    document.getElementById('closeModal').addEventListener('click', () => {
        modal.classList.remove('active');
    });

    // Image Preview
    const imageInput = document.getElementById('itemImage');
    const previewBox = document.getElementById('imagePreviewBox');
    const previewImg = document.getElementById('previewImg');

    imageInput.addEventListener('change', function() {
        const file = this.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = function(e) {
                previewImg.src = e.target.result;
                previewImg.style.display = 'block';
                previewBox.querySelector('span').style.display = 'none';
            }
            reader.readAsDataURL(file);
        }
    });

    // Add Item Form Submission
    document.getElementById('addItemForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const formData = new FormData(e.target);
        
        try {
            const response = await fetch(`${API_URL}/api/menu`, {
                method: 'POST',
                body: formData
            });
            
            const data = await response.json();
            
            if (data.success) {
                modal.classList.remove('active');
                e.target.reset();
                previewImg.style.display = 'none';
                previewBox.querySelector('span').style.display = 'block';
                loadMenu();
                alert('✅ تم إضافة الصنف بنجاح');
            } else {
                alert('❌ فشل الإضافة: ' + data.error);
            }
        } catch (error) {
            console.error('Error adding item:', error);
            alert('❌ حدث خطأ أثناء الإضافة');
        }
    });
}

function playNotificationSound() {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    oscillator.frequency.value = 800;
    oscillator.type = 'sine';
    gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 0.5);
}

// ==================== GAMING DEVICES LOGIC ====================

async function loadDevices() {
    try {
        const response = await fetch(`${API_URL}/api/devices`);
        const data = await response.json();
        
        if (data.success) {
            devices = data.devices;
            if (currentView === 'devices') renderDevicesTable();
        }
    } catch (error) {
        console.error('Error loading devices:', error);
    }
}

function renderDevicesTable() {
    const tbody = document.getElementById('devicesTableBody');
    tbody.innerHTML = devices.map(device => {
        const statusBadge = device.status === 'available' ? '✅ متاح' :
                           device.status === 'occupied' ? '🔴 مشغول' : '🔧 صيانة';
        
        const sessionEnd = device.current_session_end ? 
            new Date(device.current_session_end).toLocaleString('ar-EG') : '-';
        
        return `
            <tr>
                <td>${device.name}</td>
                <td>${device.device_type}</td>
                <td>${device.price_per_hour} د.ل</td>
                <td>${statusBadge}</td>
                <td>${sessionEnd}</td>
                <td>
                    <label class="switch">
                        <input type="checkbox" ${device.available ? 'checked' : ''} onchange="toggleDeviceAvailability(${device.id})">
                        <span class="slider"></span>
                    </label>
                </td>
            </tr>
        `;
    }).join('');
}

async function toggleDeviceAvailability(deviceId) {
    try {
        const device = devices.find(d => d.id === deviceId);
        await fetch(`${API_URL}/api/devices/${deviceId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ available: !device.available })
        });
        loadDevices();
    } catch (error) {
        console.error('Error toggling device:', error);
    }
}

// ==================== BOOKINGS LOGIC ====================

async function loadBookings() {
    try {
        const response = await fetch(`${API_URL}/api/bookings`);
        const data = await response.json();
        
        if (data.success) {
            bookings = data.bookings;
            updateBookingsBadge();
            if (currentView === 'bookings') renderBookings();
        }
    } catch (error) {
        console.error('Error loading bookings:', error);
    }
}

function updateBookingsBadge() {
    const pendingCount = bookings.filter(b => b.status === 'pending').length;
    document.getElementById('badgeBookings').textContent = pendingCount;
}

function renderBookings() {
    const bookingsGrid = document.getElementById('bookingsGrid');
    const bookingsEmpty = document.getElementById('bookingsEmpty');
    
    let filteredBookings = bookings;
    if (currentBookingFilter !== 'all') {
        filteredBookings = bookings.filter(b => b.status === currentBookingFilter);
    }
    
    if (filteredBookings.length === 0) {
        bookingsGrid.style.display = 'none';
        bookingsEmpty.style.display = 'block';
        return;
    }
    
    bookingsGrid.style.display = 'grid';
    bookingsEmpty.style.display = 'none';
    
    bookingsGrid.innerHTML = filteredBookings.map(booking => {
        const startTime = new Date(booking.start_time).toLocaleString('ar-EG');
        const endTime = new Date(booking.end_time).toLocaleString('ar-EG');
        
        const statusClass = booking.status === 'pending' ? 'status-new' :
                           booking.status === 'active' ? 'status-preparing' :
                           booking.status === 'completed' ? 'status-ready' : '';
        
        const statusText = booking.status === 'pending' ? 'قيد الانتظار' :
                          booking.status === 'active' ? 'نشط' :
                          booking.status === 'completed' ? 'مكتمل' : 'ملغي';
        
        return `
            <div class="order-card">
                <div class="order-header">
                    <div class="order-table">🎮 ${booking.device.name}</div>
                    <div class="order-status ${statusClass}">${statusText}</div>
                </div>
                
                <div class="order-items">
                    <div class="order-item">
                        <span>👤 اللاعب</span>
                        <span>${booking.player_name || 'غير محدد'}</span>
                    </div>
                    <div class="order-item">
                        <span>🔑 رمز الحجز</span>
                        <span style="font-weight: bold; color: var(--primary);">${booking.booking_code}</span>
                    </div>
                    <div class="order-item">
                        <span>⏰ من</span>
                        <span>${startTime}</span>
                    </div>
                    <div class="order-item">
                        <span>⏰ إلى</span>
                        <span>${endTime}</span>
                    </div>
                    <div class="order-item">
                        <span>⏱️ المدة</span>
                        <span>${booking.duration_minutes} دقيقة</span>
                    </div>
                </div>
                
                <div class="order-total">
                    <span>المجموع</span>
                    <span>${booking.total_price} د.ل</span>
                </div>
                
                <div class="order-actions">
                    ${getBookingActionButtons(booking)}
                </div>
            </div>
        `;
    }).join('');
}

function getBookingActionButtons(booking) {
    if (booking.status === 'pending') {
        return `
            <button class="action-btn btn-preparing" onclick="updateBookingStatus(${booking.id}, 'active')">
                تفعيل الحجز
            </button>
            <button class="action-btn btn-complete" onclick="updateBookingStatus(${booking.id}, 'cancelled')" style="background: var(--danger);">
                إلغاء
            </button>
        `;
    } else if (booking.status === 'active') {
        return `
            <button class="action-btn btn-ready" onclick="updateBookingStatus(${booking.id}, 'completed')">
                إنهاء الجلسة
            </button>
        `;
    }
    return '';
}

async function updateBookingStatus(bookingId, newStatus) {
    try {
        const response = await fetch(`${API_URL}/api/bookings/${bookingId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus })
        });
        
        const data = await response.json();
        if (data.success) {
            loadBookings();
            loadDevices();
        }
    } catch (error) {
        console.error('Error updating booking status:', error);
    }
}

async function verifyBookingCode() {
    const code = document.getElementById('bookingCodeInput').value.trim().toUpperCase();
    if (!code) {
        alert('الرجاء إدخال رمز الحجز');
        return;
    }
    
    try {
        const response = await fetch(`${API_URL}/api/bookings/verify/${code}`);
        const data = await response.json();
        
        if (data.success) {
            const booking = data.booking;
            const startTime = new Date(booking.start_time).toLocaleString('ar-EG');
            const endTime = new Date(booking.end_time).toLocaleString('ar-EG');
            
            alert(`✅ حجز صحيح!\n\nالجهاز: ${booking.device.name}\nاللاعب: ${booking.player_name}\nمن: ${startTime}\nإلى: ${endTime}\nالحالة: ${booking.status}`);
        } else {
            alert('❌ رمز حجز غير صحيح');
        }
    } catch (error) {
        console.error('Error verifying booking:', error);
        alert('❌ خطأ في التحقق من الحجز');
    }
}

// Add booking filter listeners
document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-booking-filter]').forEach(btn => {
        btn.addEventListener('click', () => {
            currentBookingFilter = btn.dataset.bookingFilter;
            document.querySelectorAll('[data-booking-filter]').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderBookings();
        });
    });
});

// ==================== INVOICE LOGIC ====================

let invoiceFilter = 'all';
let customInvoiceDateRange = { from: null, to: null };
let invoiceSearchQuery = '';

async function loadInvoices() {
    try {
        const response = await fetch(`${API_URL}/api/invoices`);
        const data = await response.json();
        
        if (data.success) {
            invoices = data.invoices;
            if (currentView === 'invoices') renderInvoices();
        }
    } catch (error) {
        console.error('Error loading invoices:', error);
    }
}

function applyInvoiceDateFilter(invoicesList) {
    const now = new Date();
    
    if (invoiceFilter === 'all') {
        return invoicesList;
    }
    
    switch (invoiceFilter) {
        case 'today':
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            const tomorrow = new Date(today);
            tomorrow.setDate(tomorrow.getDate() + 1);
            return invoicesList.filter(inv => {
                const invDate = new Date(inv.created_at);
                return invDate >= today && invDate < tomorrow;
            });
            
        case 'week':
            const weekStart = new Date(now);
            weekStart.setDate(now.getDate() - now.getDay());
            weekStart.setHours(0, 0, 0, 0);
            const weekEnd = new Date(weekStart);
            weekEnd.setDate(weekStart.getDate() + 7);
            return invoicesList.filter(inv => {
                const invDate = new Date(inv.created_at);
                return invDate >= weekStart && invDate < weekEnd;
            });
            
        case 'month':
            const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
            const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
            return invoicesList.filter(inv => {
                const invDate = new Date(inv.created_at);
                return invDate >= monthStart && invDate < monthEnd;
            });
            
        case 'year':
            const yearStart = new Date(now.getFullYear(), 0, 1);
            const yearEnd = new Date(now.getFullYear() + 1, 0, 1);
            return invoicesList.filter(inv => {
                const invDate = new Date(inv.created_at);
                return invDate >= yearStart && invDate < yearEnd;
            });
            
        case 'custom':
            if (customInvoiceDateRange.from && customInvoiceDateRange.to) {
                const fromDate = new Date(customInvoiceDateRange.from);
                fromDate.setHours(0, 0, 0, 0);
                const toDate = new Date(customInvoiceDateRange.to);
                toDate.setHours(23, 59, 59, 999);
                return invoicesList.filter(inv => {
                    const invDate = new Date(inv.created_at);
                    return invDate >= fromDate && invDate <= toDate;
                });
            }
            return invoicesList;
            
        default:
            return invoicesList;
    }
}

function renderInvoices() {
    const tbody = document.getElementById('invoicesTableBody');
    if (!tbody) return;

    // Apply date filter
    let filtered = applyInvoiceDateFilter(invoices);
    
    // Apply search filter
    if (invoiceSearchQuery.trim()) {
        filtered = filtered.filter(inv => 
            inv.invoice_number.toLowerCase().includes(invoiceSearchQuery.toLowerCase()) ||
            (inv.customer_name && inv.customer_name.toLowerCase().includes(invoiceSearchQuery.toLowerCase()))
        );
    }

    tbody.innerHTML = filtered.map(inv => `
        <tr>
            <td style="font-family: monospace; font-weight: bold;">${inv.invoice_number}</td>
            <td>${inv.customer_name || 'Guest'}</td>
            <td>${inv.final_amount.toFixed(2)} د.ل</td>
            <td><span class="badge badge-success">مدفوع</span></td>
            <td>${new Date(inv.created_at).toLocaleString('ar-EG')}</td>
            <td>
                ${inv.pdf_url ? 
                    `<button onclick="printInvoice('${inv.pdf_url}')" class="btn-secondary btn-sm" style="cursor: pointer;">🖨️ اطبع</button>` : 
                    '-'}
            </td>
        </tr>
    `).join('') || '<tr><td colspan="6" style="text-align: center; padding: 20px;">لا توجد فواتير</td></tr>';
}

// Print Invoice Function
function printInvoice(pdfUrl) {
    // Create iframe for printing
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.src = pdfUrl;
    document.body.appendChild(iframe);
    
    // Wait for PDF to load then print
    iframe.onload = function() {
        setTimeout(() => {
            iframe.contentWindow.print();
            // Remove iframe after printing
            setTimeout(() => {
                document.body.removeChild(iframe);
            }, 1000);
        }, 500);
    };
}

// Manual Invoice Modal
function showNewInvoiceModal() {
    document.getElementById('newInvoiceModal').classList.add('active');
}

function closeNewInvoiceModal() {
    document.getElementById('newInvoiceModal').classList.remove('active');
}

// Manual Item Logic
let manualItems = [];

function addManualItem() {
    const container = document.getElementById('manualInvoiceItems');
    const id = Date.now();
    const div = document.createElement('div');
    div.className = 'manual-item-row';
    div.style = 'display: flex; gap: 10px; margin-bottom: 10px;';
    div.innerHTML = `
        <input type="text" placeholder="اسم الصنف" class="manual-name" style="flex: 2;">
        <input type="number" placeholder="سعر" class="manual-price" step="0.5" style="flex: 1;" onchange="updateManualTotal()">
        <button type="button" onclick="this.parentElement.remove(); updateManualTotal()" style="background: none; border: none; color: red;">✕</button>
    `;
    container.appendChild(div);
}

function updateManualTotal() {
    const deviceAmount = parseFloat(document.querySelector('input[name="device_amount"]').value) || 0;
    let itemsTotal = 0;
    document.querySelectorAll('.manual-price').forEach(input => {
        itemsTotal += parseFloat(input.value) || 0;
    });
    const total = deviceAmount + itemsTotal;
    document.getElementById('manualTotalDisplay').textContent = total.toFixed(2) + ' د.ل';
}

// ==================== DAILY CLOSING REPORT ====================

function generateDailyClosingReport() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    
    // Filter today's invoices
    const todayInvoices = invoices.filter(inv => {
        const invDate = new Date(inv.created_at);
        return invDate >= today && invDate < tomorrow;
    });
    
    if (todayInvoices.length === 0) {
        alert('لا توجد فواتير لليوم');
        return;
    }
    
    // Calculate totals by payment method
    let cashTotal = 0;
    let cardTotal = 0;
    let transferTotal = 0;
    let grandTotal = 0;
    
    todayInvoices.forEach(inv => {
        const amount = inv.final_amount;
        grandTotal += amount;
        
        if (inv.payment_method === 'cash') {
            cashTotal += amount;
        } else if (inv.payment_method === 'card') {
            cardTotal += amount;
        } else if (inv.payment_method === 'transfer') {
            transferTotal += amount;
        }
    });
    
    // Generate report
    const reportHTML = `
        <div style="padding: 20px; background: #1e293b; border-radius: 12px; color: white;">
            <h2 style="text-align: center; margin-bottom: 20px; color: #fbbf24;">📊 تقرير إقفال الصندوق</h2>
            <p style="text-align: center; margin-bottom: 30px; color: #94a3b8;">${today.toLocaleDateString('ar-EG', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
            
            <div style="background: rgba(255,255,255,0.05); padding: 15px; border-radius: 8px; margin-bottom: 15px;">
                <h3 style="color: #10b981; margin-bottom: 10px;">💰 المبيعات حسب طريقة الدفع</h3>
                <div style="display: grid; gap: 10px;">
                    <div style="display: flex; justify-content: space-between; padding: 10px; background: rgba(0,0,0,0.2); border-radius: 6px;">
                        <span>نقداً</span>
                        <span style="font-weight: bold; color: #10b981;">${cashTotal.toFixed(2)} د.ل</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; padding: 10px; background: rgba(0,0,0,0.2); border-radius: 6px;">
                        <span>بطاقة</span>
                        <span style="font-weight: bold; color: #3b82f6;">${cardTotal.toFixed(2)} د.ل</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; padding: 10px; background: rgba(0,0,0,0.2); border-radius: 6px;">
                        <span>تحويل</span>
                        <span style="font-weight: bold; color: #8b5cf6;">${transferTotal.toFixed(2)} د.ل</span>
                    </div>
                </div>
            </div>
            
            <div style="background: rgba(251, 191, 36, 0.2); padding: 15px; border-radius: 8px; margin-bottom: 15px;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="font-size: 1.2rem; font-weight: bold;">الإجمالي الكلي</span>
                    <span style="font-size: 1.5rem; font-weight: bold; color: #fbbf24;">${grandTotal.toFixed(2)} د.ل</span>
                </div>
            </div>
            
            <div style="background: rgba(255,255,255,0.05); padding: 15px; border-radius: 8px;">
                <h3 style="color: #60a5fa; margin-bottom: 10px;">📈 إحصائيات</h3>
                <div style="display: grid; gap: 8px;">
                    <div style="display: flex; justify-content: space-between;">
                        <span>عدد الفواتير</span>
                        <span style="font-weight: bold;">${todayInvoices.length}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                        <span>متوسط الفاتورة</span>
                        <span style="font-weight: bold;">${(grandTotal / todayInvoices.length).toFixed(2)} د.ل</span>
                    </div>
                </div>
            </div>
            
            <div style="text-align: center; margin-top: 20px; padding-top: 20px; border-top: 1px solid rgba(255,255,255,0.1);">
                <button onclick="this.closest('.modal').classList.remove('active')" style="padding: 10px 30px; background: #10b981; color: white; border: none; border-radius: 8px; cursor: pointer; font-size: 1rem;">
                    إغلاق
                </button>
            </div>
        </div>
    `;
    
    // Show in modal
    const modal = document.createElement('div');
    modal.className = 'modal active';
    modal.innerHTML = `<div class="modal-content" style="max-width: 600px;">${reportHTML}</div>`;
    document.body.appendChild(modal);
    
    // Remove on click outside
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            modal.remove();
        }
    });
}

// ==================== POS LOGIC ====================

function renderPOS() {
    renderPOSCategories();
    renderPOSItems();
    renderPOSCart();
    renderPOSOrderReports();
}

function renderPOSCategories() {
    const container = document.getElementById('posCategories');
    if (!container) return;

    const categories = ['all', ...new Set(menuItems.map(item => item.category))];
    const categoryIcons = {
        'all': '💠',
        'drinks': '🥤',
        'food': '🍔',
        'snacks': '🍿',
        'adds': '➕'
    };
    const categoryNames = {
        'all': 'الكل',
        'drinks': 'مشروبات',
        'food': 'وجبات',
        'snacks': 'تسالي',
        'adds': 'إضافات'
    };

    const categoriesHTML = categories.map(cat => `
        <div onclick="filterPOSByCategory('${cat}')" class="category-circle-item ${currentPOSCategory === cat ? 'active' : ''}">
            <div class="category-circle">
                <span>${categoryIcons[cat] || '📦'}</span>
            </div>
            <div class="category-name">${categoryNames[cat] || cat}</div>
        </div>
    `).join('');

    // Add Gaming Session Button (Variable Price) as a category-style button
    const gamingSessionBtn = `
        <div onclick="addGamingSessionToPOS()" class="category-circle-item">
            <div class="category-circle" style="border: 2px solid #f39c12; color: #f39c12;">
                <span>🎮</span>
            </div>
            <div class="category-name" style="color: #f39c12;">جلسة لعب</div>
        </div>
    `;

    container.innerHTML = categoriesHTML + gamingSessionBtn;
}

function filterPOSByCategory(category) {
    currentPOSCategory = category;
    renderPOSCategories();
    renderPOSItems();
}

function filterPOSBySearch() {
    const query = document.getElementById('posItemSearch').value.toLowerCase();
    
    // Reset categories highlight
    document.querySelectorAll('.category-circle-item').forEach(p => p.classList.remove('active'));
    
    const filtered = menuItems.filter(item => 
        item.name_ar.toLowerCase().includes(query) || 
        item.category.toLowerCase().includes(query)
    );
    
    renderPOSItems(filtered);
}

function renderPOSItems(itemsToRender) {
    const container = document.getElementById('posItems');
    if (!container) return;

    let filtered = itemsToRender || (currentPOSCategory === 'all' 
        ? menuItems 
        : menuItems.filter(item => item.category === currentPOSCategory));

    const itemsHTML = filtered.map(item => `
        <div onclick="addToPOSCart(${item.id})" class="pos-item-card fade-in-up">
            <div class="pos-item-upper">
                <div class="pos-item-img-container">
                    ${item.image_url ? `<img src="${item.image_url}" alt="${item.name_ar}">` : `<div class="pos-item-placeholder">🍔</div>`}
                </div>
            </div>
            
            <div class="pos-item-content">
                <div class="pos-item-name">${item.name_ar}</div>
                <div class="pos-item-meta">
                    <span class="pos-item-price">${item.price.toFixed(2)} د.ل</span>
                    <span class="pos-item-sales">1.2k Sale</span>
                </div>
                <div class="pos-item-footer">
                    <div class="pos-rating">
                        <span>⭐</span> 4.5
                    </div>
                </div>
            </div>
        </div>
    `).join('');

    container.innerHTML = itemsHTML;
}

function addToPOSCart(itemId) {
    const item = menuItems.find(i => i.id === itemId);
    if (!item) return;

    const existing = posCart.find(i => i.id === itemId && !i.isVariable);
    if (existing) {
        existing.quantity++;
    } else {
        posCart.push({
            id: item.id,
            name: item.name_ar,
            price: item.price,
            image_url: item.image_url, // Added image URL
            quantity: 1,
            isVariable: false
        });
    }
    renderPOSCart();
}

function addGamingSessionToPOS() {
    const amount = prompt("أدخل قيمة جلسة اللعب (د.ل):", "10.00");
    if (amount === null || isNaN(amount) || amount <= 0) return;

    posCart.push({
        id: 'session_' + Date.now(),
        name: 'جلسة لعب',
        price: parseFloat(amount),
        quantity: 1,
        isVariable: true
    });
    renderPOSCart();
}

function updatePOSCartQuantity(index, delta) {
    posCart[index].quantity += delta;
    if (posCart[index].quantity <= 0) {
        posCart.splice(index, 1);
    }
    renderPOSCart();
}

function removeFromPOSCart(index) {
    posCart.splice(index, 1);
    renderPOSCart();
}

function renderPOSCart() {
    const container = document.getElementById('posCartItems');
    const totalDisplay = document.getElementById('posTotalAmount');
    const subtotalDisplay = document.getElementById('posSubtotal');
    if (!container || !totalDisplay) return;

    if (posCart.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; color: #94a3b8; padding: 60px 0; opacity: 0.5;">
                <div style="font-size: 3rem; margin-bottom: 15px;">🛍️</div>
                <p>السلة فارغة، أضف بعض الأصناف</p>
            </div>
        `;
        totalDisplay.textContent = '0.00 د.ل';
        if (subtotalDisplay) subtotalDisplay.textContent = '0.00 د.ل';
        return;
    }

    let total = 0;
    container.innerHTML = posCart.map((item, index) => {
        const itemTotal = item.price * item.quantity;
        total += itemTotal;
        return `
            <div class="pos-cart-item receipt-style">
                <div class="cart-item-img">
                    <img src="${item.image_url || '/assets/logo.jpg'}" onerror="this.src='/assets/logo.jpg'" alt="${item.name}">
                </div>
                
                <div class="cart-item-details">
                    <div class="cart-item-name">${item.name}</div>
                    <div class="cart-item-meta">سعر: ${item.price.toFixed(2)}</div>
                    
                    <div class="cart-qty-compact-control">
                        <div onclick="updatePOSCartQuantity(${index}, -1)" class="qty-circle-btn">-</div>
                        <span>${item.quantity}</span>
                        <div onclick="updatePOSCartQuantity(${index}, 1)" class="qty-circle-btn">+</div>
                    </div>
                </div>

                <div class="cart-item-right">
                    <div class="edit-btn-placeholder">✏️</div>
                    <div class="cart-item-price">${itemTotal.toFixed(2)}</div>
                </div>
            </div>
        `;
    }).join('');

    // Updated Total Display Logic handled in CSS/HTML structure
    // Reuse existing variables declared at start of function
    if (totalDisplay) totalDisplay.textContent = total.toFixed(2) + ' د.ل';
    
    if (subtotalDisplay) subtotalDisplay.textContent = total.toFixed(2) + ' د.ل';
}

// Order Type Toggle Logic
let currentOrderType = 'delivery';
function setOrderType(type) {
    currentOrderType = type;
    document.querySelectorAll('.type-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('onclick').includes(type));
    });
    // Update hidden input for legacy compatibility
    const hiddenInput = document.getElementById('posTableNumber');
    if(hiddenInput) hiddenInput.value = type === 'dinein' ? 'Table 1' : type.charAt(0).toUpperCase() + type.slice(1);
}

function clearPOSCart() {
    if (posCart.length > 0 && confirm('هل تريد تفريغ السلة؟')) {
        posCart = [];
        renderPOSCart();
    }
}

let currentPOSPaymentMethod = 'cash';

function setPOSPaymentMethod(method) {
    currentPOSPaymentMethod = method;
    document.querySelectorAll('.payment-type-btn').forEach(btn => {
        if (btn.getAttribute('data-method') === method) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
}

async function checkoutPOS() {
    if (posCart.length === 0) {
        alert('السلة فارغة!');
        return;
    }

    const tableNumber = document.getElementById('posTableNumber').value || 'M-POS';
    const totalAmount = parseFloat(document.getElementById('posTotalAmount').textContent);

    if (confirm(`هل تريد تأكيد الطلب بقيمة ${totalAmount.toFixed(2)} د.ل؟`)) {
        try {
            // Transform posCart to the format expected by /api/invoices
            const invoiceData = {
                customer_name: tableNumber,
                items: posCart.map(i => ({
                    name: i.name,
                    price: i.price,
                    quantity: i.quantity
                })),
                total_amount: totalAmount,
                payment_method: currentPOSPaymentMethod
            };

            const response = await fetch(`${API_URL}/api/invoices`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(invoiceData)
            });

            const result = await response.json();
            if (result.success) {
                alert('تم إصدار الفاتورة بنجاح!');
                posCart = [];
                document.getElementById('posTableNumber').value = '';
                renderPOSCart();
                loadInvoices(); // Refresh invoices list
                renderPOSOrderReports(); // Update the reports table at bottom
                
                // Automatically show PDF if available
                if (result.invoice && result.invoice.pdf_url) {
                    printInvoice(result.invoice.pdf_url);
                }
            } else {
                alert('خطأ في إصدار الفاتورة: ' + result.error);
            }
        } catch (error) {
            console.error('Error in POS checkout:', error);
            alert('حدث خطأ أثناء المحاولة');
        }
    }
}

async function renderPOSOrderReports() {
    const tbody = document.getElementById('posReportsBody');
    if (!tbody) return;

    try {
        const response = await fetch(`${API_URL}/api/invoices`);
        const data = await response.json();
        
        if (data.success) {
            // Show only the 5 most recent
            const recent = data.invoices.slice(0, 5);
            
            tbody.innerHTML = recent.map(inv => `
                <tr>
                    <td style="font-weight: 700;">${inv.customer_name}</td>
                    <td style="color: var(--text-muted);">#${inv.invoice_number || inv.id}</td>
                    <td>${new Date(inv.created_at).toLocaleTimeString('ar-EG', {hour: '2-digit', minute:'2-digit'})}</td>
                    <td style="color: var(--primary); font-weight: 800;">${inv.total_amount.toFixed(2)} د.ل</td>
                    <td>
                        <span class="badge badge-success" style="font-size: 0.75rem; padding: 4px 10px;">مكتمل</span>
                    </td>
                </tr>
            `).join('') || '<tr><td colspan="5" style="text-align: center; padding: 40px; opacity: 0.5;">لا توجد طلبات مؤكدة اليوم</td></tr>';
        }
    } catch (error) {
        console.error('Error loading POS order reports:', error);
    }
}
// ==================== HOLD ORDERS LOGIC ====================

function holdCurrentOrder() {
    if (posCart.length === 0) {
        alert('السلة فارغة!');
        return;
    }

    const tableNumber = document.getElementById('posTableNumber').value || 'M-' + Date.now().toString().slice(-4);
    
    holdOrders.push({
        id: 'hold_' + Date.now(),
        table: tableNumber,
        items: [...posCart],
        time: new Date()
    });

    posCart = [];
    document.getElementById('posTableNumber').value = '';
    renderPOSCart();
    alert(`تم تعليق الطلب للطاولة/العميل: ${tableNumber}`);
}

function showHoldOrders() {
    if (holdOrders.length === 0) {
        alert('لا توجد طلبات معلقة');
        return;
    }

    const reportHTML = `
        <div style="padding: 20px; background: #1e293b; border-radius: 12px; color: white; max-height: 80vh; overflow-y: auto;">
            <h2 style="text-align: center; margin-bottom: 20px; color: #fbbf24;">⏸️ الطلبات المعلقة</h2>
            
            <div style="display: grid; gap: 15px;">
                ${holdOrders.map((order, index) => `
                    <div style="background: rgba(255,255,255,0.05); padding: 15px; border-radius: 10px; border-right: 4px solid #f59e0b;">
                        <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 10px;">
                            <div>
                                <div style="font-weight: bold; font-size: 1.1rem;">${order.table}</div>
                                <div style="font-size: 0.8rem; color: #94a3b8;">${order.time.toLocaleTimeString('ar-EG')}</div>
                            </div>
                            <div style="font-weight: bold; color: #fbbf24;">
                                ${order.items.reduce((sum, item) => sum + (item.price * item.quantity), 0).toFixed(2)} د.ل
                            </div>
                        </div>
                        <div style="font-size: 0.9rem; color: #cbd5e1; margin-bottom: 15px;">
                            ${order.items.map(i => `${i.name} (${i.quantity})`).join('، ')}
                        </div>
                        <div style="display: flex; gap: 10px;">
                            <button onclick="restoreHoldOrder(${index})" style="flex: 1; padding: 10px; background: #10b981; color: white; border: none; border-radius: 8px; cursor: pointer;">استعادة</button>
                            <button onclick="deleteHoldOrder(${index})" style="padding: 10px; background: rgba(239, 68, 68, 0.2); color: #ef4444; border: 1px solid #ef4444; border-radius: 8px; cursor: pointer;">حذف</button>
                        </div>
                    </div>
                `).join('')}
            </div>
            
            <button onclick="this.closest('.modal').remove()" style="width: 100%; margin-top: 20px; padding: 12px; background: #4b5563; color: white; border: none; border-radius: 8px; cursor: pointer;">إغلاق</button>
        </div>
    `;

    const modal = document.createElement('div');
    modal.className = 'modal active';
    modal.innerHTML = `<div class="modal-content" style="max-width: 500px;">${reportHTML}</div>`;
    document.body.appendChild(modal);
}

function restoreHoldOrder(index) {
    if (posCart.length > 0 && !confirm('السلة الحالية غير فارغة، هل تريد استبدالها بالطلب المعلق؟')) {
        return;
    }
    
    const order = holdOrders[index];
    posCart = [...order.items];
    document.getElementById('posTableNumber').value = order.table;
    holdOrders.splice(index, 1);
    
    // Close modal
    const modal = document.querySelector('.modal.active');
    if (modal) modal.remove();
    
    renderPOSCart();
}

function deleteHoldOrder(index) {
    if (confirm('هل أنت متأكد من حذف هذا الطلب المعلق؟')) {
        holdOrders.splice(index, 1);
        // Refresh modal if many orders
        const modal = document.querySelector('.modal.active');
        if (modal) modal.remove();
        showHoldOrders();
    }
}

function showMergeTablesModal() {
    if (holdOrders.length === 0) {
        alert('لا توجد طلبات معلقة لدمجها');
        return;
    }

    const reportHTML = `
        <div style="padding: 20px; background: #1e293b; border-radius: 12px; color: white;">
            <h2 style="text-align: center; margin-bottom: 20px; color: #8b5cf6;">🔗 دمج الطاولات / الطلبات</h2>
            <p style="text-align: center; margin-bottom: 20px; color: #94a3b8;">اختر الطلبات التي تريد دمجها في السلة الحالية</p>
            
            <div style="display: grid; gap: 10px; max-height: 50vh; overflow-y: auto; margin-bottom: 20px;">
                ${holdOrders.map((order, index) => `
                    <label style="display: flex; align-items: center; gap: 15px; background: rgba(255,255,255,0.05); padding: 12px; border-radius: 10px; cursor: pointer;">
                        <input type="checkbox" class="merge-checkbox" value="${index}" style="width: 20px; height: 20px;">
                        <div style="flex: 1;">
                            <div style="font-weight: bold;">${order.table}</div>
                            <div style="font-size: 0.8rem; color: #94a3b8;">${order.items.length} أصناف - ${order.items.reduce((sum, item) => sum + (item.price * item.quantity), 0).toFixed(2)} د.ل</div>
                        </div>
                    </label>
                `).join('')}
            </div>
            
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                <button onclick="mergeSelectedOrders()" style="padding: 12px; background: #8b5cf6; color: white; border: none; border-radius: 8px; cursor: pointer; font-weight: bold;">دمج المختار</button>
                <button onclick="this.closest('.modal').remove()" style="padding: 12px; background: #4b5563; color: white; border: none; border-radius: 8px; cursor: pointer;">إلغاء</button>
            </div>
        </div>
    `;

    const modal = document.createElement('div');
    modal.className = 'modal active';
    modal.innerHTML = `<div class="modal-content" style="max-width: 500px;">${reportHTML}</div>`;
    document.body.appendChild(modal);
}

function mergeSelectedOrders() {
    const checkboxes = document.querySelectorAll('.merge-checkbox:checked');
    if (checkboxes.length === 0) {
        alert('الرجاء اختيار طلب واحد على الأقل');
        return;
    }

    const indicesToMerge = Array.from(checkboxes).map(cb => parseInt(cb.value)).sort((a, b) => b - a);
    
    indicesToMerge.forEach(index => {
        const order = holdOrders[index];
        order.items.forEach(newItem => {
            const existing = posCart.find(i => i.id === newItem.id && !i.isVariable);
            if (existing) {
                existing.quantity += newItem.quantity;
            } else {
                posCart.push({...newItem});
            }
        });
        holdOrders.splice(index, 1);
    });

    // Close modal
    const modal = document.querySelector('.modal.active');
    if (modal) modal.remove();
    
    renderPOSCart();
    alert('تم دمج الطلبات بنجاح في السلة الحالية');
}

// Bind manual total update
document.addEventListener('DOMContentLoaded', () => {
    const deviceInput = document.querySelector('input[name="device_amount"]');
    if (deviceInput) {
        deviceInput.addEventListener('input', updateManualTotal);
    }
    
    // Manual Invoice Submit
    const form = document.getElementById('newInvoiceForm');
    if (form) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            // Collect manual items
            const items = [];
            document.querySelectorAll('.manual-item-row').forEach(row => {
                const name = row.querySelector('.manual-name').value;
                const price = parseFloat(row.querySelector('.manual-price').value) || 0;
                if (name && price > 0) {
                    items.push({ name, quantity: 1, price });
                }
            });
            
            // Get customer name and device amount
            const customerName = document.querySelector('input[name="customer_name"]').value || 'Guest';
            const deviceAmount = parseFloat(document.querySelector('input[name="device_amount"]').value) || 0;
            
            // Calculate total
            let totalAmount = deviceAmount;
            items.forEach(item => totalAmount += item.price);
            
            if (totalAmount <= 0) {
                alert('❌ يجب إدخال عناصر أو مبلغ الجهاز');
                return;
            }
            
            // Add device as item if exists
            if (deviceAmount > 0) {
                items.unshift({ name: 'استخدام جهاز ألعاب', quantity: 1, price: deviceAmount });
            }
            
            try {
                const response = await fetch(`${API_URL}/api/invoices`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        customer_name: customerName,
                        items: items,
                        total_amount: totalAmount,
                        payment_method: document.getElementById('manualPaymentMethod').value
                    })
                });
                
                const data = await response.json();
                if (data.success) {
                    alert('✅ تم إصدار الفاتورة بنجاح');
                    closeNewInvoiceModal();
                    form.reset();
                    document.getElementById('manualInvoiceItems').innerHTML = '';
                    document.getElementById('manualTotalDisplay').textContent = '0 د.ل';
                    loadInvoices();
                    switchView('invoices');
                } else {
                    alert('❌ خطأ: ' + data.error);
                }
            } catch (error) {
                console.error('Error creating invoice:', error);
                alert('❌ حدث خطأ أثناء الاتصال بالخادم');
            }
        });
    }
});

async function generateInvoiceForOrder(orderId) {
    if (!confirm('هل تريد إصدار فاتورة لهذا الطلب؟')) return;
    
    try {
        const response = await fetch(`${API_URL}/api/invoices`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ order_id: orderId })
        });
        
        const data = await response.json();
        if (data.success) {
            alert('تم إصدار الفاتورة بنجاح ✅');
            loadInvoices();
            switchView('invoices');
        } else {
            alert('خطأ: ' + data.error);
        }
    } catch (error) {
        console.error('Error generating invoice:', error);
        alert('حدث خطأ أثناء الاتصال بالخادم');
    }
}


function initPOSResizer() {
    const resizer = document.getElementById('posResizer');
    const container = document.querySelector('.pos-container');
    const cartPanel = document.getElementById('posCartPanel');
    
    if (!resizer || !container) return;

    // Load saved width
    const savedWidth = localStorage.getItem('posCartWidth') || '420px';
    container.style.gridTemplateColumns = `${savedWidth} 1fr`;

    let isResizing = false;

    resizer.addEventListener('mousedown', (e) => {
        isResizing = true;
        document.body.style.cursor = 'col-resize';
    });

    document.addEventListener('mousemove', (e) => {
        if (!isResizing) return;

        const containerRect = container.getBoundingClientRect();
        // Calculate width from the right (since it's RTL)
        const newWidth = containerRect.right - e.clientX;
        
        // Responsive clamping: don't let cart take more than 50% or less than 300px
        const maxAllowed = containerRect.width * 0.5;
        const clampedWidth = Math.min(Math.max(newWidth, 300), maxAllowed);
        
        container.style.gridTemplateColumns = `${clampedWidth}px 1fr`;
    });

    // Reset on window resize if it gets weird
    window.addEventListener('resize', () => {
        if (window.innerWidth < 900) {
            container.style.gridTemplateColumns = '1fr';
        } else {
            const savedWidth = localStorage.getItem('posCartWidth') || '420px';
            container.style.gridTemplateColumns = `${savedWidth} 1fr`;
        }
    });

    document.addEventListener('mouseup', () => {
        if (isResizing) {
            isResizing = false;
            document.body.style.cursor = 'default';
            localStorage.setItem('posCartWidth', container.style.gridTemplateColumns.split(' ')[0]);
        }
    });
}
