// === CONFIGURACIÓN GLOBAL ===
const businessName = "Minimarket Krea"; 
const taxRate = 0.00; 
const STORAGE_KEY = 'krea_pos_data_v3_adv'; // Clave actualizada

let inventory = [];
let dailySummary = { totalSales: 0, transactions: 0, itemsSold: 0, lastUpdate: new Date().toISOString().slice(0, 10) };
let salesHistory = []; 
let currentCart = [];
let transactionCounter = 1; 
let selectedCartIndex = -1; 
let editingProductId = null;

// Configuración Impresora (Persistente)
// Carga el estado guardado, si no existe asume true (activado)
let printerEnabled = localStorage.getItem('krea_printer_pref') !== 'false';

// Variables Búsqueda
let currentFilteredProducts = [];
let selectedProductIndex = -1;

// Variables Confirmación
let confirmCallback = null;

// Variables Finanzas
let currentDollarRate = 0;
let showOnlyNegative = false;

// Variables Notificaciones Persistentes
let dismissedLowStockIds = []; // IDs de productos ocultados manualmente de la lista de alertas

// --- VARIABLES DE COBRO AVANZADO ---
let checkoutState = {
    isActive: false,
    totalAmount: 0,
    remainingAmount: 0,
    payments: [], // { method: 'Efectivo', amountBs: 100, amountRef: 0, refType: 'Bs' }
    selectedMethodIndex: 0,
    methods: [
        { id: 'efectivo', label: 'Efectivo (Bs)', type: 'bs' },
        { id: 'divisas', label: 'Divisas ($)', type: 'usd' }, // Convierte
        { id: 'pago_movil', label: 'Pago Móvil', type: 'bs' },
        { id: 'punto', label: 'Punto de Venta', type: 'bs' },
        { id: 'transferencia', label: 'Transferencia', type: 'bs' },
        { id: 'biopago', label: 'Biopago', type: 'bs' }
    ]
};

// Sonido
function playScanBeep() {
    try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (AudioContext) {
            const ctx = new AudioContext();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.frequency.value = 1200;
            osc.type = 'sine';
            gain.gain.value = 0.1;
            osc.start();
            setTimeout(() => osc.stop(), 100);
        }
    } catch (e) { }
}

// Función auxiliar para actualizar visualmente el botón
function updatePrinterUI() {
    const btn = document.getElementById('btn-printer-toggle');
    if (!btn) return;
    if (printerEnabled) {
        btn.classList.remove('bg-gray-200', 'text-gray-600', 'border-gray-200');
        btn.classList.add('bg-blue-600', 'text-white', 'border-blue-600');
        btn.textContent = 'IMPRESORA: ON';
    } else {
        btn.classList.remove('bg-blue-600', 'text-white', 'border-blue-600');
        btn.classList.add('bg-gray-200', 'text-gray-600', 'border-gray-200');
        btn.textContent = 'IMPRESORA: OFF';
    }
}

// Toggle Impresora Actualizado
window.togglePrinter = () => {
    printerEnabled = !printerEnabled;
    // Guardar preferencia en localStorage
    localStorage.setItem('krea_printer_pref', printerEnabled);
    
    updatePrinterUI();
    
    if (printerEnabled) {
        showTopNotification('Impresión ACTIVADA', 'success');
    } else {
        showTopNotification('Impresión DESACTIVADA', 'warning');
    }
};

