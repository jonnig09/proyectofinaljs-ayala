// === Utilidades ===
const $ = (s) => document.querySelector(s);
const STORAGE_KEY = 'pf_alumnos_v1';

// Datos de ejemplo (fallback si fetch falla)
const SAMPLE_ALUMNOS = [
  {"id":101,"nombre":"María Gómez","edad":17,"curso":"1ºA","estado":"Regular","email":"maria.gomez@example.com"},
  {"id":102,"nombre":"Juan Pérez","edad":18,"curso":"2ºB","estado":"Regular","email":"juan.perez@example.com"},
  {"id":103,"nombre":"Lucía Fernández","edad":16,"curso":"1ºA","estado":"Libre","email":"lucia.f@example.com"}
];

// === Modelos ===
class Alumno {
  constructor({ id, nombre, edad, curso, estado, email }) {
    this.id = Number(id);
    this.nombre = nombre;
    this.edad = Number(edad);
    this.curso = curso;
    this.estado = estado || 'Regular';
    this.email = email || '';
  }
}

class Registro {
  constructor() { this.alumnos = []; }

  cargarDesdeJSON(data) {
    this.alumnos = data.map(a => new Alumno(a));
  }

  cargarDesdeStorage() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    try {
      const data = JSON.parse(raw);
      this.alumnos = data.map(a => new Alumno(a));
    } catch { /* silencioso */ }
  }

  guardarEnStorage() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.alumnos));
  }

  maxId() {
    return this.alumnos.reduce((m, a) => Math.max(m, a.id || 0), 100);
  }

  generarId() {
    return this.maxId() + 1;
  }

  agregar(alumnoData) {
    const nuevo = new Alumno({ id: this.generarId(), ...alumnoData });
    this.alumnos.push(nuevo);
    this.guardarEnStorage();
    return nuevo;
  }

  editar(id, cambios) {
    const idx = this.alumnos.findIndex(a => a.id === Number(id));
    if (idx === -1) return null;
    this.alumnos[idx] = new Alumno({ ...this.alumnos[idx], ...cambios, id: Number(id) });
    this.guardarEnStorage();
    return this.alumnos[idx];
  }

  eliminar(id) {
    this.alumnos = this.alumnos.filter(a => a.id !== Number(id));
    this.guardarEnStorage();
  }

  filtrar(text = '', curso = '') {
    const t = text.trim().toLowerCase();
    return this.alumnos.filter(a => {
      const matchText = !t || a.nombre.toLowerCase().includes(t) || String(a.id).includes(t) || a.email.toLowerCase().includes(t);
      const matchCurso = !curso || a.curso === curso;
      return matchText && matchCurso;
    });
  }

  cursosUnicos() {
    return Array.from(new Set(this.alumnos.map(a => a.curso))).sort();
  }

  reemplazarCon(nuevos) {
    this.alumnos = nuevos.map(a => new Alumno(a));
    this.guardarEnStorage();
  }

  anexar(nuevos) {
    // Asigna IDs nuevos si no vienen, y evita duplicados por ID
    const existingIds = new Set(this.alumnos.map(a => a.id));
    let nextId = this.maxId() + 1;
    const toAppend = nuevos.map(obj => {
      const copy = { ...obj };
      if (!copy.id || existingIds.has(Number(copy.id))) { copy.id = nextId++; }
      return new Alumno(copy);
    });
    this.alumnos = [...this.alumnos, ...toAppend];
    this.guardarEnStorage();
  }
}

// === Estado ===
const registro = new Registro();
const estadoUI = { filtroTexto: '', filtroCurso: '' };

// === Render ===
function renderTabla(lista) {
  const tbody = $('#studentsTable tbody');
  const empty = $('#emptyState');
  tbody.innerHTML = '';
  if (!lista.length) {
    empty.textContent = 'No se encontraron alumnos.';
    empty.style.display = 'block';
    return;
  }
  empty.style.display = 'none';

  const frag = document.createDocumentFragment();
  for (const a of lista) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${a.id}</td>
      <td>${escapeHtml(a.nombre)}</td>
      <td>${a.edad}</td>
      <td>${escapeHtml(a.curso)}</td>
      <td>${escapeHtml(a.estado)}</td>
      <td>${escapeHtml(a.email)}</td>
      <td>
        <div class="actions">
          <button class="btn btn-ghost" data-action="edit" data-id="${a.id}" type="button">Editar</button>
          <button class="btn btn-ghost" data-action="delete" data-id="${a.id}" type="button">Eliminar</button>
        </div>
      </td>`;
    frag.appendChild(tr);
  }
  tbody.appendChild(frag);
}

function renderFiltros() {
  const select = $('#courseFilter');
  const current = select.value;
  select.innerHTML = '<option value="">Todos los cursos</option>';
  for (const c of registro.cursosUnicos()) {
    const opt = document.createElement('option');
    opt.value = c;
    opt.textContent = c;
    select.appendChild(opt);
  }
  // restaurar selección si corresponde
  if (Array.from(select.options).some(o => o.value === current)) select.value = current;
}

// small helper to prevent XSS in table rendering
function escapeHtml(str = '') {
  return String(str).replace(/[&<>"'`=\/]/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','/':'&#x2F;','`':'&#96;','=':'&#61;'})[s]);
}

