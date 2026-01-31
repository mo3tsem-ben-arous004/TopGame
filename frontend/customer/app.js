// ==================== CONFIGURATION ====================
const API_URL = window.location.origin;
let socket;
let currentOrder = null;

// ==================== STATE ====================
const state = {
  menuItems: [],
  cart: [],
  currentCategory: "all",
  tableNumber: null,
  mode: "order", // Default mode
  isCloudMode: false, // Set to true if running on Firebase Hosting
  db: null // Firestore instance
};

// Firebase Config
const firebaseConfig = {
  apiKey: "AIzaSyDIXTGoX_zzcwHebjgpuJuKpNdqV7ly9oM",
  authDomain: "topgame-storage.firebaseapp.com",
  projectId: "topgame-storage",
  storageBucket: "topgame-storage.firebasestorage.app",
  messagingSenderId: "529646113970",
  appId: "1:529646113970:web:2be73de71cfa3c58ce65ab",
  measurementId: "G-KTLP6VKR8E"
};

// ==================== INITIALIZATION ====================
document.addEventListener("DOMContentLoaded", () => {
  const urlParams = new URLSearchParams(window.location.search);
  state.tableNumber = urlParams.get("table") || "?";
  state.mode = urlParams.get("mode") || "order";
  document.getElementById("tableNumber").textContent = state.tableNumber;
  
  // Detect environment
  state.isCloudMode = window.location.hostname.includes('web.app') || window.location.hostname.includes('firebaseapp.com');
  
  if (state.isCloudMode) {
      console.log("🌐 Running in Cloud Mode (Firebase)");
      firebase.initializeApp(firebaseConfig);
      state.db = firebase.firestore();
  }

  if (state.mode === 'view') {
      document.body.classList.add('view-only-mode');
      const bottomCart = document.getElementById('bottomCartBtn');
      if (bottomCart) bottomCart.style.display = 'none';
  }

  if (!state.isCloudMode) {
    initWebSocket();
  } else {
    initCloudListeners();
  }
  
  loadMenu();
  setupEventListeners();
});

function initCloudListeners() {
    if (!state.db) return;
    // We don't need real-time status for cloud mode for now as printing happens locally,
    // but we can listen for order status updates if we want later.
}

// ==================== WEBSOCKET ====================
function initWebSocket() {
  socket = io(API_URL);

  socket.on("connect", () => {
    console.log("✅ Connected to server");
  });

  socket.on("order_status_update", (data) => {
    if (currentOrder && data.order_id === currentOrder.id) {
      updateOrderStatus(data.status);

      if ('Notification' in window && Notification.permission === 'granted') {
          const msgs = {
              'preparing': 'جاري تحضير طلبك الآن 👨‍🍳',
              'ready': 'طلبك جاهز للاستلام! 🎉'
          };
          if (msgs[data.status]) {
              new Notification('TOP GAME', {
                  body: msgs[data.status],
                  icon: '/assets/logo.jpg',
                  vibrate: [200, 100, 200]
              });
          }
      }

      if (data.status === "ready") {
        showToast("🎉 طلبك جاهز! يمكنك استلامه الآن");
        playNotificationSound();
      }
    }
  });
}

// ==================== API CALLS ====================
async function loadMenu() {
  const loading = document.getElementById("loading");
  try {
    loading.style.display = "block";
    
    if (state.isCloudMode) {
        // Fetch from Firestore
        const snapshot = await state.db.collection('menu_items').where('available', '==', true).get();
        state.menuItems = snapshot.docs.map(doc => doc.data());
        renderMenu();
    } else {
        // Fetch from Local API
        const response = await fetch(`${API_URL}/api/menu`);
        const data = await response.json();
        if (data.success) {
          state.menuItems = data.items;
          renderMenu();
        }
    }
  } catch (error) {
    console.error("Load Menu Error:", error);
    showToast("❌ خطأ في تحميل القائمة");
  } finally {
    loading.style.display = "none";
  }
}