// --- FETCH DÓLAR ---
async function fetchDollarRate() {
    const statusIndicator = document.getElementById('dollar-status');
    const rateDisplay = document.getElementById('dollar-rate-display');
    const widget = document.getElementById('dollar-widget');

    if (widget) {
        widget.classList.add('bg-blue-50');
        setTimeout(() => widget.classList.remove('bg-blue-50'), 200);
    }
    
    try {
        if (rateDisplay) rateDisplay.textContent = "...";
        if (statusIndicator) statusIndicator.classList.add('animate-spin');
        
        const response = await fetch('https://open.er-api.com/v6/latest/USD');
        if (!response.ok) throw new Error('Error API');
        
        const data = await response.json();
        const rate = data.rates.VES; 
        
        if (rate) {
            currentDollarRate = rate;
            if (rateDisplay) rateDisplay.textContent = `${rate.toFixed(2)} Bs`;
            if (statusIndicator) {
                statusIndicator.classList.remove('animate-spin', 'text-red-500', 'text-gray-300');
                statusIndicator.classList.add('text-green-500');
            }
            updateReportsInterface();
            // Si el modal de cobro está abierto, actualizar cálculos
            if (checkoutState.isActive) updateCheckoutUI();
            
            // Actualizar UI del carrito por si cambia el total en USD
            updateCartDisplay();
            
            showTopNotification(`Tasa actualizada: ${rate.toFixed(2)} Bs`, 'success');
        } else { throw new Error('No VES rate'); }
    } catch (error) {
        console.error(error);
        if (rateDisplay) rateDisplay.textContent = "Manual";
        if (statusIndicator) {
            statusIndicator.classList.remove('animate-spin', 'text-green-500');
            statusIndicator.classList.add('text-red-500');
        }
    }
}

function showTopNotification(message, type = 'info') {
    const container = document.getElementById('notification-area');
    const el = document.createElement('div');
    let bgClass = type === 'warning' ? "bg-yellow-500" : (type === 'error' ? "bg-red-600" : (type === 'success' ? "bg-green-600" : "bg-blue-600"));
    
    el.className = `${bgClass} text-white px-6 py-3 rounded-lg shadow-xl font-bold text-sm mb-2 notification-enter flex items-center gap-2 pointer-events-auto min-w-[300px] justify-between z-[100]`;
    el.innerHTML = `<span>${message}</span>`;
    container.appendChild(el);
    setTimeout(() => { if (el.parentElement) el.remove(); }, 5000);
}

function checkInventoryAlerts() {
    const hasNegativeStock = inventory.some(p => p.stock < 0);
    const reportsTab = document.getElementById('reports-tab');
    const existingBadge = document.getElementById('inventory-alert-badge');
    if (existingBadge) existingBadge.remove();

    if (hasNegativeStock) {
        const badge = document.createElement('span');
        badge.id = 'inventory-alert-badge';
        badge.className = 'absolute -top-1 -right-1 flex h-3 w-3';
        badge.innerHTML = `<span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span><span class="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>`;
        reportsTab.classList.add('relative');
        reportsTab.appendChild(badge);
    }
}

function saveData() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ inventory, dailySummary, salesHistory, transactionCounter }));
    checkInventoryAlerts();
}

function loadDataFromLocal() {
    const storedData = localStorage.getItem(STORAGE_KEY);
    if (storedData) {
        try {
            const parsed = JSON.parse(storedData);
            inventory = parsed.inventory || [];
            dailySummary = parsed.dailySummary || { totalSales: 0, transactions: 0, itemsSold: 0, lastUpdate: new Date().toISOString().slice(0, 10) };
            salesHistory = parsed.salesHistory || [];
            transactionCounter = parsed.transactionCounter || 1;
            
            const today = new Date().toISOString().slice(0, 10);
            if (dailySummary.lastUpdate !== today) {
                dailySummary = { totalSales: 0, transactions: 0, itemsSold: 0, lastUpdate: today };
                saveData();
            }
        } catch (e) { console.error(e); }
    }
    updatePOSInterface();
    updateReportsInterface();
    checkInventoryAlerts();
    updatePrinterUI(); // Restaurar estado del botón de impresora
    document.getElementById('main-content').classList.remove('hidden');
    setTimeout(() => {
        const searchInput = document.getElementById('search-input');
        if (searchInput) searchInput.focus();
    }, 500);
}

