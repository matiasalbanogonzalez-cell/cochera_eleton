# Cochera cubierta · Hotel Eleton — Instalación con Supabase

## Qué hay en esta carpeta

| Archivo | Para qué sirve |
|---|---|
| `schema.sql` | Crea toda la base de datos: tablas, permisos por área, auditoría inalterable |
| `index.html` | La aplicación (plano, reservas, pagos, registro de cambios, ajustes) |
| `config.js` | Donde pegás la dirección y la clave de tu proyecto |
| `manifest.webmanifest`, `icon.svg` | Para instalarla como app en la tablet o el celular |

## Cómo está armado

```
Tablet / celular / PC  ──HTTPS──►  Netlify (index.html)
                                       │
                                       ▼
                                   Supabase
                                   ├─ Auth: una cuenta por empleado
                                   ├─ PostgreSQL
                                   │   ├─ reservas, pagos, config
                                   │   ├─ perfiles (persona → área), areas (permisos)
                                   │   └─ auditoria (solo agregar; nadie la borra)
                                   └─ Realtime: el plano se actualiza solo
```

Lo que garantiza el servidor (no la página):

- Cada área solo puede hacer lo que tiene permitido. Por ejemplo, Valet puede dar salida pero no editar ni cobrar.
- No se pueden guardar dos reservas con noches superpuestas en la misma cochera, ni desde dos dispositivos a la vez.
- Cada alta, modificación (valor anterior → nuevo), pago, salida, cancelación y eliminación queda en `auditoria`, con persona, área, fecha y hora. Ese registro no se puede editar ni borrar desde la app, y tampoco con permisos de administrador sobre la base.
- El pago queda a nombre de quien está logueado y de su área real, aunque alguien intente falsificarlo.
- El único dato obligatorio es el nombre. La habitación acepta solo números (39, 33/34) o se deja vacía si la persona no está alojada.

---

## Paso a paso (unos 30 minutos)

### 1. Crear el proyecto
1. Entrá a **supabase.com**, creá una cuenta y hacé clic en **New project**.
2. Ponele un nombre (por ejemplo `cochera-eleton`) y una contraseña de base de datos. Guardala en un lugar seguro.
3. En región, elegí la más cercana a Argentina: **South America (São Paulo)**.

### 2. Cargar la base de datos
1. En el menú izquierdo, entrá a **SQL Editor** y después a **New query**.
2. Abrí `schema.sql`, copiá todo, pegalo y tocá **Run**.
3. Tiene que terminar sin errores. Lo podés volver a ejecutar más adelante sin perder datos.

### 3. Cerrar el registro público
Las cuentas las creás vos; nadie debería poder registrarse solo.

- En **Authentication**, buscá la configuración de inicio de sesión (Sign In / Providers) y **desactivá la opción que permite que nuevos usuarios se registren** ("Allow new users to sign up").

### 4. Crear las cuentas
1. Entrá a **Authentication → Users → Add user → Create new user**.
2. Cargá el email y una contraseña, y marcá **Auto Confirm User**.
3. Repetí para cada empleado. Cada uno usa su propia cuenta: no compartan cuentas, porque el registro de cambios se arma por persona.

### 5. Convertirte en Administración (una sola vez)
En **SQL Editor**, ejecutá esto con tu email:

```sql
update public.perfiles set area = 'Administración', nombre = 'Matías'
where email = 'tu-email@ejemplo.com';
```

A los demás les asignás el área desde la app, en **Ajustes → Personal**.

### 6. Conectar la app
1. Entrá a **Project Settings → API Keys**.
2. Copiá la **Project URL** y la **Publishable key** (empieza con `sb_publishable_`).
3. Pegalas en `config.js`.

> No uses la **secret key** en la app. Esa clave saltea todas las reglas de seguridad.

### 7. Publicarla en internet (gratis)
1. Entrá a **app.netlify.com/drop** y arrastrá la carpeta completa: `index.html`, `config.js`, `manifest.webmanifest` e `icon.svg`.
2. Netlify te da una dirección del tipo `https://algo.netlify.app`. Si querés, desde Netlify le podés cambiar el nombre.
3. En Supabase, entrá a **Authentication → URL Configuration** y poné esa dirección en **Site URL**.

Cada vez que cambies `index.html`, volvé a arrastrar la carpeta en Netlify.

### 8. Instalarla en tablets y celulares
- Abrí la dirección en el navegador del dispositivo y elegí **Agregar a pantalla de inicio** (Chrome: menú ⋮; iPhone: compartir).
- Queda como una app con ícono propio.

### 9. Pasar los datos de la versión anterior
1. En la versión actual, entrá a **Ajustes, roles y Excel → Descargar Excel**.
2. En la versión nueva, logueado como Administración, entrá a **Ajustes → Importar** y elegí ese archivo.

