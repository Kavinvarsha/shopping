// dashboard_rest.js (module)
const FIREBASE_API_KEY = "AIzaSyAEQthUGYMKHwMVsrQ3thwyrmNvPbWo3bE";
const FIREBASE_PROJECT_ID = "online-shopping-12283";
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;
const FIRESTORE_COMMIT = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents:commit`;

/* ===== helpers ===== */
function getAuthHeader() {
  const token = sessionStorage.getItem("firebase_id_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function docName(collection, id) {
  return `${FIRESTORE_BASE}/${collection}/${id}`;
}

function subcollectionParentName(parentCollection, parentId, subCollection) {
  return `${FIRESTORE_BASE}/${parentCollection}/${parentId}/${subCollection}`;
}

function docFullName(path) { // pass like "products/abcd"
  return `${FIRESTORE_BASE}/${path}`;
}

function firestoreToObj(fields) {
  // loosely converts Firestore typed fields to plain JS object
  const obj = {};
  if (!fields) return obj;
  for (const [k, v] of Object.entries(fields)) {
    if (v.stringValue !== undefined) obj[k] = v.stringValue;
    else if (v.integerValue !== undefined) obj[k] = parseInt(v.integerValue, 10);
    else if (v.doubleValue !== undefined) obj[k] = Number(v.doubleValue);
    else if (v.timestampValue !== undefined) obj[k] = v.timestampValue;
    else if (v.booleanValue !== undefined) obj[k] = v.booleanValue;
    else if (v.mapValue !== undefined) obj[k] = firestoreToObj(v.mapValue.fields);
    // add types as needed
  }
  return obj;
}

function toFirestoreFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "string") fields[k] = { stringValue: v };
    else if (Number.isInteger(v)) fields[k] = { integerValue: `${v}` };
    else if (typeof v === "number") fields[k] = { doubleValue: v };
    else if (typeof v === "boolean") fields[k] = { booleanValue: v };
    else if (v instanceof Date) fields[k] = { timestampValue: v.toISOString() };
    else if (v === null) fields[k] = { nullValue: null };
    else fields[k] = { stringValue: String(v) };
  }
  return fields;
}

/* ===== basic Firestore REST wrappers ===== */
async function listCollection(collectionName) {
  const url = `${FIRESTORE_BASE}/${collectionName}`;
  const res = await fetch(url, { headers: { ...getAuthHeader() } });
  if (!res.ok) {
    if (res.status === 404) return []; // no documents
    throw new Error(`Failed list ${collectionName}: ${res.status}`);
  }
  const data = await res.json();
  // data.documents is array of doc objects
  if (!data.documents) return [];
  return data.documents.map(d => {
    return { id: d.name.split("/").pop(), ...firestoreToObj(d.fields), __updateTime: d.updateTime };
  });
}

async function getDocumentByPath(path) { // "products/{id}"
  const url = `${FIRESTORE_BASE}/${path}`;
  const res = await fetch(url, { headers: { ...getAuthHeader() } });
  if (!res.ok) {
    if (res.status === 404) return null;
    throw new Error(`GET doc ${path} failed: ${res.status}`);
  }
  const d = await res.json();
  return { id: d.name.split("/").pop(), ...firestoreToObj(d.fields), __name: d.name, __updateTime: d.updateTime };
}
// ===== Firestore REST helpers =====
async function patchDocByPath(path, data) {
  const res = await fetch(`${FIRESTORE_BASE}/${path}?currentDocument.exists=true`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: JSON.stringify({ fields: toFirestoreFields(data) })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`PATCH ${path} failed: ${res.status} - ${errText}`);
  }
  return res.json();
}

async function createDocWithId(collection, id, data) {
  const res = await fetch(`${FIRESTORE_BASE}/${collection}/${id}`, {
    method: "PATCH", // PATCH creates doc if it doesn't exist
    headers: { "Content-Type": "application/json", ...getAuthHeader() },
    body: JSON.stringify({ fields: toFirestoreFields(data) })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`CREATE ${collection}/${id} failed: ${res.status} - ${errText}`);
  }
  return res.json();
}


// async function createDocWithId(collectionName, id, obj) {
//   const url = `${FIRESTORE_BASE}/${collectionName}/${id}`;
//   const body = { fields: toFirestoreFields(obj) };
//   const res = await fetch(url, {
//     method: "PATCH",
//     headers: { "Content-Type": "application/json", ...getAuthHeader() },
//     body: JSON.stringify(body)
//   });
//   if (!res.ok) throw new Error(`Create doc failed: ${res.status}`);
//   return res.json();
// }

// async function patchDocByPath(path, obj) {
//   const url = `${FIRESTORE_BASE}/${path}`;
//   const body = { fields: toFirestoreFields(obj) };
//   const res = await fetch(url, {
//     method: "PATCH",
//     headers: { "Content-Type": "application/json", ...getAuthHeader() },
//     body: JSON.stringify(body)
//   });
//   if (!res.ok) throw new Error(`Patch doc ${path} failed: ${res.status}`);
//   return res.json();
// }

async function deleteDocByPath(path) {
  const url = `${FIRESTORE_BASE}/${path}`;
  const res = await fetch(url, { method: "DELETE", headers: { ...getAuthHeader() } });
  if (!res.ok) throw new Error(`Delete ${path} failed: ${res.status}`);
  return true;
}

/* ===== UI + load logic ===== */
// async function loadCategories() {
//   const container = document.getElementById("collections");
//   // categories are loaded then shown as buttons in top of collections
//   const cats = await listCollection("categories");
//   // append category buttons to a small area above products (we'll add them to 'collections' but you'll replace)
//   container.innerHTML = "";
//   cats.forEach(cat => {
//     const btn = document.createElement("button");
//     btn.textContent = cat.name;
//     btn.className = "category-btn";
//     btn.addEventListener("click", () => loadProductsByCategory(cat.name));
//     container.appendChild(btn);
//   });
//   // also load all products by default
//   const products = await listCollection("products");
//   displayProducts(products);
// }

// function displayProducts(products) {
//   const container = document.getElementById("collections");
//   // keep category buttons at top - rebuild below them
//   // We'll re-create layout: first a categories bar, then a grid.
//   // Simpler: create a grid under categories
//   // Remove previous product-grid if exists
//   let grid = document.getElementById("product-grid");
//   if (grid) grid.remove();
//   grid = document.createElement("div");
//   grid.id = "product-grid";
//   grid.style.display = "flex";
//   grid.style.flexWrap = "wrap";
//   grid.style.gap = "10px";
//   products.forEach(p => {
//     const div = document.createElement("div");
//     div.className = "product-card";
//     div.style.border = "1px solid #ccc";
//     div.style.padding = "10px";
//     div.style.borderRadius = "10px";
//     div.style.width = "220px";
//     div.style.textAlign = "center";
//     div.style.margin = "10px";
//     div.style.boxShadow = "0 2px 6px rgba(0,0,0,0.1)";

//     let html = `
//       <h4>${p.name}</h4>
//       <p>Brand: ${p.brand || "-"}</p>
//       <p>Colour: ${p.colour || "-"}</p>
//       <p>Qty: ${p.quantity ?? "-"}</p>
//       <p>Price: ₹${p.price ?? "-"}</p>
//     `;
//     if (p.image) {
//       html = `<img src="${p.image}" style="width:100%; height:150px; object-fit:cover; border-radius:5px;">` + html;
//     }