async function submitOrder() {
  if (state.cart.length === 0) {
    showToast("⚠️ السلة فارغة");
    return;
  }

  try {
    const orderData = {
      table_number: state.tableNumber,
      items: state.cart.map((item) => ({
        menu_item_id: item.id,
        name: item.name_ar,
        price: item.price,
        quantity: item.quantity,
      })),
      total_amount: state.cart.reduce((sum, item) => sum + (item.price * item.quantity), 0),
      status: 'new',
      created_at: new Date().toISOString(),
      source: state.isCloudMode ? 'cloud' : 'local'
    };

    if (state.isCloudMode) {
        // Submit to Firestore
        const docRef = await state.db.collection('orders').add(orderData);
        orderData.id = docRef.id;
        currentOrder = orderData;
        
        saveOrderToHistory(currentOrder);
        state.cart = [];
        updateCartUI();
        closeModal("cartModal");
        showOrderStatus(currentOrder);
        showToast("✅ تم إرسال الطلب للسحابة!");
    } else {
        // Submit to Local API
        const response = await fetch(`${API_URL}/api/orders`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(orderData),
        });

        const data = await response.json();

        if (data.success) {
          currentOrder = data.order;
          saveOrderToHistory(currentOrder);
          state.cart = [];
          updateCartUI();
          closeModal("cartModal");
          showOrderStatus(data.order);
          showToast("✅ تم إرسال الطلب بنجاح");
        } else {
          showToast("❌ فشل إرسال الطلب");
        }
    }
  } catch (error) {
    console.error("Submit Order Error:", error);
    showToast("❌ خطأ في إرسال الطلب");
  }
}

// ==================== RENDERING ====================
function renderMenu() {
  const menuGrid = document.getElementById("menuGrid");
  const emptyState = document.getElementById("emptyState");

  let items = state.menuItems;
  if (state.currentCategory !== "all") {
    items = items.filter((item) => item.category === state.currentCategory);
  }

  if (items.length === 0) {
    menuGrid.style.display = "none";
    emptyState.style.display = "block";
    return;
  }

  menuGrid.style.display = "grid";
  emptyState.style.display = "none";

  menuGrid.innerHTML = items
    .map((item) => {
      const cartItem = state.cart.find((c) => c.id === item.id);
      const quantity = cartItem ? cartItem.quantity : 0;

      return `
            <div class="menu-item" data-id="${item.id}">
                <div class="menu-item-image">
                    <img src="${item.image_url}" alt="${item.name_ar}" loading="lazy" onerror="this.src='/assets/logo.jpg'">
                </div>
                <div class="menu-item-content">
                    <div class="menu-item-header">
                        <div>
                            <div class="menu-item-name">${item.name_ar}</div>
                            <div class="menu-item-description">${item.name_en || ''}</div>
                        </div>
                        <div class="menu-item-price">${item.price} د.ل</div>
                    </div>
                    <div class="menu-item-footer">
                        ${renderAddToCartButton(item, quantity)}
                    </div>
                </div>
            </div>
        `;
    })
    .join("");
}

function renderAddToCartButton(item, quantity) {
    if (state.mode === 'view') {
        return `<div style="color: var(--text-muted); font-size: 0.8rem; font-weight: bold; padding: 8px 12px; background: rgba(255,255,255,0.05); border-radius: 10px;">للمشاهدة فقط</div>`;
    }
    
    if (quantity > 0) {
        return `
            <div class="quantity-controls" style="background: rgba(255,255,255,0.1); border-radius: 20px; display: flex; align-items: center; gap: 8px; padding: 4px 8px;">
                <button class="qty-btn" onclick="decreaseQuantity(${item.id})" style="width: 28px; height: 28px; border-radius: 50%; border: none; background: var(--primary); color: white; cursor: pointer;">−</button>
                <span class="qty-display" style="font-weight: bold; min-width: 20px; text-align: center;">${quantity}</span>
                <button class="qty-btn" onclick="increaseQuantity(${item.id})" style="width: 28px; height: 28px; border-radius: 50%; border: none; background: var(--primary); color: white; cursor: pointer;">+</button>
            </div>
        `;
    }
    return `
        <button class="add-to-cart-btn" onclick="addToCart(${item.id})">
            <span>🛒</span> إضافة
        </button>
    `;
}

// Spotlight tracking
document.addEventListener('mousemove', (e) => {
    const item = e.target.closest('.menu-item');
    if (item) {
        const rect = item.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        item.style.setProperty('--mouse-x', `${x}px`);
        item.style.setProperty('--mouse-y', `${y}px`);
    }
});

function updateCartUI() {
  const cartCount = document.getElementById("cartCount");
  const cartFab = document.getElementById("cartFab");
  const cartItems = document.getElementById("cartItems");
  const cartEmpty = document.getElementById("cartEmpty");
  const cartFooter = document.getElementById("cartFooter");
  const totalPrice = document.getElementById("totalPrice");

  const totalItems = state.cart.reduce((sum, item) => sum + item.quantity, 0);
  if (cartCount) cartCount.textContent = totalItems;
  
  const bottomCartCount = document.getElementById("bottomCartCount");
  if (bottomCartCount) bottomCartCount.textContent = totalItems;

  if (cartFab) cartFab.style.display = totalItems > 0 ? "flex" : "none";

  if (state.cart.length === 0) {
    if (cartItems) cartItems.style.display = "none";
    if (cartEmpty) cartEmpty.style.display = "block";
    if (cartFooter) cartFooter.style.display = "none";
  } else {
    if (cartItems) {
        cartItems.style.display = "block";
        cartItems.innerHTML = state.cart.map(item => `
            <div class="cart-item">
                <div class="cart-item-info">
                    <div class="cart-item-name">${item.name_ar}</div>
                    <div class="cart-item-price">${item.price} د.ل × ${item.quantity}</div>
                </div>
                <div class="cart-item-controls">
                    <div class="quantity-controls">
                        <button class="qty-btn" onclick="decreaseQuantity(${item.id})">−</button>
                        <span class="qty-display">${item.quantity}</span>
                        <button class="qty-btn" onclick="increaseQuantity(${item.id})">+</button>
                    </div>
                </div>
            </div>
        `).join("");
    }
    if (cartEmpty) cartEmpty.style.display = "none";
    if (cartFooter) cartFooter.style.display = "block";

    const total = state.cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    if (totalPrice) totalPrice.textContent = `${total.toFixed(2)} د.ل`;
  }
}

