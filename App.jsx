import React, { useState, useEffect } from 'react';
import { ShoppingBag, X, Search, MessageCircle, Shirt, Trash2, Plus, Minus, Lock, LogOut, Image as ImageIcon, FileSpreadsheet, Edit, CheckCircle, AlertTriangle } from 'lucide-react';

// --- IMPORTACIONES DE FIREBASE ---
import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, onAuthStateChanged, signInWithCustomToken } from "firebase/auth";
import { getFirestore, collection, addDoc, deleteDoc, updateDoc, doc, onSnapshot, query, writeBatch } from "firebase/firestore";

// ==============================================================================
// ⚙️ ÁREA DE CONFIGURACIÓN
// ==============================================================================
const firebaseConfig = {
  apiKey: "AIzaSyBSd_qRB7eUHaAJXd0CgjL-KfMMlPo-5Uw",
  authDomain: "tienda-happy.firebaseapp.com",
  projectId: "tienda-happy",
  storageBucket: "tienda-happy.firebasestorage.app",
  messagingSenderId: "675769109956",
  appId: "1:675769109956:web:2a270f3dbe83b840b46891"
};

// Inicialización segura de Firebase
let app, auth, db;
try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
} catch (error) {
    console.error("Error iniciando Firebase.", error);
}

const appId = typeof __app_id !== 'undefined' ? __app_id : 'happy-chic-store';

const TIENDA_INFO = {
  nombre: "Happy Chic",
  whatsapp: "584120000000", // ⚠️ CAMBIAR POR TU NÚMERO
  moneda: "$",
  pinAdmin: "1234",
  instagram: "@happychic" 
};

const CATEGORIAS_BASE = ["Todas", "TOPS", "CONJUNTOS", "MANGAS", "BRAGAS", "VARIOS"];