function parseSheetData(data) {
    const products = [];
    data.forEach((row, index) => {
        // Detectar y saltar cabecera si la primera celda dice "Nombre" o "Producto"
        const firstCell = (row[0] || '').toString().trim().toLowerCase();
        if (index === 0 && (firstCell === 'nombre' || firstCell === 'producto' || firstCell === 'name')) return;

        // Orden solicitado: 
        // [0] Nombre
        // [1] Existencia
        // [2] Precio
        // [3] Código
        // [4] URL Imagen

        if (row.length >= 1) { // Flexibilidad si faltan columnas finales
                const name = (row[0] || '').toString().trim();
                
                // Parsear Existencia (Columna 1)
                let stockVal = row[1];
                let stock = 0;
                if (stockVal !== undefined && stockVal !== null && stockVal !== '') {
                let cleanStock = stockVal.toString().replace(/[^0-9-]/g, ''); // Solo números y guion
                stock = parseInt(cleanStock) || 0;
                }

                // Parsear Precio (Columna 2)
                let priceVal = row[2];
                let price = 0;
                if (priceVal !== undefined && priceVal !== null && priceVal !== '') {
                let cleanPrice = priceVal.toString().replace(/[^0-9.,]/g, '').replace(',', '.'); // Estandarizar decimales
                price = parseFloat(cleanPrice);
                }

                const barcode = (row[3] || '').toString().trim(); // Columna 3
                const image = (row[4] || '').toString().trim();   // Columna 4

                // Solo agregamos si tiene nombre. Aceptamos precio 0 o stock 0.
                if (name) {
                products.push({
                    id: 'L' + Math.random().toString(36).substring(2, 9),
                    name: name,
                    price: isNaN(price) ? 0 : Math.round(price * 100) / 100,
                    stock: stock, 
                    barcode: barcode || '', 
                    image: image || ''    
                });
                }
        }
    });
    return products;
}

function formatCurrency(value) {
    return new Intl.NumberFormat('es-VE', { style: 'currency', currency: 'VES', minimumFractionDigits: 2 }).format(value).replace('VES', 'Bs.');
}

function updateCartDisplay() {
    const cartList = document.getElementById('cart-items');
    const subtotalEl = document.getElementById('cart-subtotal');
    const totalEl = document.getElementById('cart-total');
    const totalUsdEl = document.getElementById('cart-total-usd');

    if (cartList) cartList.innerHTML = '';
    let subtotal = 0;

    if (currentCart.length > 0) {
        if (selectedCartIndex === -1 || selectedCartIndex >= currentCart.length) selectedCartIndex = currentCart.length - 1;
    } else selectedCartIndex = -1;

    if (currentCart.length === 0 && cartList) cartList.innerHTML = '<p class="text-center text-gray-400 p-4 italic">No hay productos en el ticket.</p>';

    currentCart.forEach((item, index) => {
        const itemTotal = item.price * item.quantity;
        subtotal += itemTotal;
        
        const isSelected = index === selectedCartIndex;
        const li = document.createElement('li');
        li.id = `cart-item-${index}`; 
        
        const baseClass = "cart-item-row relative flex justify-between items-center py-2 px-2 transition-all duration-100 cursor-pointer select-none rounded-lg mx-1 border-2 group";
        const selectedClass = isSelected 
            ? "bg-blue-50 border-blue-600 shadow-md transform scale-[1.01] z-10 font-bold text-gray-900" 
            : "bg-transparent border-transparent hover:bg-gray-50 text-gray-800 border-b-gray-100";
        
        const borderClass = isSelected ? "" : "border-b";

        li.className = `${baseClass} ${selectedClass} ${borderClass}`;
        li.onclick = () => { selectedCartIndex = index; updateCartDisplay(); };

        // Selección automática al pasar el mouse (para activar atajos de teclado rápidamente)
        li.onmouseenter = () => {
            if (selectedCartIndex !== index) {
                selectedCartIndex = index;
                updateCartDisplay();
            }
        };

        // NUEVO DISEÑO DE PRECIO Y CANTIDAD "ACOMODADO"
        li.innerHTML = `
            <div class="flex-1 min-w-0 pr-2">
                <span class="text-sm font-semibold block leading-tight mb-1 truncate" title="${item.name}">${item.name}</span>
                <div class="flex items-center gap-2 text-xs">
                        <div class="flex items-center bg-gray-100 px-1.5 py-0.5 rounded border border-gray-200">
                        <span class="text-[10px] text-gray-500 mr-1">Precio:</span>
                        <span class="font-medium text-gray-700">${formatCurrency(item.price)}</span>
                        </div>
                        <div class="flex items-center bg-blue-100 px-1.5 py-0.5 rounded border border-blue-200 text-blue-800">
                        <span class="text-[10px] font-bold uppercase mr-1">Cant:</span>
                        <span class="font-black text-sm">${item.quantity}</span>
                        </div>
                </div>
            </div>
            
            <!-- Botones SIEMPRE VISIBLES (opacity-100) y AZULES -->
            <div class="flex gap-1 mr-2 z-20 flex-shrink-0">
                    <button onclick="event.stopPropagation(); window.changeQuantity(${index}, -1)" class="w-8 h-8 flex items-center justify-center bg-blue-100 hover:bg-blue-200 text-blue-700 rounded-lg font-bold transition-colors border border-blue-200 shadow-sm" title="Restar">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M20 12H4"></path></svg>
                    </button>
                    <button onclick="event.stopPropagation(); window.changeQuantity(${index}, 1)" class="w-8 h-8 flex items-center justify-center bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold transition-colors border border-blue-600 shadow-sm" title="Sumar">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 4v16m8-8H4"></path></svg>
                    </button>
            </div>

            <div class="font-bold text-right w-20 text-sm flex-shrink-0">${formatCurrency(itemTotal)}</div>
        `;
        if (cartList) cartList.appendChild(li);
    });

    const total = subtotal; 
    if (subtotalEl) subtotalEl.textContent = formatCurrency(subtotal);
    if (totalEl) totalEl.textContent = formatCurrency(total);

    // Mostrar total en Dólares
    if (totalUsdEl) {
        if (currentDollarRate > 0) {
            const usdVal = total / currentDollarRate;
            totalUsdEl.textContent = `Ref: $${usdVal.toFixed(2)}`;
        } else {
            totalUsdEl.textContent = `Ref: $0.00`;
        }
    }

    if (selectedCartIndex !== -1) {
        setTimeout(() => {
            const el = document.getElementById(`cart-item-${selectedCartIndex}`);
            if (el) el.scrollIntoView({ behavior: 'auto', block: 'nearest' });
        }, 10);
    }
}