// === Interacciones ===
function bindUI() {
  $('#searchInput').addEventListener('input', (e) => {
    estadoUI.filtroTexto = e.target.value;
    actualizarLista();
  });

  $('#courseFilter').addEventListener('change', (e) => {
    estadoUI.filtroCurso = e.target.value;
    actualizarLista();
  });

  $('#studentsTable tbody').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const id = Number(btn.dataset.id);
    if (btn.dataset.action === 'edit') abrirModalEditar(id);
    if (btn.dataset.action === 'delete') confirmarEliminar(id);
  });

  $('#newStudentBtn').addEventListener('click', abrirModalNuevo);
  $('#exportBtn').addEventListener('click', exportarJSON);
  $('#importBtn').addEventListener('click', () => $('#fileInput').click());
  $('#clearStorageBtn').addEventListener('click', confirmarVaciarStorage);

  $('#fileInput').addEventListener('change', manejarArchivoImport);
}

function actualizarLista() {
  const lista = registro.filtrar(estadoUI.filtroTexto, estadoUI.filtroCurso);
  renderTabla(lista);
}

// === Modales (SweetAlert2) ===
function abrirModalNuevo() {
  Swal.fire({
    title: 'Nuevo alumno',
    html: formHtml(),
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonText: 'Guardar',
    preConfirm: () => validarYExtraerForm()
  }).then(res => {
    if (!res.isConfirmed) return;
    const datos = res.value;
    registro.agregar(datos);
    renderFiltros();
    actualizarLista();
    Toastify({ text: 'Alumno agregado', duration: 2000 }).showToast();
  });
}

function abrirModalEditar(id) {
  const alumno = registro.alumnos.find(a => a.id === Number(id));
  if (!alumno) return;
  Swal.fire({
    title: `Editar: ${alumno.nombre}`,
    html: formHtml(alumno),
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonText: 'Guardar cambios',
    preConfirm: () => validarYExtraerForm()
  }).then(res => {
    if (!res.isConfirmed) return;
    registro.editar(id, res.value);
    renderFiltros();
    actualizarLista();
    Toastify({ text: 'Alumno actualizado', duration: 2000 }).showToast();
  });
}

function confirmarEliminar(id) {
  const alumno = registro.alumnos.find(a => a.id === Number(id));
  if (!alumno) return;
  Swal.fire({
    icon: 'warning',
    title: `Eliminar ${alumno.nombre}?`,
    text: 'Esta acción no se puede deshacer.',
    showCancelButton: true,
    confirmButtonText: 'Sí, eliminar'
  }).then(r => {
    if (r.isConfirmed) {
      registro.eliminar(id);
      renderFiltros();
      actualizarLista();
      Toastify({ text: 'Alumno eliminado', duration: 2000 }).showToast();
    }
  });
}

function confirmarVaciarStorage() {
  if (!registro.alumnos.length) {
    Toastify({ text: 'No hay datos en el almacenamiento', duration: 1500 }).showToast();
    return;
  }
  Swal.fire({
    icon: 'warning',
    title: 'Vaciar almacenamiento local?',
    text: 'Se eliminarán todos los alumnos guardados localmente (no afecta base de datos).',
    showCancelButton: true,
    confirmButtonText: 'Vaciar'
  }).then(r => {
    if (r.isConfirmed) {
      localStorage.removeItem(STORAGE_KEY);
      registro.alumnos = [];
      renderFiltros();
      actualizarLista();
      Toastify({ text: 'Almacenamiento vacío', duration: 2000 }).showToast();
    }
  });
}

// Form helpers: precarga opcional
function formHtml(alumno = {}) {
  // Defaults: si no hay alumno pasado, se precargan valores útiles
  const defaults = {
    nombre: alumno.nombre || 'Nombre Apellido',
    edad: alumno.edad || 17,
    email: alumno.email || '',
    curso: alumno.curso || (registro.cursosUnicos()[0] || '1ºA'),
    estado: alumno.estado || 'Regular'
  };

  return `
    <input id="nombre" class="swal2-input" placeholder="Nombre completo" value="${escapeHtml(defaults.nombre)}" />
    <input id="edad" class="swal2-input" type="number" min="1" placeholder="Edad" value="${escapeHtml(defaults.edad)}" />
    <input id="email" class="swal2-input" type="email" placeholder="Email" value="${escapeHtml(defaults.email)}" />
    <input id="curso" class="swal2-input" placeholder="Curso (ej: 1ºA)" value="${escapeHtml(defaults.curso)}" />
    <select id="estado" class="swal2-select">
      <option value="Regular" ${defaults.estado==='Regular' ? 'selected' : ''}>Regular</option>
      <option value="Libre" ${defaults.estado==='Libre' ? 'selected' : ''}>Libre</option>
      <option value="Condicional" ${defaults.estado==='Condicional' ? 'selected' : ''}>Condicional</option>
    </select>
  `;
}