export default function App() {
  // --- VARIABLES DE ESTADO ---
  const [productoForm, setProductoForm] = useState({ nombre: "", precio: "", categoria: "TOPS", tallas: ["Única"], colores: [], stock: true, imagen: "", descripcion: "" });
  const [carrito, setCarrito] = useState([]);
  const [seleccion, setSeleccion] = useState({ talla: "", color: "" });
  const [productos, setProductos] = useState([]);
  const [categoriaActual, setCategoriaActual] = useState("Todas");
  const [categoriasDinamicas, setCategoriasDinamicas] = useState(CATEGORIAS_BASE);
  const [busqueda, setBusqueda] = useState("");
  const [carritoAbierto, setCarritoAbierto] = useState(false);
  const [cliente, setCliente] = useState({ nombre: "", notas: "" });
  const [notificacion, setNotificacion] = useState(null);
  
  // Auth & Admin
  const [user, setUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false); 
  const [mostrarLogin, setMostrarLogin] = useState(false);
  const [passInput, setPassInput] = useState("");
  
  // Importación / Edición
  const [mostrarForm, setMostrarForm] = useState(false);
  const [mostrarImportar, setMostrarImportar] = useState(false);
  const [textoImportacion, setTextoImportacion] = useState("");
  const [previewImportacion, setPreviewImportacion] = useState([]);
  const [modoEdicion, setModoEdicion] = useState(false);
  const [idEdicion, setIdEdicion] = useState(null);

  // --- EFECTOS ---
  useEffect(() => {
    if(!auth) return;
    const initAuth = async () => {
      if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
        try { await signInWithCustomToken(auth, __initial_auth_token); } catch(e) {}
      } else { await signInAnonymously(auth); }
    };
    initAuth();
    return onAuthStateChanged(auth, setUser);
  }, []);

  useEffect(() => {
    if (!user || !db) return;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'productos'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setProductos(data);
      const cats = new Set(CATEGORIAS_BASE);
      data.forEach(p => { if(p.categoria) cats.add(p.categoria.toUpperCase()); });
      setCategoriasDinamicas(["Todas", ...Array.from(cats)]);
    });
    return () => unsubscribe();
  }, [user]);

  // --- ANALIZADOR INTELIGENTE DE EXCEL (MATRIZ) ---
  const analizarExcel = () => {
    if (!textoImportacion.trim()) return;
    const lineas = textoImportacion.split("\n");
    const mapa = {};
    
    // Variables para recordar el valor anterior (para celdas combinadas/vacías)
    let ultCategoria = "";
    let ultNombre = "";

    // Mapeo de columnas de tu Excel (Basado en tu archivo 14.09.2025)
    // Col 4 es Talla Única, Col 5 es S, etc.
    const indicesTallas = [
        { idx: 4, nombre: "Única" },
        { idx: 5, nombre: "S" },
        { idx: 6, nombre: "M" },
        { idx: 7, nombre: "L" },
        { idx: 8, nombre: "XL" },
        { idx: 9, nombre: "2XL" },
        { idx: 10, nombre: "3XL" },
        { idx: 11, nombre: "4XL" }
    ];

    lineas.forEach((linea) => {
      const cols = linea.split("\t");
      if (cols.length < 3) return; // Ignorar líneas muy cortas

      // 1. Lógica de "Memoria" para celdas combinadas
      const rawCat = cols[0]?.trim();
      const rawNombre = cols[1]?.trim();
      
      // Si hay dato, actualizamos la memoria. Si no, usamos la anterior.
      if (rawCat) ultCategoria = rawCat;
      if (rawNombre) ultNombre = rawNombre;

      // Si es una cabecera (dice "PRENDAS" o "Modelo"), la saltamos
      if (!ultCategoria || ultCategoria.toUpperCase().includes("PRENDAS") || (ultNombre && ultNombre.toUpperCase().includes("MODELO"))) return;

      const color = cols[2]?.trim();
      // Si no hay color, probablemente es una línea vacía o de totales
      if (!color) return;

      // 2. Precio (Columna D / índice 3)
      let precio = 0;
      const rawPrecio = cols[3]?.replace(/[^\d.,]/g, "").replace(",", ".");
      if (rawPrecio && !isNaN(parseFloat(rawPrecio))) {
          precio = parseFloat(rawPrecio);
      }

      // 3. Escaneo de Tallas (Columnas E en adelante)
      const tallasDeEstaFila = [];
      indicesTallas.forEach(t => {
          const cantidad = cols[t.idx]?.trim();
          // Si hay un número mayor a 0, significa que existe esa talla
          if (cantidad && !isNaN(parseInt(cantidad)) && parseInt(cantidad) > 0) {
              tallasDeEstaFila.push(t.nombre);
          }
      });

      // 4. Agrupación (Merge)
      // Agrupamos por Nombre y Precio. Si ya existe, le sumamos los colores y tallas nuevos.
      const key = `${ultNombre}-${precio}`;
      
      if (!mapa[key]) {
        mapa[key] = {
          nombre: ultNombre,
          categoria: ultCategoria,
          precio: precio,
          tallas: [...tallasDeEstaFila],
          colores: [color],
          stock: tallasDeEstaFila.length > 0, // Si detectamos tallas, hay stock
          imagen: "",
          descripcion: "Disponible"
        };
      } else {
        // Si ya existe el producto, agregamos el nuevo color si no está
        if (!mapa[key].colores.includes(color)) {
            mapa[key].colores.push(color);
        }
        // Y agregamos las nuevas tallas encontradas si no están
        tallasDeEstaFila.forEach(t => {
            if (!mapa[key].tallas.includes(t)) {
                mapa[key].tallas.push(t);
            }
        });
        // Si encontramos stock en esta fila, activamos el producto
        if (tallasDeEstaFila.length > 0) mapa[key].stock = true;
      }
    });

    setPreviewImportacion(Object.values(mapa));
  };

  const guardarImportacionMasiva = async () => {
    if (previewImportacion.length === 0 || !db) return;
    const batch = writeBatch(db);
    previewImportacion.forEach(item => {
        const ref = doc(collection(db, 'artifacts', appId, 'public', 'data', 'productos'));
        batch.set(ref, { ...item, fecha: new Date().toISOString() });        
    });
    try { await batch.commit(); setMostrarImportar(false); setPreviewImportacion([]); setTextoImportacion(""); mostrarNotificacion("¡Importado!"); } catch (e) { alert("Error"); }
  };

  const guardarProducto = async (e) => {
    e.preventDefault();
    if (!user || !db) return;
    const precioFloat = parseFloat(productoForm.precio);
    try {
      if (modoEdicion && idEdicion) {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'productos', idEdicion), { ...productoForm, precio: precioFloat });
        mostrarNotificacion("Actualizado");
      } else {
        await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'productos'), { ...productoForm, precio: precioFloat, fecha: new Date().toISOString() });
        mostrarNotificacion("Creado");
      }
      cerrarFormulario();
    } catch (error) { alert("Error al guardar"); }
  };

  const eliminarProducto = async (id) => {
    if (window.confirm("¿Borrar?") && db) {
        await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'productos', id));
        mostrarNotificacion("Eliminado");
    }
  };

  const abrirEditar = (p) => {
    setModoEdicion(true); setIdEdicion(p.id);
    setProductoForm({ nombre: p.nombre, precio: p.precio, categoria: p.categoria, imagen: p.imagen || "", descripcion: p.descripcion || "", tallas: p.tallas || ["Única"], colores: p.colores || [], stock: p.stock !== false });
    setMostrarForm(true);
  };

  const cerrarFormulario = () => {
    setMostrarForm(false); setModoEdicion(false); setIdEdicion(null);
    setProductoForm({ nombre: "", precio: "", categoria: "TOPS", imagen: "", descripcion: "", tallas: ["Única"], colores: [], stock: true });
  };

  const filtrarProductos = () => {
    return productos.filter(p => {
      const catMatch = categoriaActual === "Todas" || p.categoria === categoriaActual;
      const searchMatch = (p.nombre + (p.categoria || "") + (p.descripcion || "")).toLowerCase().includes(busqueda.toLowerCase());
      return catMatch && searchMatch;
    });
  };

  const agregarAlCarrito = (producto) => {
    const requiereTalla = producto.tallas?.length > 0 && producto.tallas[0] !== "Única";
    const requiereColor = producto.colores?.length > 0;
    
    // Si la selección global está vacía, intentamos usar defaults
    const tallaFinal = seleccion.talla || (producto.tallas?.[0]) || "Única";
    const colorFinal = seleccion.color || (producto.colores?.[0]) || "Estándar";

    if (requiereTalla && !seleccion.talla && producto.tallas.length > 1) { 
        alert("Por favor selecciona una talla"); return; 
    }
    if (requiereColor && !seleccion.color && producto.colores.length > 1) { 
        alert("Por favor selecciona un color"); return; 
    }

    setCarrito(prev => {
      const existe = prev.find(i => i.id === producto.id && i.color === colorFinal && i.talla === tallaFinal);
      if (existe) return prev.map(i => i === existe ? { ...i, cantidad: i.cantidad + 1 } : i);
      return [...prev, { ...producto, talla: tallaFinal, color: colorFinal, cantidad: 1 }];
    });
    setSeleccion({ talla: "", color: "" });
    mostrarNotificacion("Agregado al carrito");
  };

  const modificarCantidad = (id, delta) => {
    setCarrito(prev => prev.map(item => item.id === id ? { ...item, cantidad: Math.max(0, item.cantidad + delta) } : item).filter(i => i.cantidad > 0));
  };

  const total = carrito.reduce((sum, item) => sum + (item.precio * item.cantidad), 0);
  const mostrarNotificacion = (msg) => { setNotificacion(msg); setTimeout(() => setNotificacion(null), 3000); };
  
  const finalizarCompraWhatsApp = () => {
    if (carrito.length === 0) return;
    let mensaje = `Hola! 👋 Pedido de *${cliente.nombre}*:\n\n`;
    carrito.forEach(item => { mensaje += `▪️ ${item.cantidad} x ${item.nombre} (${item.talla}/${item.color}) $${item.precio * item.cantidad}\n`; });    
    mensaje += `\n💰 Total: ${TIENDA_INFO.moneda}${total.toFixed(2)}`;
    window.open(`https://api.whatsapp.com/send?phone=${TIENDA_INFO.whatsapp}&text=${encodeURIComponent(mensaje)}`, "_blank");
  }

  // --- INTERFAZ VISUAL ---
  return (
    <div className="min-h-screen bg-stone-50 font-sans text-stone-800 pb-24">
      {notificacion && (<div className="fixed top-20 left-1/2 transform -translate-x-1/2 z-[70] bg-stone-800 text-white px-6 py-3 rounded-full shadow-xl flex items-center gap-2 animate-bounce"><CheckCircle size={18} className="text-green-400" /> {notificacion}</div>)}
      
      {/* NAVBAR */}
      <nav className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200 shadow-sm"><div className="max-w-6xl mx-auto px-4 py-3 flex justify-between items-center"><div className="flex items-center gap-2"><div className="w-10 h-10 bg-rose-500 rounded-full flex items-center justify-center text-white shadow-lg shadow-rose-200"><Shirt size={20} /></div><div className="flex flex-col"><h1 className="text-xl font-black leading-none text-stone-900 tracking-tight">Happy Chic</h1><span className="text-[10px] text-stone-500 font-medium tracking-widest">TIENDA ONLINE</span></div></div><div className="flex items-center gap-3">{isAdmin && (<div className="hidden sm:flex gap-2"><button onClick={() => setMostrarImportar(true)} className="bg-green-600 text-white p-2 rounded-full flex items-center gap-2 px-3 text-xs font-bold shadow hover:bg-green-700"><FileSpreadsheet size={14} /> Importar</button><button onClick={() => { setModoEdicion(false); setMostrarForm(true); }} className="bg-stone-900 text-white p-2 rounded-full flex items-center gap-2 px-3 text-xs font-bold shadow hover:bg-stone-700"><Plus size={14} /> Nuevo</button></div>)}<button onClick={() => setCarritoAbierto(true)} className="relative p-2.5 bg-stone-100 hover:bg-stone-200 rounded-full transition-colors"><ShoppingBag size={22} className="text-stone-700" />{carrito.length > 0 && <span className="absolute -top-1 -right-1 bg-rose-500 text-white text-[10px] font-bold w-5 h-5 flex items-center justify-center rounded-full border-2 border-white shadow-sm">{carrito.reduce((acc, i) => acc + i.cantidad, 0)}</span>}</button></div></div></nav>
      
      {/* MAIN CONTENT */}
      <main className="max-w-6xl mx-auto px-4 py-6">
        <div className="sticky top-[68px] z-30 bg-stone-50/95 backdrop-blur py-2 mb-6 -mx-4 px-4 border-b border-stone-100 md:static md:bg-transparent md:border-0"><div className="relative mb-4"><Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-stone-400" size={18} /><input type="text" placeholder="¿Qué buscas hoy?" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} className="w-full pl-12 pr-4 py-3 rounded-2xl border-0 shadow-sm ring-1 ring-stone-200 focus:ring-2 focus:ring-rose-500 bg-white text-base" /></div><div className="flex overflow-x-auto pb-2 gap-2 no-scrollbar">{categoriasDinamicas.map(cat => (<button key={cat} onClick={() => setCategoriaActual(cat)} className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all shadow-sm ${categoriaActual === cat ? 'bg-stone-900 text-white shadow-stone-300' : 'bg-white text-stone-600 border border-stone-100'}`}>{cat}</button>))}</div></div>
        
        {/* GRID PRODUCTOS */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
          {filtrarProductos().length === 0 && (<div className="col-span-full text-center py-20 text-stone-400"><Shirt size={64} className="mx-auto mb-4 opacity-20" /><p>No encontramos prendas con esa búsqueda.</p>{isAdmin && <button onClick={() => setMostrarImportar(true)} className="mt-4 text-rose-500 font-bold underline">Importar Inventario</button>}</div>)}
          {filtrarProductos().map(producto => (
            <div key={producto.id} className="bg-white rounded-2xl shadow-sm border border-stone-100 overflow-hidden flex flex-col relative group">
              {isAdmin && (<div className="absolute top-2 right-2 z-20 flex gap-2"><button onClick={() => abrirEditar(producto)} className="bg-white/90 text-blue-600 p-2 rounded-full shadow-md hover:bg-blue-50"><Edit size={16} /></button><button onClick={() => eliminarProducto(producto.id)} className="bg-white/90 text-red-500 p-2 rounded-full shadow-md hover:bg-red-50"><Trash2 size={16} /></button></div>)}
              <div className="relative aspect-[4/5] bg-stone-100 overflow-hidden">
                  {!producto.stock && (<div className="absolute inset-0 bg-black/60 flex items-center justify-center z-20"><span className="bg-white text-black px-4 py-2 rounded-full font-black text-sm">AGOTADO</span></div>)}
                  {producto.imagen ? (<img src={producto.imagen} alt={producto.nombre} className="w-full h-full object-cover" onError={(e) => {e.target.src = "https://via.placeholder.com/400x500?text=Happy+Chic"}} />) : (<div className="w-full h-full flex flex-col items-center justify-center text-stone-300 bg-stone-50"><ImageIcon size={32} />{isAdmin && <span className="text-[10px] text-blue-500 mt-2 font-bold px-2 py-1 bg-blue-50 rounded">Agregar Foto +</span>}</div>)}
                  <span className="absolute bottom-2 left-2 bg-black/60 backdrop-blur text-white text-[10px] font-bold px-2 py-1 rounded-md uppercase">{producto.categoria}</span>
              </div>
              <div className="p-3 flex flex-col flex-grow">
                  <h3 className="text-sm font-bold text-stone-800 leading-tight mb-1 line-clamp-2">{producto.nombre}</h3>
                  <p className="text-xs text-stone-500 mb-3 line-clamp-1">{producto.descripcion}</p>
                  {producto.tallas && (<div className="flex gap-2 mb-2 flex-wrap">{producto.tallas.map(talla => (<button key={talla} onClick={() => setSeleccion(prev => ({ ...prev, talla }))} className={`px-3 py-1 text-xs rounded-full border font-bold transition-colors ${seleccion.talla === talla ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-600 hover:bg-stone-50"}`}>{talla}</button>))}</div>)}
                  {producto.colores && (<div className="flex flex-wrap gap-2 mb-2">{producto.colores.map(color => (<button key={color} onClick={() => setSeleccion(prev => ({ ...prev, color }))} className={`px-2 py-1 text-xs rounded-full border transition-colors ${seleccion.color === color ? "bg-rose-500 text-white border-rose-500" : "bg-white text-stone-600 hover:bg-stone-50"}`}>{color}</button>))}</div>)}
                  <div className="mt-auto flex items-center justify-between"><span className="text-lg font-black text-stone-900">{TIENDA_INFO.moneda}{producto.precio}</span><button onClick={() => agregarAlCarrito(producto)} disabled={producto.stock === false} className={`w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition ${producto.stock !== false ? "bg-rose-500 text-white hover:scale-105 active:scale-95" : "bg-stone-300 text-stone-500 cursor-not-allowed"}`}><Plus size={18} strokeWidth={3} /></button></div>
              </div>
            </div>
          ))}
        </div>
      </main>

      {!isAdmin && <a href={`https://wa.me/${TIENDA_INFO.whatsapp}`} target="_blank" rel="noreferrer" className="fixed bottom-6 right-6 bg-[#25D366] text-white p-4 rounded-full shadow-xl z-30 hover:bg-[#20bd5a] transition-transform hover:scale-110 flex items-center gap-2"><MessageCircle size={24} fill="white" /><span className="font-bold hidden sm:inline">Contáctanos</span></a>}
      {isAdmin && <div className="fixed bottom-6 right-6 flex flex-col gap-3 z-30 sm:hidden"><button onClick={() => setMostrarImportar(true)} className="bg-green-600 text-white p-4 rounded-full shadow-lg"><FileSpreadsheet size={24}/></button><button onClick={() => { setModoEdicion(false); setMostrarForm(true); }} className="bg-stone-900 text-white p-4 rounded-full shadow-lg"><Plus size={24}/></button></div>}

      <footer className="border-t border-stone-200 py-8 text-center bg-white mt-8"><p className="text-sm font-bold text-stone-800 mb-1">{TIENDA_INFO.nombre}</p><button onClick={() => isAdmin ? setIsAdmin(false) : setMostrarLogin(true)} className="inline-flex items-center gap-2 text-[10px] text-stone-300 hover:text-stone-500 transition-colors uppercase tracking-widest p-2">{isAdmin ? <LogOut size={12} /> : <Lock size={12} />} {isAdmin ? "Cerrar Sesión" : "Admin"}</button></footer>

      {/* MODALES */}
      {mostrarLogin && (<div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in"><div className="bg-white rounded-2xl p-8 w-full max-w-xs shadow-2xl text-center"><div className="w-12 h-12 bg-stone-100 rounded-full flex items-center justify-center mx-auto mb-4 text-stone-500"><Lock size={20} /></div><h3 className="font-bold text-stone-800 text-lg mb-1">Acceso Privado</h3><form onSubmit={(e) => { e.preventDefault(); if(passInput === TIENDA_INFO.pinAdmin){ setIsAdmin(true); setMostrarLogin(false); setPassInput(""); mostrarNotificacion("¡Bienvenida Jefa!"); } else { alert("PIN Incorrecto"); } }}><input type="password" placeholder="PIN" className="w-full p-3 border border-stone-200 rounded-xl mb-4 text-center text-xl tracking-[0.5em] focus:ring-2 focus:ring-rose-500 outline-none" autoFocus value={passInput} onChange={(e) => setPassInput(e.target.value)} /><button className="w-full bg-stone-900 text-white py-3 rounded-xl font-bold hover:bg-stone-800 transition-colors">Entrar</button></form><button onClick={() => setMostrarLogin(false)} className="mt-4 text-xs text-stone-400 hover:text-stone-600">Cancelar</button></div></div>)}
      {mostrarImportar && (<div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"><div className="bg-white rounded-2xl p-6 w-full max-w-4xl shadow-2xl max-h-[90vh] flex flex-col"><div className="flex justify-between items-center mb-4 border-b pb-4"><h3 className="text-lg font-bold flex items-center gap-2"><FileSpreadsheet className="text-green-600"/> Carga Masiva (Matriz Excel)</h3><button onClick={() => {setMostrarImportar(false); setPreviewImportacion([]); setTextoImportacion("");}} className="p-2 hover:bg-stone-100 rounded-full"><X size={20} /></button></div>{previewImportacion.length === 0 ? (<div className="flex-1 overflow-y-auto"><div className="bg-blue-50 p-4 rounded-xl text-sm text-blue-800 mb-4 border border-blue-100 flex gap-3"><AlertTriangle className="flex-shrink-0" size={20}/><div><p className="font-bold mb-1">Instrucciones:</p><ul className="list-disc list-inside text-xs space-y-1 opacity-80"><li>Selecciona en tu Excel desde la fila debajo de los encabezados (Categoría, Nombre, Color, Precio, Tallas...).</li><li>Copia el bloque completo y pégalo aquí.</li></ul></div></div><textarea className="w-full p-4 border rounded-xl h-64 font-mono text-xs focus:ring-2 focus:ring-green-500 outline-none resize-none bg-stone-50" placeholder="Pega aquí..." value={textoImportacion} onChange={(e) => setTextoImportacion(e.target.value)} /><button onClick={analizarExcel} className="w-full mt-4 bg-stone-900 text-white py-3 rounded-xl font-bold hover:bg-stone-700">Analizar Datos</button></div>) : (<div className="flex-1 overflow-hidden flex flex-col"><div className="flex justify-between items-center mb-2"><span className="text-sm font-bold text-green-600 flex items-center gap-1"><CheckCircle size={16}/> {previewImportacion.length} listos para subir</span><button onClick={() => {setPreviewImportacion([]); setTextoImportacion("");}} className="text-xs text-red-500 hover:underline">Reiniciar</button></div><div className="flex-1 overflow-y-auto border rounded-xl bg-stone-50 p-2"><table className="w-full text-xs text-left border-collapse"><thead className="text-stone-500 border-b"><tr><th className="p-2">Categoría</th><th className="p-2">Nombre</th><th className="p-2">Talla/Color</th><th className="p-2">Precio</th></tr></thead><tbody className="bg-white">{previewImportacion.map((p, i) => (<tr key={i} className="border-b border-stone-100 hover:bg-stone-50"><td className="p-2 font-bold text-rose-500">{p.categoria}</td><td className="p-2 font-medium">{p.nombre}</td><td className="p-2 text-stone-500">{p.tallas.join(',')}/{p.colores.join(',')}</td><td className="p-2 font-bold">{p.precio}</td></tr>))}</tbody></table></div><button onClick={guardarImportacionMasiva} className="w-full mt-4 bg-green-600 text-white py-3 rounded-xl font-bold hover:bg-green-700 shadow-lg shadow-green-200">CONFIRMAR CARGA</button></div>)}</div></div>)}
      {mostrarForm && (<div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"><div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto"><div className="flex justify-between items-center mb-6"><h3 className="font-bold text-lg">{modoEdicion ? "Editar Prenda" : "Nueva Prenda"}</h3><button onClick={cerrarFormulario} className="p-2 hover:bg-stone-100 rounded-full"><X size={20} /></button></div><form onSubmit={guardarProducto} className="space-y-4"><input type="text" className="w-full p-3 border rounded-xl bg-stone-50 focus:bg-white focus:ring-2 focus:ring-rose-500 outline-none" placeholder="Nombre" value={productoForm.nombre} onChange={e => setProductoForm({...productoForm, nombre: e.target.value})} required/><div className="flex gap-3"><input type="number" step="0.01" className="w-full p-3 border rounded-xl bg-stone-50 focus:bg-white focus:ring-2 focus:ring-rose-500 outline-none" placeholder="Precio" value={productoForm.precio} onChange={e => setProductoForm({...productoForm, precio: e.target.value})} required/><select className="w-full p-3 border rounded-xl bg-stone-50 focus:bg-white focus:ring-2 focus:ring-rose-500 outline-none" value={productoForm.categoria} onChange={e => setProductoForm({...productoForm, categoria: e.target.value})}>{categoriasDinamicas.map(c => <option key={c} value={c}>{c}</option>)}</select></div><input type="text" className="w-full p-3 border rounded-xl bg-stone-50 focus:bg-white focus:ring-2 focus:ring-rose-500 outline-none" placeholder="URL Foto" value={productoForm.imagen} onChange={e => setProductoForm({...productoForm, imagen: e.target.value})} /><input type="text" className="w-full p-3 border rounded-xl bg-stone-50 focus:bg-white focus:ring-2 focus:ring-rose-500 outline-none" placeholder="Tallas (separar por coma)" value={productoForm.tallas.join(", ")} onChange={e => setProductoForm({...productoForm, tallas: e.target.value.split(",").map(t=>t.trim())})} /><input type="text" className="w-full p-3 border rounded-xl bg-stone-50 focus:bg-white focus:ring-2 focus:ring-rose-500 outline-none" placeholder="Colores (separar por coma)" value={productoForm.colores.join(", ")} onChange={e => setProductoForm({...productoForm, colores: e.target.value.split(",").map(c=>c.trim())})} /><textarea className="w-full p-3 border rounded-xl bg-stone-50 focus:bg-white focus:ring-2 focus:ring-rose-500 outline-none h-24 resize-none" placeholder="Descripción" value={productoForm.descripcion} onChange={e => setProductoForm({...productoForm, descripcion: e.target.value})} /><button className="w-full bg-rose-500 text-white py-3 rounded-xl font-bold hover:bg-rose-600 transition-colors shadow-lg shadow-rose-200">Guardar</button></form></div></div>)}
      {carritoAbierto && (<div className="fixed inset-0 z-[60] flex justify-end"><div className="absolute inset-0 bg-black/30 backdrop-blur-sm transition-opacity" onClick={() => setCarritoAbierto(false)}></div><div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col transform transition-transform animate-slide-in-right"><div className="p-5 border-b flex justify-between items-center bg-white"><h2 className="font-bold text-lg flex items-center gap-2">Tu Bolsa <span className="bg-rose-100 text-rose-600 text-xs px-2 py-1 rounded-full">{carrito.length} items</span></h2><button onClick={() => setCarritoAbierto(false)} className="p-2 hover:bg-stone-100 rounded-full"><X size={24}/></button></div><div className="flex-1 overflow-y-auto p-5 space-y-4">{carrito.length === 0 ? <div className="h-full flex flex-col items-center justify-center text-stone-300 space-y-4"><ShoppingBag size={64} className="opacity-20"/><p className="text-sm">Vacío</p></div> : carrito.map(item => (<div key={item.id + item.talla + item.color} className="flex gap-4 items-start border-b border-stone-50 pb-4 last:border-0"><div className="w-16 h-20 bg-stone-100 rounded-lg overflow-hidden flex-shrink-0"><img src={item.imagen || "https://via.placeholder.com/150"} className="w-full h-full object-cover" onError={(e)=>{e.target.src="https://via.placeholder.com/150"}}/></div><div className="flex-1 min-w-0"><div className="flex justify-between items-start"><h4 className="font-bold text-sm text-stone-800 truncate pr-2">{item.nombre}</h4><button onClick={() => setCarrito(c => c.filter(i => i !== item))} className="text-stone-300 hover:text-red-500"><Trash2 size={16}/></button></div><p className="text-[10px] text-stone-500 mb-2 truncate">Talla: {item.talla} | Color: {item.color}</p><div className="flex justify-between items-center"><p className="font-bold text-sm">{TIENDA_INFO.moneda}{item.precio}</p><div className="flex items-center gap-3 bg-stone-50 rounded-lg p-1"><button onClick={() => modificarCantidad(item.id, -1)} className="w-6 h-6 flex items-center justify-center bg-white rounded shadow-sm hover:text-rose-500"><Minus size={12}/></button><span className="text-xs font-bold w-4 text-center">{item.cantidad}</span><button onClick={() => modificarCantidad(item.id, 1)} className="w-6 h-6 flex items-center justify-center bg-white rounded shadow-sm hover:text-rose-500"><Plus size={12}/></button></div></div></div></div>))}</div>{carrito.length > 0 && (<div className="p-6 bg-stone-50 border-t border-stone-100"><div className="flex justify-between items-end mb-4"><span className="text-stone-500 text-sm">Total Estimado</span><span className="text-2xl font-black text-stone-900">{TIENDA_INFO.moneda}{total.toFixed(2)}</span></div><div className="space-y-3"><input type="text" placeholder="Tu Nombre Completo" className="w-full p-3 border border-stone-200 rounded-xl focus:ring-2 focus:ring-[#25D366] outline-none text-sm" value={cliente.nombre} onChange={e => setCliente({...cliente, nombre: e.target.value})}/><button onClick={finalizarCompraWhatsApp} className="w-full bg-[#25D366] hover:bg-[#20bd5a] text-white py-4 rounded-xl font-bold flex justify-center items-center gap-2 shadow-lg shadow-green-200 transition-transform active:scale-95"><MessageCircle size={20} /> Enviar Pedido a WhatsApp</button></div></div>)}</div></div>)}
    </div>
  );
}