window.addToCart = (productId) => {
    const product = inventory.find(p => p.id === productId);
    if (!product) return;
    
    const existingItem = currentCart.find(item => item.id === productId);
    const currentQtyInCart = existingItem ? existingItem.quantity : 0;
    const nextQty = currentQtyInCart + 1;

    if (product.stock <= 0 || nextQty > product.stock) {
        showTopNotification(`⚠️ CARGAR EXISTENCIA POR FAVOR: ${product.name}`, 'warning');
    }

    if (existingItem) {
        existingItem.quantity += 1;
        selectedCartIndex = currentCart.indexOf(existingItem);
    } else {
        currentCart.push({ id: product.id, name: product.name, price: product.price, quantity: 1 });
        selectedCartIndex = currentCart.length - 1;
    }
    
    const searchInput = document.getElementById('search-input');
    if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
    }
    updatePOSInterface(); 
    updateCartDisplay();
};

window.changeQuantity = (index, delta) => {
    const item = currentCart[index];
    const product = inventory.find(p => p.id === item.id);
    const newQty = item.quantity + delta;
    
    if (newQty <= 0) window.removeFromCart(index);
    else {
        if (newQty > product.stock) showTopNotification(`⚠️ CARGAR EXISTENCIA POR FAVOR: ${product.name}`, 'warning');
        item.quantity = newQty;
        selectedCartIndex = index;
        updateCartDisplay();
    }
};

window.removeFromCart = (index) => {
    if (index >= 0 && index < currentCart.length) {
        const item = currentCart[index];
        showConfirmModal('Eliminar Producto', `¿Estás seguro de quitar "${item.name}" del ticket?`, () => {
            currentCart.splice(index, 1);
            selectedCartIndex = currentCart.length > 0 ? Math.max(0, index - 1) : -1;
            updateCartDisplay();
            document.getElementById('search-input').focus();
        });
    }
};

