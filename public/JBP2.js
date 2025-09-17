/* JBP2.js - combined, skeleton + product modal + checkout
   Assumes your HTML has elements with the IDs used below:
   - #products, #buyBtn, #checkoutModal, #productModal, #confirmation, #checkoutForm, etc.
   Backend API: https://glam-store.onrender.com/api/products
*/


// === Service Worker registration (put near top of JBP2.js) ===
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js')
      .then(reg => {
        console.log('Service Worker registered:', reg);

        // Listen for updates (optional)
        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          console.log('New SW found', newWorker);
          newWorker.addEventListener('statechange', () => {
            console.log('SW state:', newWorker.state);
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              // A new SW installed and will take control on next navigation/refresh
              console.log('New content available; please refresh.');
            }
          });
        });
      })
      .catch(err => console.error('SW registration failed:', err));
  });
}

const API_BASE = "https://glam-store.onrender.com"; // backend root

// ==============================
// STEP 0: DOM references & helpers
// ==============================
const productsContainer = document.getElementById('products');
const buyBtn = document.getElementById('buyBtn');
const confirmationSection = document.getElementById('confirmation');
const totalPriceElement = document.getElementById('totalPrice'); // optional; may be null
const confirmBtn = document.getElementById('confirmBtn'); // optional; may be null

// Product modal elements (must exist in HTML)
const productModal = document.getElementById("productModal");
const modalClose = document.querySelector(".close-product-modal");
const modalProdName = document.getElementById("modalProdName");
const modalImage = document.getElementById("modalImage");
const modalDesc = document.getElementById("modalDesc");
const modalPrice = document.getElementById("modalPrice");
const modalQty = document.getElementById("modalQty");
const modalQtyPlus = document.getElementById("modalQtyPlus");
const modalQtyMinus = document.getElementById("modalQtyMinus");
const modalTotal = document.getElementById("modalTotal");
const modalAddCart = document.getElementById("modalAddCart"); // optional button
const modalBuyNow = document.getElementById("modalBuyNow");   // optional button

// Checkout modal elements (from your checkout HTML)
const checkoutModal = document.getElementById("checkoutModal");
const closeCheckoutBtn = document.querySelector(".close-modal");
const selectedItemsList = document.getElementById("selectedItemsList");
const modalTotalPrice = document.getElementById("modalTotalPrice");
const checkoutForm = document.getElementById("checkoutForm");

// small safety checks - if some elements are missing we avoid runtime crashes
function el(name, fallback = null) {
  const v = document.getElementById(name);
  return v || fallback;
}

function formatOrderTime(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString();
}

function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// ==============================
// STEP 1: Skeleton UI (quick placeholder while loading)
// ==============================
function renderSkeletons(count = 6) {
  productsContainer.innerHTML = "";
  for (let i = 0; i < count; i++) {
    const skeleton = document.createElement('div');
    skeleton.className = 'skeleton-card'; // your CSS targets .skeleton-card

    // Use the skeleton structure you created (keeps the layout similar to product card)
    skeleton.innerHTML = `
      <div class="product-image skeleton-block"></div>
      <div class="product-info">
        <div class="skeleton-line short"></div>
        <div class="skeleton-line"></div>
        <div class="skeleton-line"></div>
      </div>
      <div class="product-select skeleton-block"></div>
    `;
    productsContainer.appendChild(skeleton);
  }
}

