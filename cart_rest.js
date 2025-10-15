

 
const FIREBASE_PROJECT_ID = "online-shopping-12283";
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const FIRESTORE_COMMIT = `${FIRESTORE_BASE}:commit`;

function getAuthHeader() {
  const token = sessionStorage.getItem("firebase_id_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// Convert Firestore document fields → JS object
function firestoreToObj(fields) {
  const obj = {};
  if (!fields) return obj;
  for (const [k, v] of Object.entries(fields)) {
    if (v.stringValue !== undefined) obj[k] = v.stringValue;
    else if (v.integerValue !== undefined) obj[k] = parseInt(v.integerValue, 10);
    else if (v.doubleValue !== undefined) obj[k] = Number(v.doubleValue);
    else if (v.booleanValue !== undefined) obj[k] = v.booleanValue;
    else if (v.timestampValue !== undefined) obj[k] = v.timestampValue;
  }
  return obj;
}

// GET a document by path
async function getDocumentByPath(path) {
  const url = `${FIRESTORE_BASE}/${path}`;
  const res = await fetch(url, { headers: getAuthHeader() });
  if (!res.ok) {
    if (res.status === 404) return null;
    throw new Error(`GET doc ${path} failed: ${res.status}`);
  }
  const d = await res.json();
  return { id: d.name.split("/").pop(), ...firestoreToObj(d.fields), __name: d.name, __updateTime: d.updateTime };
}

// List documents in a subcollection
async function listSubcollection(parentPath, subcollection) {
  const url = `${FIRESTORE_BASE}/${parentPath}/${subcollection}`;
  const res = await fetch(url, { headers: getAuthHeader() });
  if (!res.ok) {
    if (res.status === 404) return [];
    throw new Error(`List subcollection failed: ${res.status}`);
  }
  const data = await res.json();
  if (!data.documents) return [];
  return data.documents.map(d => ({ id: d.name.split("/").pop(), ...firestoreToObj(d.fields), __name: d.name }));
}

// Get product by ID
async function getProduct(productId) {
  return getDocumentByPath(`products/${productId}`);
}

// Add item to cart (as subcollection document)
export async function addToCart(productId, qty = 1) {
  const uid = sessionStorage.getItem("firebase_uid") || sessionStorage.getItem("user_email");
  if (!uid) return alert("Please sign in first.");

  // 1️⃣ Get product
  const product = await getProduct(productId);
  if (!product) return alert("Product not found.");
  if ((product.quantity || 0) < qty) return alert("Not enough stock!");

  // 2️⃣ Prepare new cart item
  const cartItem = {
    productId,
    qty,
    addedAt: new Date().toISOString()
  };

  // 3️⃣ Reduce product stock
  const newQty = (product.quantity || 0) - qty;

  // 4️⃣ Build commit: update product, add cart item
  const writes = [
    {
      update: {
        name: product.__name,
        fields: {
          ...Object.fromEntries(Object.entries(product).filter(kv => !["__name","__updateTime","id"].includes(kv[0]))
            .map(([k,v]) => (typeof v === "number" ? { doubleValue: v } : { stringValue: String(v) }))),
          quantity: { integerValue: `${newQty}` }
        },
        currentDocument: product.__updateTime ? { updateTime: product.__updateTime } : { exists: true }
      }
    },
    {
      update: {
        name: `${FIRESTORE_BASE}/carts/${uid}/items/${productId}`,
        fields: {
          productId: { stringValue: cartItem.productId },
          qty: { integerValue: `${cartItem.qty}` },
          addedAt: { stringValue: cartItem.addedAt }
        }
      }
    }
  ];

  const res = await fetch(FIRESTORE_COMMIT, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: JSON.stringify({ writes })
  });

  if (!res.ok) {
    const txt = await res.text();
    console.error("Add to cart failed:", txt);
    return alert("❌ Cannot add to cart");
  }

  alert("✅ Added to cart successfully!");
  loadCart();
}

// Load cart items from subcollection
async function loadCart() {
  const uid = sessionStorage.getItem("firebase_uid") || sessionStorage.getItem("user_email");
  if (!uid) {
    document.getElementById("cart-items").innerHTML = "<p>Please log in to see your cart.</p>";
    return;
  }

  const items = await listSubcollection(`carts/${uid}`, "items");
  const container = document.getElementById("cart-items");
  container.innerHTML = "";

  if (!items.length) {
    container.innerHTML = "<p>Your cart is empty.</p>";
    return;
  }

  let totalPrice = 0;

  for (const item of items) {
    const product = await getProduct(item.productId);
    if (!product) continue;
    const name = product.name || "Unnamed";
    const price = Number(product.price || 0);
    const image = product.image || "";
    const subtotal = price * (item.quantity || 0);
    totalPrice += subtotal;

    const div = document.createElement("div");
    div.className = "cart-item";
    div.innerHTML = `
      <img src="${image}" style="width:80px;height:80px;object-fit:cover;border-radius:5px;">
      <div>
        <h4>${name}</h4>
        <p>Price: ₹${price}</p>
        <p>Qty: ${item.quantity}</p>
        <p>Subtotal: ₹${subtotal}</p>
      </div>
      <button data-path="carts/${uid}/items/${item.id}" class="remove-btn" style="background-color:red;color:white;border:none;padding:5px 10px;border-radius:5px;cursor:pointer;">Remove</button>
    `;
    container.appendChild(div);
  }

  const totalDiv = document.createElement("div");
  totalDiv.style.margin = "10px";
  totalDiv.innerHTML = `<h3>Total: ₹${totalPrice}</h3>`;
  container.appendChild(totalDiv);

  // Remove button
  document.querySelectorAll(".remove-btn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const path = btn.getAttribute("data-path");
      if (!confirm("Remove this item from cart?")) return;

      const cartDoc = await getDocumentByPath(path);
      if (!cartDoc) { alert("Not found"); loadCart(); return; }

      const productDoc = await getProduct(cartDoc.productId);
      if (!productDoc) { 
        await fetch(`${FIRESTORE_BASE}/${path}`, { method: "DELETE", headers: getAuthHeader() });
        alert("Removed"); loadCart(); return;
      }

      const newQty = (parseInt(productDoc.quantity || 0, 10)) + (parseInt(cartDoc.qty || 0, 10));


const productUpdate = {
  update: {
    name: `projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/products/${cartDoc.productId}`,
    fields: {
      ...Object.fromEntries(
        Object.entries(productDoc)
          .filter(([k, v]) => !["__name", "__updateTime", "id"].includes(k))
          .map(([k, v]) => {
            if (typeof v === "number") return [k, { doubleValue: v }];
            else if (typeof v === "string") return [k, { stringValue: v }];
            else if (typeof v === "boolean") return [k, { booleanValue: v }];
            else return [k, { stringValue: String(v) }];
          })
      ),
      quantity: { integerValue: `${newQty}` }
    }
  }
};



const deleteCartItem = {
  delete: `projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/carts/${uid}/items/${cartDoc.id}`
};

      // const deleteCartItem = { delete: `${FIRESTORE_BASE}/${path}` };

      const resp = await fetch(FIRESTORE_COMMIT, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ writes: [productUpdate, deleteCartItem] })
      });

      if (!resp.ok) {
        const txt = await resp.text();
        console.error("Remove failed:", txt);
        alert("Failed to remove item");
      } else {
        alert("Item removed and stock updated.");
        loadCart();
      }
    });
  });
}

// Checkout: delete all cart items
document.getElementById("checkout-btn").addEventListener("click", async () => {
  const uid = sessionStorage.getItem("firebase_uid") || sessionStorage.getItem("user_email");
  if (!uid) return alert("Sign in first");
  if (!confirm("Place order and clear cart?")) return;

  const items = await listSubcollection(`carts/${uid}/items`);
if (!items.length) { 
  alert("Cart empty"); 
  return; 
}


  const writes = items.map(i => ({ delete: `${FIRESTORE_BASE}/carts/${uid}/items/${i.id}` }));

  const resp = await fetch(FIRESTORE_COMMIT, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: JSON.stringify({ writes })
  });

  if (!resp.ok) { alert("Checkout failed"); console.error(await resp.text()); }
  else { alert("✅ Order placed! Cart cleared."); loadCart(); }
});

// Init
loadCart();