//     const role = sessionStorage.getItem("user_role") || "user";
//     if (role === "admin") {
//       html += `<button onclick="editProductRest('${p.id}')">✏️ Edit</button>
//                <button onclick="deleteProductRest('${p.id}')">🗑️ Delete</button>`;
//     } else {
//       html += `<button onclick="addToCartRest('${p.id}')">🛒 Add to Cart</button>`;
//     }

//     div.innerHTML = html;
//     grid.appendChild(div);
//   });

//   document.getElementById("collections").appendChild(grid);
// }
/* ===== load categories & products mapping (fixed) ===== */

async function loadCategories() {
  const container = document.getElementById("collections");
  container.innerHTML = "<p>Loading categories...</p>";

  const cats = await listCollection("categories");

  container.innerHTML = ""; // clear before showing categories

  // Create a div for categories
  const catDiv = document.createElement("div");
  catDiv.id = "category-bar";
  catDiv.style.display = "flex";
  catDiv.style.flexWrap = "wrap";
  catDiv.style.gap = "8px";
  catDiv.style.marginBottom = "20px";

  cats.forEach(cat => {
    const btn = document.createElement("button");
    btn.textContent = cat.name;
    btn.className = "category-btn";
    btn.addEventListener("click", () => loadProductsByCategory(cat.name)); // click → load products
    catDiv.appendChild(btn);
  });

  container.appendChild(catDiv);

  
}

async function loadProductsByCategory(categoryName = null) {
  const container = document.getElementById("collections");
  // remove old product grid if exists
  let oldGrid = document.getElementById("product-grid");
  if (oldGrid) oldGrid.remove();

  const oldTitles = container.querySelectorAll("h2");
  oldTitles.forEach(t => t.remove());
  const allProducts = await listCollection("products");

  // filter by category if one is selected
  let filtered = allProducts;
  if (categoryName) {
    filtered = allProducts.filter(p => (p.category || "").toLowerCase() === categoryName.toLowerCase());
  }

  // now display the products under that category
  displayProducts(filtered, categoryName);
}