function validarYExtraerForm() {
  const nombre = document.getElementById('nombre')?.value.trim();
  const edad = Number(document.getElementById('edad')?.value || 0);
  const email = document.getElementById('email')?.value.trim().toLowerCase();
  const curso = document.getElementById('curso')?.value.trim();
  const estadoVal = document.getElementById('estado')?.value;

  if (!nombre || !edad || !curso) {
    Swal.showValidationMessage('Completá nombre, edad y curso.');
    return false;
  }
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    Swal.showValidationMessage('Email inválido.');
    return false;
  }
  return { nombre, edad, email, curso, estado: estadoVal };
}

// === Import / Export JSON ===
function exportarJSON() {
  const data = JSON.stringify(registro.alumnos, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const now = new Date().toISOString().slice(0,19).replace(/:/g,'-');
  a.href = url;
  a.download = `alumnos_export_${now}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  Toastify({ text: 'JSON exportado', duration: 2000 }).showToast();
}

function manejarArchivoImport(e) {
  const file = e.target.files?.[0];
  e.target.value = ''; // limpiar para poder reimportar mismo archivo si hace falta
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!Array.isArray(parsed)) throw new Error('JSON debe ser un array de alumnos');
      // validamos la estructura básica
      const invalid = parsed.some(it => !it.nombre || !it.curso || !it.edad);
      if (invalid) throw new Error('Cada alumno debe tener al menos nombre, edad y curso');
      // preguntar si reemplazar o anexar
      Swal.fire({
        title: 'Importar alumnos',
        text: '¿Querés Reemplazar los alumnos actuales o Anexarlos al registro existente?',
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonText: 'Reemplazar',
        denyButtonText: 'Anexar'
      }).then(res => {
        if (res.isConfirmed) {
          // Reemplazar: asignar ids si faltan
          const nuevos = parsed.map(it => ({ id: it.id || undefined, nombre: it.nombre, edad: it.edad, curso: it.curso, estado: it.estado || 'Regular', email: it.email || '' }));
          // si algunos no tienen id, asignamos nuevos ids correlativos
          let nextId = 101;
          if (nuevos.some(n => !n.id)) {
            nextId = Math.max(100, ...nuevos.filter(n => n.id).map(n => n.id)) + 1;
            for (const n of nuevos) if (!n.id) n.id = nextId++;
          }
          registro.reemplazarCon(nuevos);
          renderFiltros();
          actualizarLista();
          Toastify({ text: 'Importación (reemplazo) completada', duration: 2500 }).showToast();
        } else if (res.isDenied) {
          // Anexar: anexar y asignar ids evitando colisiones
          registro.anexar(parsed);
          renderFiltros();
          actualizarLista();
          Toastify({ text: 'Importación (anexado) completada', duration: 2500 }).showToast();
        }
      });
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Error al importar', text: err.message || 'JSON inválido' });
    }
  };
  reader.readAsText(file);
}

// === Carga de datos (JSON asíncrono) ===
async function cargarAlumnos() {
  try {
    // si ya hay datos en storage, no queremos sobreescribirlos con fetch
    if (localStorage.getItem(STORAGE_KEY)) {
      // cargamos desde storage (esto ya lo hace init, pero lo dejamos por seguridad)
      registro.cargarDesdeStorage();
      Toastify({ text: 'Cargando datos desde localStorage', duration: 1500 }).showToast();
      return;
    }

    const resp = await fetch('data/alumnos.json');
    if (!resp.ok) throw new Error('fetch failed');
    const data = await resp.json();
    registro.cargarDesdeJSON(data);
    Toastify({ text: 'Datos cargados desde data/alumnos.json', duration: 1500 }).showToast();
  } catch (e) {
    // fallback: cargar SAMPLE_ALUMNOS si no hay nada en localStorage y fetch falla
    registro.cargarDesdeStorage();
    if (!registro.alumnos.length) {
      registro.cargarDesdeJSON(SAMPLE_ALUMNOS);
      Toastify({ text: 'Se cargaron datos de ejemplo (usa Live Server para JSON remoto)', duration: 3000 }).showToast();
    } else {
      Toastify({ text: 'Se mantienen datos desde localStorage', duration: 2000 }).showToast();
    }
  }
}

// === Init ===
(async function init(){
  registro.cargarDesdeStorage(); // prioriza storage si existe
  await cargarAlumnos();        
  renderFiltros();
  bindUI();
  actualizarLista();
})();