// ==================== CART FUNCTIONS ====================
function addToCart(itemId) {
  const item = state.menuItems.find((i) => i.id === itemId);
  if (!item) return;
  const existingItem = state.cart.find((i) => i.id === itemId);
  if (existingItem) existingItem.quantity++;
  else state.cart.push({ ...item, quantity: 1 });
  updateCartUI();
  showToast("✅ تمت الإضافة للسلة");
}

function increaseQuantity(itemId) {
  const cartItem = state.cart.find((i) => i.id === itemId);
  if (cartItem) {
    cartItem.quantity++;
    updateCartUI();
  } else addToCart(itemId);
}

function decreaseQuantity(itemId) {
  const cartItem = state.cart.find((i) => i.id === itemId);
  if (cartItem) {
    cartItem.quantity--;
    if (cartItem.quantity === 0) removeFromCart(itemId);
    else updateCartUI();
  }
}

function removeFromCart(itemId) {
  state.cart = state.cart.filter((i) => i.id !== itemId);
  updateCartUI();
}

// ==================== MY ORDERS HISTORY ====================
function saveOrderToHistory(order) {
    let orders = JSON.parse(localStorage.getItem('my_orders') || '[]');
    if (!orders.some(o => o.id === order.id)) {
        orders.unshift(order);
        localStorage.setItem('my_orders', JSON.stringify(orders));
    }
}

async function loadMyOrders() {
    openModal('historyModal');
    const container = document.getElementById('historyList');
    const emptyState = document.getElementById('historyEmpty');
    let orders = JSON.parse(localStorage.getItem('my_orders') || '[]');
    
    if (orders.length === 0) {
        container.innerHTML = '';
        emptyState.style.display = 'block';
        return;
    }

    emptyState.style.display = 'none';
    container.innerHTML = '<div class="loading-spinner">جاري التحديث...</div>';

    try {
        const updatedOrders = await Promise.all(orders.map(async (order) => {
            try {
                // If it's a cloud order, we might not be able to fetch updates from local API easily
                // unless we have an endpoint. For now, we try fetch if it looks like a local ID (integer)
                // or if we have a cloud fetch method. 
                // Assuming local mode priority for now or hybrid.
                if (typeof order.id === 'string' && order.id.length > 10) {
                    // Start of cloud ID logic - skip for simple fetch
                    return order; 
                }

                const response = await fetch(`${API_URL}/api/orders/${order.id}`);
                const data = await response.json(); // Get wrapper
                if (data.success && data.order) {
                    return data.order; // Return actual order object
                }
            } catch (e) {
                // console.warn('Failed to update order', order.id);
            }
            return order; // Keep existing if update fails
        }));

        localStorage.setItem('my_orders', JSON.stringify(updatedOrders));
        
        container.innerHTML = updatedOrders.map(order => `
            <div class="history-item" onclick="showOrderStatusDetails(${order.id})">
                <div class="history-header">
                    <div class="history-id">طلب #${order.id}</div>
                    <div class="history-date">${formatOrderDate(order.created_at)}</div>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; width:100%; margin-top:8px;">
                     <div class="history-status status-${order.status}">${getStatusLabel(order.status)}</div>
                     <div class="history-price">${order.total_price} د.ل</div>
                </div>
            </div>
        `).join('');
    } catch (error) {
        console.error(error);
        container.innerHTML = '<p style="text-align:center; padding:20px;">حدث خطأ في عرض الطلبات</p>';
    }
}

function formatOrderDate(dateStr) {
    const date = new Date(dateStr || Date.now());
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    const time = date.toLocaleTimeString('ar-EG', {hour: '2-digit', minute:'2-digit'});
    
    if (isToday) return `اليوم ${time}`;
    return date.toLocaleDateString('ar-EG', {month: 'short', day: 'numeric'}) + ' ' + time;
}