Lo que se pasa y lo que no:
- Lo abonado entra como un pago "Importado".
- El registro de cambios anterior no se pasa: queda guardado en la hoja "Registro de cambios" de ese Excel.

---

## Uso diario y mantenimiento

- **Altas y bajas de personal:** la cuenta se crea en Supabase (paso 4) y el área se asigna en la app. Cuando alguien deja de trabajar, desmarcá **Activo** en Ajustes → Personal y deja de ver todo al instante. Si querés, también podés borrar la cuenta en Supabase: el registro de cambios conserva su nombre.
- **Olvido de contraseña:** en Supabase, entrá a **Authentication → Users**, elegí el usuario y restablecé la contraseña.
- **Respaldo:**
  - En el plan gratis no hay backups automáticos. Descargá el Excel una vez por semana: trae todas las reservas, los pagos y el registro de cambios.
  - El plan **Pro** (USD 25/mes) incluye backups diarios y el proyecto nunca se pausa.
- **Plan gratis:** si el proyecto pasa una semana con muy poca actividad, Supabase lo pausa (avisa antes por email). Se reactiva desde el panel con **Resume project**. Con uso diario no debería pasar.
- **Velocidad:** cada dispositivo carga las reservas activas y las de los últimos 120 días. El historial completo se carga desde Reservas → "Cargar historial completo". Esto la mantiene rápida aunque pasen años.

## Tipos de ingreso y bloqueos

- **Con cargo:** huésped o cliente normal; se cobra por noche.
- **Sin cargo:** personal o autorizados (por ejemplo, el contador). Tarifa $0, nunca genera deuda y el casillero muestra "SIN CARGO". Al escribir el nombre de alguien que ya vino, el sistema completa solo la patente, el vehículo y el tipo.
- **Bloquear cochera:** tocá una cochera libre en el plano y elegí "Bloquear cochera", con desde, hasta (inclusive) y motivo. Se ve en rojo solo esas fechas y se libera con "Desbloquear".
- Para bloqueos permanentes también existe el campo "Cocheras bloqueadas" en Ajustes.

## Suites presidenciales (168 y 175)

La cochera está incluida, sin cargo, y puede ser cualquiera.

1. **El día anterior, el auditor nocturno** toca una cochera libre, elige **Reservar para suite**, la suite y las fechas. La cochera queda en ámbar: "Reservada · suite".
2. **Cuando llega el huésped:**
   - **Llegó con auto:** se cargan la patente y el vehículo, y queda ocupada sin cargo.
   - **No trae auto:** la cochera se libera.
3. Si la suite no está hospedada, no se reserva nada.

Además:
- Si en cualquier ingreso se escribe la habitación 168 o 175, el sistema pasa solo a "Sin cargo".
- Los números de las suites se cambian en **Ajustes → Tarifa y suites**.

## Pasillo en temporada (valet)

- **Activar:** Administración, Recepción y Reservas usan el botón **Activar lugares del pasillo**, debajo del plano.
- **Cómo se ven:** aparecen lugares P1, P2…, con borde punteado y en una sección aparte de las cocheras.
- **Cantidad:** con **−** y **+** se cambia cuántos entran, por ejemplo cuando hay camionetas grandes.
- **Tarifa:** la misma que una cochera.
- **Conteo:** el pasillo se cuenta aparte ("Pasillo libres 5 / 8") y aparece en la planilla PDF.
- **Desactivar:** con **Desactivar pasillo**. Los autos que todavía estén en el pasillo se siguen mostrando hasta que salgan.

## Permisos por defecto

| Área | Permisos |
|---|---|
| Administración | Todo, incluido Ajustes y personal |
| Recepción | Todo (incluido activar el pasillo), menos Ajustes y personal |
| Reservas | Todo (incluido activar el pasillo), menos Ajustes y personal |
| Seguridad | Cargar ingresos y dar salida |
| Valet | Solo dar salida |

Se cambian desde la app, en **Ajustes → Roles y permisos**, y el cambio también queda en el registro.

## Seguridad: lo que conviene saber

- La protección real está en `schema.sql`: reglas RLS, triggers y la restricción de cochera. La página solo muestra u oculta botones.
- Una cuenta con área **no asignada** o **inactiva** no ve ningún dato.
- Quien tenga acceso al **panel de Supabase** con tu cuenta (o con la contraseña de la base) es el dueño técnico: podría desactivar los triggers. Protegé esa cuenta con una contraseña fuerte y verificación en dos pasos, y no la compartas.
- Nombres y patentes son datos personales (Ley 25.326). Conviene que el hotel sepa dónde se guardan y quién accede.