// ==============================
// STEP 2: Render real products (after fetch)
// ==============================
function renderProducts(products = []) {
  productsContainer.innerHTML = "";
  products.forEach(p => {
    const image = p.imageUrl || "https://via.placeholder.com/150?text=No+Image";
    const name = p.name || "Unnamed";
    const brand = p.brand || "Unknown";
    const price = Number(p.price || 0);
//const description = p.description || "";

    const productDiv = document.createElement('div');
    productDiv.className = 'product';

    // Use innerHTML for first part; we'll set checkbox dataset values programmatically to be safe
    productDiv.innerHTML = `
      <div class="product-image">
        <img src="${escapeHtml(image)}" alt="${escapeHtml(name)}" loading="lazy"
             onerror="this.onerror=null; this.src='https://via.placeholder.com/150?text=No+Image';">
      </div>
      <div class="product-info">
        <p><strong>${escapeHtml(name)}</strong></p>
        <p>Brand: ${escapeHtml(brand)}</p>
        <p>Price: ${formatNumber(price)} Shillings</p>
      </div>
      <div class="product-select">
        <label>
          <input type="checkbox"> Select
        </label>
      </div>
    `;

    // append to DOM
    productsContainer.appendChild(productDiv);

    // now configure the checkbox safely via JS (avoid breaking with special chars)
    const cb = productDiv.querySelector('input[type="checkbox"]');
    if (!cb) return;

    cb.value = String(price);
    cb.dataset.price = String(price);
    cb.dataset.name = name;
    cb.dataset.image = image;
   // cb.dataset.desc = description;
    cb.dataset.quantity = cb.dataset.quantity || '1';

    // When user checks the box we open product modal to choose quantity
    cb.addEventListener('change', () => {
      if (cb.checked) {
        openProductModal(cb);
      } else {
        // When user unchecks we hide modal if it belongs to this checkbox
        if (productModal) productModal.style.display = 'none';
        if (currentCheckbox === cb) currentCheckbox = null;
      }
    });

    // Optional: allow clicking image to open same modal (handy for UX)
    const imgEl = productDiv.querySelector('.product-image img');
    if (imgEl) {
      imgEl.addEventListener('click', () => {
        // keep checkbox checked when opening via image
        cb.checked = true;
        openProductModal(cb);
      });
    }
  });
}

// ==============================
// STEP 3: Product modal behavior (qty, subtotal, add-to-cart, buy-now)
// ==============================
let currentCheckbox = null;

function openProductModal(checkbox) {
  if (!productModal) return;
  currentCheckbox = checkbox;

  // Fill UI (safely)
  modalProdName.textContent = checkbox.dataset.name || 'Unnamed';
  modalImage.src = checkbox.dataset.image || 'https://via.placeholder.com/400?text=No+Image';
  modalImage.alt = checkbox.dataset.name || 'Product image';
  modalDesc.textContent = checkbox.dataset.desc || '';
  modalPrice.textContent = formatNumber(Number(checkbox.dataset.price || 0)) + ' TZS';

  // quantity
  const q = parseInt(checkbox.dataset.quantity || '1', 10) || 1;
  modalQty.value = String(q);

  updateModalTotal();

  productModal.style.display = 'block';
}

function updateModalTotal() {
  if (!currentCheckbox) return;
  const price = parseFloat(currentCheckbox.dataset.price || '0') || 0;
  const qty = Math.max(1, parseInt(modalQty.value || '1', 10) || 1);
  modalTotal.textContent = formatNumber(price * qty) + ' TZS';
  currentCheckbox.dataset.quantity = String(qty);
}

// qty controls (guard for element presence)
if (modalQtyPlus) modalQtyPlus.addEventListener('click', () => { modalQty.value = String((parseInt(modalQty.value||'1',10)||1) + 1); updateModalTotal(); });
if (modalQtyMinus) modalQtyMinus.addEventListener('click', () => { modalQty.value = String(Math.max(1, (parseInt(modalQty.value||'1',10)||1) - 1)); updateModalTotal(); });
if (modalQty) modalQty.addEventListener('input', updateModalTotal);

// close modal behavior
if (modalClose) modalClose.addEventListener('click', () => {
  if (productModal) productModal.style.display = 'none';
});

// close clicking backdrop
if (productModal) productModal.addEventListener('click', (e) => {
  if (e.target === productModal) productModal.style.display = 'none';
});

// optional Add to cart button in modal (if present): keep checkbox checked and save qty
if (modalAddCart) modalAddCart.addEventListener('click', () => {
  if (!currentCheckbox) return;
  currentCheckbox.checked = true;
  currentCheckbox.dataset.quantity = String(Math.max(1, parseInt(modalQty.value||'1',10)));
  productModal.style.display = 'none';
  // small UX feedback
  try { alert(`Added to cart: ${currentCheckbox.dataset.name} × ${currentCheckbox.dataset.quantity}`); } catch(e){}
});

// optional Buy now from modal (if present)
if (modalBuyNow) modalBuyNow.addEventListener('click', () => {
  if (!currentCheckbox) return;
  currentCheckbox.checked = true;
  currentCheckbox.dataset.quantity = String(Math.max(1, parseInt(modalQty.value||'1',10)));
  productModal.style.display = 'none';
  // trigger main Buy flow
  if (buyBtn) buyBtn.click();
});