function getStatusLabel(status) {
    const labels = {
        'new': '⏳ جديد', 'accepted': '✅ مقبول', 'preparing': '👨‍🍳 تحضير', 'ready': '🔔 جاهز', 'delivered': '🏁 تم', 'cancelled': '❌ ملغي'
    };
    return labels[status] || status;
}

function showOrderStatusDetails(orderId) {
    closeModal('historyModal');
    fetch(`${API_URL}/api/orders/${orderId}`)
        .then(res => res.json())
        .then(order => {
            currentOrder = order;
            updateOrderStatus(order.status);
            document.getElementById('orderNumber').textContent = `#${order.id}`;
            openModal('statusModal');
        });
}

function showOrderStatus(order) {
  document.getElementById("orderNumber").textContent = `#${order.id}`;
  updateOrderStatus(order.status);
  openModal("statusModal");
}

function updateOrderStatus(status) {
  const statusIcon = document.getElementById("statusIcon");
  const statusTitle = document.getElementById("statusTitle");
  const statusMessage = document.getElementById("statusMessage");

  const statusMap = {
    new: { icon: "📝", title: "تم استلام طلبك", message: "سيتم تحضير طلبك قريباً" },
    preparing: { icon: "👨‍🍳", title: "جاري تحضير طلبك", message: "الطلب قيد التحضير الآن" },
    ready: { icon: "✅", title: "طلبك جاهز!", message: "يمكنك استلام طلبك الآن" },
  };

  const currentStatus = statusMap[status] || statusMap["new"];
  if (statusIcon) statusIcon.textContent = currentStatus.icon;
  if (statusTitle) statusTitle.textContent = currentStatus.title;
  if (statusMessage) statusMessage.textContent = currentStatus.message;

  document.querySelectorAll(".status-step").forEach(step => step.classList.remove("active"));
  const steps = ["new", "preparing", "ready"];
  const currentIndex = steps.indexOf(status);
  steps.forEach((step, index) => {
    if (index <= currentIndex) {
      document.querySelector(`[data-status="${step}"]`)?.classList.add("active");
    }
  });
  announceStatus(status);
}

// ==================== TTS HELPERS ====================
let audioUnlocked = false;
async function unlockAudio() {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === 'suspended') audioContext.resume();
    if ('speechSynthesis' in window) {
        const utterance = new SpeechSynthesisUtterance('');
        utterance.volume = 0;
        window.speechSynthesis.speak(utterance);
    }
    audioUnlocked = true;
}

function announceStatus(status) {
    if (!('speechSynthesis' in window)) return;
    const messages = { 'new': 'تم استلام طلبك بنجاح', 'preparing': 'جاري تحضير طلبك الآن', 'ready': 'طلبك جاهز، يرجى الاستلام' };
    const text = messages[status];
    if (!text) return;
    const speak = () => {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'ar-SA';
        utterance.rate = 0.9;
        window.speechSynthesis.speak(utterance);
    };
    if (window.speechSynthesis.getVoices().length === 0) {
        window.speechSynthesis.onvoiceschanged = () => { speak(); window.speechSynthesis.onvoiceschanged = null; };
    } else speak();
}

function openModal(id) { document.getElementById(id)?.classList.add("active"); }
function closeModal(id) { document.getElementById(id)?.classList.remove("active"); }

function showToast(message) {
  const toast = document.getElementById("toast");
  const msg = document.getElementById("toastMessage");
  if (msg) msg.textContent = message;
  toast?.classList.add("show");
  setTimeout(() => toast?.classList.remove("show"), 3000);
}

function playNotificationSound() {
  const audioContext = new (window.AudioContext || window.webkitAudioContext)();
  const osc = audioContext.createOscillator();
  const gain = audioContext.createGain();
  osc.connect(gain); gain.connect(audioContext.destination);
  osc.frequency.value = 800; osc.type = "sine";
  gain.gain.setValueAtTime(0.3, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
  osc.start(audioContext.currentTime); osc.stop(audioContext.currentTime + 0.5);
}

// ==================== EVENT LISTENERS ====================
function setupEventListeners() {
  document.querySelectorAll(".category-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.currentCategory = btn.dataset.category;
      document.querySelectorAll(".category-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      renderMenu();
    });
  });

  document.getElementById("closeCart")?.addEventListener("click", () => closeModal("cartModal"));
  document.getElementById("confirmOrder")?.addEventListener("click", submitOrder);
  document.getElementById("closeStatus")?.addEventListener("click", () => closeModal("statusModal"));
  
  document.querySelectorAll(".modal").forEach((modal) => {
    modal.addEventListener("click", (e) => {
      if (e.target === modal && modal.id !== 'welcomeModal') closeModal(modal.id);
    });
  });
}