function displayProducts(products, categoryName = null) {
  const container = document.getElementById("collections");

  // product grid
  const grid = document.createElement("div");
  grid.id = "product-grid";
  grid.style.display = "flex";
  grid.style.flexWrap = "wrap";
  grid.style.gap = "10px";

  // optional heading
  if (categoryName) {
    const title = document.createElement("h2");
    title.textContent = `🧺 ${categoryName} Products`;
    title.style.width = "100%";
    title.style.marginTop = "15px";
    container.appendChild(title);
  }

  if (!products.length) {
    const msg = document.createElement("p");
    msg.textContent = "No products found for this category.";
    container.appendChild(msg);
    return;
  }

  products.forEach(p => {
    const div = document.createElement("div");
    div.className = "product-card";
    div.style.border = "1px solid #ccc";
    div.style.padding = "10px";
    div.style.borderRadius = "10px";
    div.style.width = "220px";
    div.style.textAlign = "center";
    div.style.margin = "10px";
    div.style.boxShadow = "0 2px 6px rgba(0,0,0,0.1)";

    let html = `
      <h4>${p.name}</h4>
      <p>Brand: ${p.brand || "-"}</p>
      <p>Colour: ${p.colour || "-"}</p>
      <p>Qty: ${p.quantity ?? "-"}</p>
      <p>Price: ₹${p.price ?? "-"}</p>
    `;
    if (p.image) {
      html = `<img src="${p.image}" style="width:100%; height:150px; object-fit:cover; border-radius:5px;">` + html;
    }

    const role = sessionStorage.getItem("user_role") || "user";
    if (role === "admin") {
      html += `<button onclick="editProductRest('${p.id}')">✏️ Edit</button>
               <button onclick="deleteProductRest('${p.id}')">🗑️ Delete</button>`;
    } else {
      html += `<button onclick="addToCartRest('${p.id}')">🛒 Add to Cart</button>`;
    }

    div.innerHTML = html;
    grid.appendChild(div);
  });

  container.appendChild(grid);
}


/* ===== load dashboard ===== */
async function loadDashboard() {
  const userName = sessionStorage.getItem("user_name") || "User";
  const userEmail = sessionStorage.getItem("user_email") || "";
  document.getElementById("user-info").innerHTML = `<h2>Welcome, ${userName}</h2>`;

  // user role might be present in sessionStorage from login; if not, fetch users/{uid}
  let role = sessionStorage.getItem("user_role");
  const uid = sessionStorage.getItem("firebase_uid") || sessionStorage.getItem("user_email");
  if (!role && uid) {
    // fetch user doc
    const userDoc = await getDocumentByPath(`users/${uid}`);
    if (userDoc && userDoc.role) role = userDoc.role;
    else role = "user";
    sessionStorage.setItem("user_role", role);
  }
  const adminPanel = document.getElementById("admin-panel");
  if (role === "admin") {
    adminPanel.innerHTML = `<button id="add-product-btn">➕ Add Product</button>`;
    document.getElementById("add-product-btn").addEventListener("click", addProductRest);
  } else {
    adminPanel.innerHTML = "";
  }

  // categories + products
  await loadCategories();

  // search
  const searchInput = document.getElementById("search");
  searchInput.addEventListener("input", async () => {
    const queryText = searchInput.value.toLowerCase();
    const products = await listCollection("products");
    const filtered = products.filter(p => {
      return Object.values(p).some(v => typeof v === "string" && v.toLowerCase().includes(queryText));
    });
    displayProducts(filtered);
  });
}

/* ===== admin add/edit/delete (REST) ===== */
window.addProductRest = async function () {
  const formContainer = document.getElementById("product-form-container");
  const form = document.getElementById("product-form");
  formContainer.style.display = "block";
  form.reset();

  const categorySelect = document.getElementById("product-category");
  categorySelect.innerHTML = '<option value="">Select Category</option>';
  const cats = await listCollection("categories");
  cats.forEach(c => {
    const option = document.createElement("option");
    option.value = c.name;
    option.textContent = c.name;
    categorySelect.appendChild(option);
  });

  const newForm = form.cloneNode(true);
  form.parentNode.replaceChild(newForm, form);

  newForm.addEventListener("submit", async e => {
    e.preventDefault();
    const name = document.getElementById("product-name").value;
    const price = parseFloat(document.getElementById("product-price").value);
    const brand = document.getElementById("product-brand").value;
    const colour = document.getElementById("product-colour").value;
    const quantity = parseInt(document.getElementById("product-quantity").value || "0", 10);
    const category = document.getElementById("product-category").value;
    const image = document.getElementById("product-image").value;

    if (!name || !price || !category) return alert("❌ Name, Price, Category required");

    // generate id
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;
    await createDocWithId("products", id, { name, price, brand, colour, quantity, category, image });
    alert("✅ Product added!");
    formContainer.style.display = "none";
    await loadDashboard();
  });

  document.getElementById("cancel-product-btn").addEventListener("click", () => {
    formContainer.style.display = "none";
  });
};