// ==============================
// STEP 4: Checkout modal behavior
// ==============================
if (buyBtn) {
  buyBtn.addEventListener('click', () => {
    // hide product modal if open
    if (productModal) productModal.style.display = 'none';
    currentCheckbox = null;

    const productCheckboxes = Array.from(document.querySelectorAll('#products input[type="checkbox"]'));
    let total = 0;
    let summary = '';

    productCheckboxes.forEach(cb => {
      if (cb.checked) {
        const qty = Math.max(1, parseInt(cb.dataset.quantity || '1', 10) || 1);
        const price = parseFloat(cb.dataset.price || cb.value || '0') || 0;
        const subtotal = qty * price;
        total += subtotal;
        summary += `<p>✔ ${escapeHtml(cb.dataset.name || 'Unnamed')} — ${qty} × ${formatNumber(price)} = ${formatNumber(subtotal)} TZS</p>`;
      }
    });

    if (total === 0) {
      alert('Please select at least one product before buying.');
      return;
    }

    if (selectedItemsList) selectedItemsList.innerHTML = summary;
    if (modalTotalPrice) modalTotalPrice.textContent = `Total Price: ${formatNumber(total)} TZS`;
    if (checkoutModal) checkoutModal.style.display = 'block';
  });
}

// close checkout modal
if (closeCheckoutBtn) closeCheckoutBtn.addEventListener('click', () => { if (checkoutModal) checkoutModal.style.display = 'none'; });
if (checkoutModal) checkoutModal.addEventListener('click', (e) => { if (e.target === checkoutModal) checkoutModal.style.display = 'none'; });

// ==============================
// STEP 5: Confirm purchase (checkout form submit -> WhatsApp)
// ==============================
if (checkoutForm) {
  checkoutForm.addEventListener('submit', (e) => {
    e.preventDefault();

    const name = (document.getElementById('name') || {}).value?.trim() || '';
    const phone = (document.getElementById('modalPhone') || {}).value?.trim() || '';
    const location = (document.getElementById('modalLocation') || {}).value?.trim() || '';
    const payment = (document.getElementById('modalPayment') || {}).value || '';

    if (!name=== '' || !phone=== '' || !location=== '') {
      alert('Please enter your Full name, phone number, and delivery location.');
      return;
    }

    const selected = Array.from(document.querySelectorAll('#products input[type="checkbox"]:checked'))
      .map(cb => {
        const qty = Math.max(1, parseInt(cb.dataset.quantity || '1', 10) || 1);
        const price = parseFloat(cb.dataset.price || cb.value || '0') || 0;
        return {
          name: cb.dataset.name || 'Unnamed',
          price,
          qty,
          subtotal: price * qty,
          image: cb.dataset.image || ''
        };
      });

    if (selected.length === 0) {
      alert('No products selected.');
      return;
    }

    const total = selected.reduce((s, it) => s + (it.subtotal || 0), 0);

    const itemsText = selected.map((it, i) => {
      const line = `${i+1}. ${it.name} — ${formatNumber(it.price)} TZS × ${it.qty} = ${formatNumber(it.subtotal)} TZS`;
      return it.image ? `${line}\n   ${it.image}` : line;
    }).join('\n\n');

    const timePlaced = formatOrderTime(new Date());

    const message =
`New Order
Time: ${timePlaced}
Name: ${name}
Phone: ${phone}
Location: ${location}
Payment: ${payment}

Items:
${itemsText}

Total: ${formatNumber(total)} TZS`;

    const whatsappNumber = "255712393685"; // change to your number
    const whatsappURL = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
    window.open(whatsappURL, "_blank");

    // close checkout & show confirmation
    if (checkoutModal) checkoutModal.style.display = 'none';
    if (confirmationSection) confirmationSection.style.display = 'block';
    console.log('Order confirmed! Message sent to WhatsApp.');
  });
}

// ==============================
// STEP 6: Data loader (skeleton -> fetch -> render)
// ==============================
async function loadProducts() {
  // 1) show skeletons immediately
  renderSkeletons(6);

  try {
    // 2) fetch real data
    const res = await fetch(`${API_BASE}/api/products`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const products = await res.json();

    // 3) render UI
    renderProducts(products);
  } catch (err) {
    console.error('Error loading products:', err);
    productsContainer.innerHTML = '<p style="padding:20px;">Error loading products. Please try again later.</p>';
  }
}

// start when DOM ready
window.addEventListener('DOMContentLoaded', loadProducts);