window.requestClearCart = () => {
    if (currentCart.length === 0) return;
    showConfirmModal('Anular Venta', '¿Desea vaciar todo el carrito y cancelar la venta actual?', () => {
        currentCart = [];
        selectedCartIndex = -1;
        updateCartDisplay();
        document.getElementById('search-input').focus();
    });
};

window.updatePOSInterface = () => {
    const productGrid = document.getElementById('product-grid');
    const searchInput = document.getElementById('search-input');
    const searchTerm = searchInput ? searchInput.value.toLowerCase().trim() : '';
    if (productGrid) productGrid.innerHTML = ''; 

    if (!searchTerm) {
        if (productGrid) productGrid.innerHTML = ''; 
        currentFilteredProducts = [];
        selectedProductIndex = -1;
        return;
    }

    currentFilteredProducts = inventory.filter(p =>
        p.name.toLowerCase().includes(searchTerm) || 
        (p.barcode && p.barcode.toLowerCase().includes(searchTerm))
    );
    currentFilteredProducts.sort((a, b) => a.name.localeCompare(b.name));

    if (selectedProductIndex >= currentFilteredProducts.length) selectedProductIndex = -1;

    if (currentFilteredProducts.length === 0 && productGrid) {
        productGrid.innerHTML = '<p class="col-span-full text-center text-gray-500 pt-8 italic font-medium">No se encontraron coincidencias.</p>';
        return;
    }

    currentFilteredProducts.forEach((product, index) => {
        const isSelected = index === selectedProductIndex;
        const button = document.createElement('button');
        button.id = `product-result-${index}`;
        
        let baseClasses = "w-full flex items-center p-4 bg-white border-b border-gray-100 hover:bg-gray-50 transition-all duration-150 text-left group first:rounded-t-lg last:rounded-b-lg border-l-4 border-l-transparent";
        if (product.stock <= 0) baseClasses += " bg-red-50/30"; 
        if (isSelected) baseClasses += " search-result-selected"; 
        
        button.className = baseClasses;
        button.onclick = () => window.addToCart(product.id);

        let imageHTML = product.image ? 
            `<div class="h-24 w-24 bg-contain bg-center bg-no-repeat rounded-md mr-4 flex-shrink-0 border border-gray-200 bg-white" style="background-image: url('${product.image}');"></div>` :
            `<div class="h-24 w-24 flex items-center justify-center bg-gray-100 rounded-md mr-4 flex-shrink-0 text-gray-300"><svg class="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg></div>`;

        // Renderizado especial en la lista para mostrar múltiples códigos si es muy largo
        let displayBarcode = product.barcode || '';
        // Si es muy largo (muchos códigos), lo acortamos visualmente
        if (displayBarcode.length > 25) {
            displayBarcode = displayBarcode.substring(0, 25) + '...';
        }

        button.innerHTML = `
            ${imageHTML}
            <div class="flex-1 min-w-0 pr-4 flex flex-col justify-center h-24">
                <p class="font-bold text-gray-800 text-lg leading-tight break-words group-hover:text-blue-700 transition-colors mb-1">${product.name}</p>
                ${product.barcode ? `<p class="text-xs text-gray-400 font-mono break-all" title="${product.barcode}">#${displayBarcode}</p>` : ''}
            </div>
            <div class="flex flex-col items-end flex-shrink-0 justify-center h-24">
                <span class="text-blue-700 font-black text-xl whitespace-nowrap mb-1">${formatCurrency(product.price)}</span>
                <span class="text-xs ${product.stock <= 0 ? 'text-white bg-red-600 font-bold px-2 py-1 rounded shadow-sm animate-pulse' : (product.stock <= 10 ? 'text-red-500 font-bold bg-red-50 px-2 py-1 rounded' : 'text-gray-500 bg-gray-100 px-2 py-1 rounded')}">Stock: ${product.stock}</span>
            </div>
        `;
        if (productGrid) productGrid.appendChild(button);
    });
}
window.handleSearchInput = (event) => window.updatePOSInterface();

// ==========================================
// === LÓGICA DE COBRO AVANZADO NUEVA ===
// ==========================================

window.initiateCheckout = () => {
    if (currentCart.length === 0) {
        showModal('Error', 'El carrito está vacío.');
        return;
    }
    
    // Calcular total directamente del array de objetos (Más preciso que leer el HTML)
    // Esto corrige el error de "precio de un producto" si el formato estaba mal
    const totalBs = currentCart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

    // Resetear estado de cobro
    checkoutState.isActive = true;
    checkoutState.totalAmount = totalBs;
    checkoutState.remainingAmount = totalBs;
    checkoutState.payments = [];
    
    // Mostrar modal
    document.getElementById('checkout-modal').classList.remove('hidden');
    
    // Inicializar con el primer método (Efectivo) y auto-llenar
    setTimeout(() => {
        selectCheckoutMethod(0);
        updateCheckoutUI(); // Actualizar UI inmediatamente para mostrar dolares
    }, 50);
};

function renderCheckoutMethods() {
    const list = document.getElementById('checkout-methods-list');
    list.innerHTML = '';
    
    checkoutState.methods.forEach((method, index) => {
        const li = document.createElement('li');
        const isSelected = index === checkoutState.selectedMethodIndex;
        
        li.className = `payment-method-item flex items-center p-3 rounded-lg cursor-pointer mb-2 ${isSelected ? 'payment-method-selected' : 'bg-gray-50 text-gray-600 hover:bg-gray-100'}`;
        li.onclick = () => selectCheckoutMethod(index);
        
        li.innerHTML = `
            <div class="w-full flex justify-between items-center">
                <span class="text-lg font-medium">${method.label}</span>
                ${isSelected ? '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"></path></svg>' : ''}
            </div>
        `;
        list.appendChild(li);
    });
}

function selectCheckoutMethod(index) {
    checkoutState.selectedMethodIndex = index;
    renderCheckoutMethods();
    
    const input = document.getElementById('checkout-amount-input');
    const method = checkoutState.methods[index];
    
    // Auto-llenar con el restante
    let valToFill = checkoutState.remainingAmount;
    
    // Si es divisa, convertir
    if (method.type === 'usd' && currentDollarRate > 0) {
        valToFill = valToFill / currentDollarRate;
    }
    
    // Mostrar con 2 decimales si hay monto, y seleccionar todo el texto
    input.value = valToFill > 0.01 ? valToFill.toFixed(2) : '';
    input.focus();
    input.select(); // Seleccionar todo para edición rápida
    
    // Actualizar label de moneda
    document.getElementById('checkout-currency-label').textContent = method.type === 'usd' ? '$' : 'Bs';
    
    updateCheckoutUI(); // Para actualizar textos de conversión
}

function updateCheckoutUI() {
    const method = checkoutState.methods[checkoutState.selectedMethodIndex];
    
    // Resumen de Montos
    document.getElementById('checkout-total').textContent = formatCurrency(checkoutState.totalAmount);
    
    // --- NUEVO: Mostrar equivalente en Dólares ---
    const totalUsdEl = document.getElementById('checkout-total-usd');
    if (totalUsdEl) {
        if (currentDollarRate > 0) {
            const valUsd = checkoutState.totalAmount / currentDollarRate;
            totalUsdEl.textContent = `Ref: $${valUsd.toFixed(2)}`;
        } else {
            totalUsdEl.textContent = "Ref: $0.00";
        }
    }
    // ---------------------------------------------
    
    const paid = checkoutState.totalAmount - checkoutState.remainingAmount;
    document.getElementById('checkout-paid').textContent = formatCurrency(paid);
    
    // El restante
    const remainingEl = document.getElementById('checkout-remaining');
    remainingEl.textContent = formatCurrency(checkoutState.remainingAmount);
    if (checkoutState.remainingAmount <= 0.01) {
        remainingEl.classList.remove('text-red-600');
        remainingEl.classList.add('text-green-600');
        if(checkoutState.remainingAmount < 0) remainingEl.textContent = "Cambio: " + formatCurrency(Math.abs(checkoutState.remainingAmount));
        else remainingEl.textContent = "Completo";
    } else {
        remainingEl.classList.add('text-red-600');
        remainingEl.classList.remove('text-green-600');
    }

    // Lista de pagos realizados (Desglose)
    const paymentsList = document.getElementById('checkout-payments-list');
    paymentsList.innerHTML = '';
    checkoutState.payments.forEach((p, idx) => {
        const div = document.createElement('div');
        div.className = "flex justify-between items-center text-sm border-b border-gray-100 py-1";
        let textAmount = formatCurrency(p.amountBs);
        if (p.refType === 'usd') {
            textAmount = `$${p.amountRef} (${formatCurrency(p.amountBs)})`;
        }
        div.innerHTML = `
            <span class="font-bold text-gray-600">${p.method}</span>
            <div class="flex items-center gap-2">
                <span>${textAmount}</span>
                <button onclick="removePayment(${idx})" class="text-red-400 hover:text-red-600 font-bold px-1">X</button>
            </div>
        `;
        paymentsList.appendChild(div);
    });

    // Conversión en tiempo real si es divisa
    const inputVal = parseFloat(document.getElementById('checkout-amount-input').value) || 0;
    const conversionHint = document.getElementById('checkout-conversion-hint');
    
    if (method.type === 'usd' && currentDollarRate > 0) {
        const inBs = inputVal * currentDollarRate;
        conversionHint.textContent = `= ${formatCurrency(inBs)}`;
        conversionHint.classList.remove('hidden');
    } else {
        conversionHint.classList.add('hidden');
    }
}

function addPayment() {
    const input = document.getElementById('checkout-amount-input');
    const amountVal = parseFloat(input.value);
    
    if (!amountVal || amountVal <= 0) return;

    const method = checkoutState.methods[checkoutState.selectedMethodIndex];
    let amountBs = amountVal;
    let amountRef = 0;
    let refType = 'bs';

    if (method.type === 'usd') {
        if (currentDollarRate <= 0) {
            showTopNotification('Error: Tasa de dólar no definida', 'error');
            return;
        }
        amountBs = amountVal * currentDollarRate;
        amountRef = amountVal;
        refType = 'usd';
    }

    checkoutState.payments.push({
        method: method.label,
        amountBs: amountBs,
        amountRef: amountRef,
        refType: refType
    });

    checkoutState.remainingAmount -= amountBs;
    
    input.value = '';
    updateCheckoutUI();
    
    // Si ya se cubrió el monto, finalizar automáticamente (opcional, aquí solo avisamos)
    if (checkoutState.remainingAmount <= 0.05) {
        document.getElementById('btn-process-payment').focus();
    } else {
        input.focus();
    }
}

function removePayment(index) {
    const p = checkoutState.payments[index];
    checkoutState.remainingAmount += p.amountBs;
    checkoutState.payments.splice(index, 1);
    updateCheckoutUI();
    document.getElementById('checkout-amount-input').focus();
}

window.processCheckout = () => {
    if (checkoutState.payments.length === 0 && checkoutState.totalAmount > 0) {
        showTopNotification('Debe agregar al menos un pago', 'warning');
        return;
    }
    if (checkoutState.remainingAmount > 0.5) { // Margen de error pequeño
        showTopNotification(`Faltan ${formatCurrency(checkoutState.remainingAmount)} por pagar`, 'warning');
        return;
    }

    const clientName = document.getElementById('client-name-input').value.trim() || 'Consumidor Final';
    const clientId = document.getElementById('client-id-input').value.trim() || ''; // Capturar Cédula
    
    // Reducir stock
    let lowStockAlerts = [];
    currentCart.forEach(item => {
        const idx = inventory.findIndex(p => p.id === item.id);
        if (idx !== -1) {
            inventory[idx].stock -= item.quantity;
            if (inventory[idx].stock <= 10) lowStockAlerts.push(inventory[idx].name);
        }
    });
    if (lowStockAlerts.length > 0) showTopNotification('Algunos productos tienen stock bajo', 'warning');
/* CONTINUATION_MARKER */