window.editProductRest = async function(productId) {
  const role = sessionStorage.getItem("user_role") || "user";
  if (role !== "admin") return alert("Only admins can edit products");

  const doc = await getDocumentByPath(`products/${productId}`);
  if (!doc) return alert("Product not found");

  const newName = prompt("Enter new product name:", doc.name);
  const newPriceStr = prompt("Enter new price:", doc.price);
  if (!newName || !newPriceStr) return alert("Cancelled");
  const newPrice = parseFloat(newPriceStr);

  await patchDocByPath(`products/${productId}`, { name: newName, price: newPrice });
  alert("✅ Product updated!");
  loadDashboard();
};

window.deleteProductRest = async function(productId) {
  const role = sessionStorage.getItem("user_role") || "user";
  if (role !== "admin") return alert("Only admins can delete products");
  if (!confirm("Are you sure you want to delete this product?")) return;
  await deleteDocByPath(`products/${productId}`);
  alert("🗑️ Product deleted!");
  loadDashboard();
};

/* ===== addToCart using commit + precondition on product document updateTime ===== */
window.addToCartRest = async function(productId) {
  try {
    const role = sessionStorage.getItem("user_role") || "user";
    if (role === "admin") return alert("Admins cannot add to cart");

    const uid = sessionStorage.getItem("firebase_uid") || sessionStorage.getItem("user_email");
    if (!uid) return alert("Please sign in first.");

    const qtyStr = prompt("Enter quantity:", "1");
    if (qtyStr === null) return;
    const qty = parseInt(qtyStr, 10);
    if (isNaN(qty) || qty <= 0) return alert("Invalid quantity");

    // 1️⃣ Fetch product doc
    const productDoc = await getDocumentByPath(`products/${productId}`);
    if (!productDoc) return alert("Product no longer exists");

    const currentStock = parseInt(productDoc.quantity || 0, 10);
    if (currentStock < qty) return alert(`Only ${currentStock} left in stock`);

    // 2️⃣ Fetch cart doc
    const cartDoc = await getDocumentByPath(`carts/${uid}`);
    let cartItems = cartDoc?.items || [];

    // Check if product already in cart
    const existingIndex = cartItems.findIndex(i => i.productId === productId);
    if (existingIndex >= 0) {
      cartItems[existingIndex].quantity += qty;
      cartItems[existingIndex].updatedAt = new Date().toISOString();
    } else {
      cartItems.push({
        productId,
        name: productDoc.name,
        price: productDoc.price,
        imageUrl: productDoc.image || "",
        quantity: qty,
        addedAt: new Date().toISOString()
      });
    }

    // 3️⃣ Update product stock
    const newProductQty = currentStock - qty;

    const writes = [];

    // Update product quantity
    writes.push({
      update: {
        name: productDoc.__name,
        fields: toFirestoreFields({ ...productDoc, quantity: newProductQty })
      },
      currentDocument: productDoc.__updateTime
        ? { updateTime: productDoc.__updateTime }
        : { exists: true }
    });

    // Update or create cart doc
    if (cartDoc) {
      writes.push({
        update: {
          name: cartDoc.__name,
          fields: toFirestoreFields({ ...cartDoc, items: cartItems })
        },
        currentDocument: cartDoc.__updateTime
          ? { updateTime: cartDoc.__updateTime }
          : { exists: true }
      });
    } else {
      writes.push({
        update: {
          name: `${FIRESTORE_BASE}/carts/${uid}`,
          fields: toFirestoreFields({ userId: uid, items: cartItems, createdAt: new Date().toISOString() })
        }
      });
    }

    // 4️⃣ Commit writes
    const commitRes = await fetch(FIRESTORE_COMMIT, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeader() },
      body: JSON.stringify({ writes })
    });

    if (!commitRes.ok) {
      const errText = await commitRes.text();
      console.error("Commit failed:", errText);
      return alert("❌ Cannot add to cart — operation conflicted or failed. Try again.");
    }

    alert("✅ Added to cart!");
  } catch (err) {
    console.error("addToCartRest error:", err);
    alert("❌ Cannot add to cart: " + (err.message || err));
  }
};



/* ===== init ===== */
loadDashboard();
dashboard_rest.js (module)
